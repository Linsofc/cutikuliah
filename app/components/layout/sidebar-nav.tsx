"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/app/lib/auth/session";

type IconName = "overview" | "file" | "user" | "bell" | "plus";
type Item = { href: string; label: string; icon: IconName; match: (path: string) => boolean };

function NavIcon({ name }: { name: IconName }) {
 const paths: Record<IconName, React.ReactNode> = {
  overview: <><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="5" rx="1"/><rect x="13" y="10" width="8" height="11" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
 };
 return <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function SidebarNav({ role, unread }: { role: Role; unread: number }) {
 const path = usePathname();
 const items: Item[] = [
  { href: "/dashboard", label: "Ringkasan", icon: "overview", match: (current) => current === "/dashboard" },
  { href: "/pengajuan", label: role === "mahasiswa" ? "Pengajuan saya" : "Daftar pengajuan", icon: "file", match: (current) => current === "/pengajuan" || current.startsWith("/pengajuan/") },
  ...(role === "mahasiswa" ? [{ href: "/mahasiswa/profil", label: "Profil", icon: "user" as const, match: (current: string) => current === "/mahasiswa/profil" }] : []),
  { href: "/notifikasi", label: "Notifikasi", icon: "bell", match: (current) => current === "/notifikasi" },
  ...(role === "mahasiswa" ? [{ href: "/mahasiswa/ajukan", label: "Ajukan cuti", icon: "plus" as const, match: (current: string) => current === "/mahasiswa/ajukan" }] : []),
 ];

 return <nav className="nav" aria-label="Navigasi utama">
  {items.map((item) => {
   const active = item.match(path);
   return <Link key={item.href} href={item.href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
    <NavIcon name={item.icon}/><span>{item.label}</span>{item.label === "Notifikasi" && unread > 0 && <b className="nav-count">{unread}</b>}
   </Link>;
  })}
 </nav>;
}
