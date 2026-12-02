import Link from "next/link";
import { requireUser } from "@/app/lib/auth/session";
import { logoutAction } from "@/app/lib/actions";
import { db } from "@/app/db/client";
import { notifications } from "@/app/db/schema";
import { and, count, eq } from "drizzle-orm";

export const runtime = "nodejs";

const names = {
 mahasiswa: "Mahasiswa",
 kaprodi: "Kaprodi",
 fakultas: "Fakultas",
 pimpinan_bak: "Pimpinan BAK",
 dosen_wali: "Dosen Wali",
 admin: "Admin Sistem",
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
 const user = await requireUser();
 const unread = db.select({ value: count() }).from(notifications)
  .where(and(eq(notifications.userId, user.userId), eq(notifications.dibaca, false))).get()?.value ?? 0;

 return <div className="shell">
  <aside className="sidebar">
   <Link href="/dashboard" className="brand"><span className="brand-mark">C</span><span>Siklus<span className="brand-sub">SISTEM CUTI AKADEMIK</span></span></Link>
   <div className="role-chip">{names[user.role]}</div>
   <nav className="nav" aria-label="Navigasi utama">
    <Link href="/dashboard"><span aria-hidden="true">▦</span><span>Ringkasan</span></Link>
    <Link href="/pengajuan"><span aria-hidden="true">▤</span><span>{user.role === "mahasiswa" ? "Pengajuan saya" : "Daftar pengajuan"}</span></Link>
    {user.role === "mahasiswa" && <Link href="/mahasiswa/profil"><span aria-hidden="true">◎</span><span>Profil</span></Link>}
    <Link href="/notifikasi"><span aria-hidden="true">◉</span><span>Notifikasi {unread > 0 && <b className="nav-count">{unread}</b>}</span></Link>
    {user.role === "mahasiswa" && <Link href="/mahasiswa/ajukan"><span aria-hidden="true">＋</span><span>Ajukan cuti</span></Link>}
   </nav>
   <div className="sidebar-bottom">
    {process.env.NODE_ENV !== "production" && <details className="session-diagnostic"><summary>Diagnostik sesi (dev/test)</summary><small>ID: {user.userId}</small><small>Email: {user.email}</small><small>Role: {user.role}</small></details>}
    <div className="user-mini"><span className="avatar">{user.nama.slice(0, 1)}</span><span><b>{user.nama}</b><small>{user.email}</small></span></div>
    <form action={logoutAction}><button className="logout">Keluar</button></form>
   </div>
  </aside>
  <main className="main-area">
   <header className="topbar"><span>Portal layanan akademik</span><span className="top-role">{names[user.role]} · <Link href="/notifikasi">◉ {unread}</Link></span></header>
   <div className="content">{children}</div>
  </main>
 </div>;
}
