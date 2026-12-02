import { desc, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { notifications } from "@/app/db/schema";
import { requireUser } from "@/app/lib/auth/session";
import { bukaNotifikasiAction, tandaiNotifikasiAction, tandaiSemuaNotifikasiAction } from "@/app/lib/actions";

export const runtime = "nodejs";

function NotificationCard({ notification, isStudent }: { notification: typeof notifications.$inferSelect; isStudent: boolean }) {
 const isSksCompletion = isStudent && notification.judul === "Persetujuan SKS selesai";
 const date = new Date(notification.waktu);
 return <article className={`panel notification-card ${notification.dibaca ? "is-read" : "is-unread"}`}>
  <span className="notification-mark" aria-hidden="true">{notification.dibaca ? "✓" : "•"}</span>
  <div className="notification-content">
   <div className="notification-card-heading"><h3>{notification.judul}</h3><span className={`notification-status ${notification.dibaca ? "is-read" : "is-unread"}`}>{notification.dibaca ? "Sudah dibaca" : "Baru"}</span></div>
   <p>{notification.isi}</p>
   <time dateTime={notification.waktu}>{date.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}<span aria-hidden="true"> · </span>{date.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</time>
  </div>
  <div className="notification-actions">
   {isSksCompletion ? <form action={bukaNotifikasiAction}><input type="hidden" name="id" value={notification.id}/><button className="button button-small">Cek persetujuan SKS</button></form> : <a className="button button-small" href={notification.tautan}>Buka pengajuan</a>}
   {!notification.dibaca && !isSksCompletion && <form className="notification-mark-read" action={tandaiNotifikasiAction}><input type="hidden" name="id" value={notification.id}/><button className="button button-small button-secondary">Tandai dibaca</button></form>}
  </div>
 </article>;
}

export default async function Notifikasi() {
 const user = await requireUser();
 const rows = db.select().from(notifications).where(eq(notifications.userId, user.userId)).orderBy(desc(notifications.waktu)).all();
 const unread = rows.filter((row) => !row.dibaca);
 const read = rows.filter((row) => row.dibaca);
 return <div className="notifications-page">
  <header className="notifications-hero panel">
   <div className="notifications-intro"><span className="eyebrow">PUSAT INFORMASI</span><h1>Notifikasi</h1><p>Pembaruan proses cuti dan tindakan yang perlu Anda lakukan.</p></div>
   <div className="notification-count-card"><span>Belum dibaca</span><strong>{unread.length}</strong><small>dari {rows.length} notifikasi</small></div>
   {unread.length > 0 && <form className="notifications-mark-all" action={tandaiSemuaNotifikasiAction}><button className="button button-secondary">Tandai semua dibaca</button></form>}
  </header>
  {rows.length === 0 ? <section className="panel notifications-empty">
   <span className="notifications-empty-icon" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none"><path d="M7 13.5h34v22H7z"/><path d="m8 15 16 13 16-13"/></svg></span>
   <span className="eyebrow">KOTAK MASUK KOSONG</span><h2>Belum ada notifikasi</h2><p>Notifikasi proses akan muncul di sini saat ada pembaruan atau tindakan yang perlu dilakukan.</p>
  </section> : <>
   {unread.length > 0 && <section className="notification-group" aria-labelledby="notification-unread-heading">
    <div className="notification-group-heading"><div><span className="eyebrow">PERLU DITINJAU</span><h2 id="notification-unread-heading">Notifikasi baru</h2></div><span className="notification-group-count">{unread.length}</span></div>
    <div className="notification-list">{unread.map((notification) => <NotificationCard key={notification.id} notification={notification} isStudent={user.role === "mahasiswa"}/>)}</div>
   </section>}
   {read.length > 0 && <section className="notification-group" aria-labelledby="notification-history-heading">
    <div className="notification-group-heading"><div><span className="eyebrow">ARSIP INFORMASI</span><h2 id="notification-history-heading">Sudah dibaca</h2></div><span className="notification-group-count is-muted">{read.length}</span></div>
    <div className="notification-list">{read.map((notification) => <NotificationCard key={notification.id} notification={notification} isStudent={user.role === "mahasiswa"}/>)}</div>
   </section>}
  </>}
 </div>;
}
