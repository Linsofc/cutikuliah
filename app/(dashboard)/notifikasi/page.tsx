import { desc, eq } from "drizzle-orm";
import { db } from "@/app/db/client";
import { notifications } from "@/app/db/schema";
import { requireUser } from "@/app/lib/auth/session";
import { tandaiNotifikasiAction } from "@/app/lib/actions";
export const runtime = "nodejs";
export default async function Notifikasi() {
 const user = await requireUser();
 const rows = db.select().from(notifications).where(eq(notifications.userId, user.userId)).orderBy(desc(notifications.waktu)).all();
 return <><div className="page-heading"><div><span className="eyebrow">PUSAT INFORMASI</span><h1>Notifikasi</h1><p>Pembaruan proses cuti dan tindakan yang perlu Anda lakukan.</p></div></div>
  {rows.length === 0 ? <div className="panel empty"><span className="empty-icon">◉</span><h3>Belum ada notifikasi</h3><p>Notifikasi proses akan muncul di halaman ini.</p></div> : <div className="request-list">{rows.map((notification) => <article className="panel notification-card" key={notification.id}><span className={`notification-dot ${notification.dibaca ? "read" : ""}`}/><div><h3>{notification.judul}</h3><p>{notification.isi}</p><small>{new Date(notification.waktu).toLocaleString("id-ID")}</small>{!notification.dibaca && <form action={tandaiNotifikasiAction}><input type="hidden" name="id" value={notification.id}/><button className="button button-small">Tandai dibaca</button></form>}</div></article>)}</div>}
 </>;
}
