"use client";
import { useEffect, useState } from "react";

export function Countdown({ endsAt }: { endsAt: string }) {
 const [remaining, setRemaining] = useState<number | null>(null);
 useEffect(() => {
  const update = () => setRemaining(Math.max(0, new Date(endsAt).getTime() - Date.now()));
  update();
  const timer = window.setInterval(update, 60_000);
  return () => window.clearInterval(timer);
 }, [endsAt]);
 if (remaining === null) return <span className="countdown">Menghitung sisa masa cuti…</span>;
 const days = Math.floor(remaining / 86_400_000);
 const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
 return <span className="countdown">{remaining === 0 ? "Masa cuti selesai" : `Sisa masa cuti ${days} hari ${hours} jam`}</span>;
}
