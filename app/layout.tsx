import type { Metadata } from "next";
import "./globals.css";
import "./workflow.css";
export const metadata: Metadata = { title: "Siklus — Sistem Cuti Akademik", description: "Portal pengajuan cuti akademik dan pengaktifan kembali mahasiswa." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="id"><body>{children}</body></html>; }
