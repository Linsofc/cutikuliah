"use client";
import { useEffect, useState } from "react";

export function Countdown({ endsAt }: { endsAt: string }) {
 const [remaining, setRemaining] = useState<number | null>(null);
 useEffect(() => {
  const update = () => {
   const endTime = new Date(endsAt).getTime();
   setRemaining(Number.isFinite(endTime) ? Math.max(0, endTime - Date.now()) : -1);
  };
  update();
  const timer = window.setInterval(update, 60_000);
  return () => window.clearInterval(timer);
 }, [endsAt]);

 if (remaining === null) return <section className="leave-countdown" aria-live="polite"><span className="eyebrow">MASA CUTI</span><p>Menghitung sisa waktu cuti…</p></section>;
 if (remaining < 0) return <section className="leave-countdown" aria-live="polite"><div className="leave-countdown-copy"><span className="eyebrow">MASA CUTI</span><h3>Timer masa cuti belum tersedia</h3><p>Silakan muat ulang halaman atau hubungi administrator.</p></div></section>;
 const days = Math.floor(remaining / 86_400_000);
 const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
 return <section className="leave-countdown" aria-live="polite">
  <div className="leave-countdown-copy"><span className="eyebrow">MASA CUTI</span><h3>{remaining === 0 ? "Masa cuti selesai" : "Sisa masa cuti"}</h3><p>Berakhir pada {new Date(endsAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</p></div>
  {remaining > 0 && <div className="leave-countdown-values"><div><strong>{days}</strong><span>hari</span></div><div><strong>{hours}</strong><span>jam</span></div></div>}
 </section>;
}
