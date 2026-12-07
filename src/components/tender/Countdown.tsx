"use client";
import { useEffect, useState } from "react";
import { timeLeft } from "@/lib/tender";

/** Canlı sayğac — hər saniyə yenilənir; vaxt bitəndə `onDone` bir dəfə çağırılır. */
export default function Countdown({ endsAt, onDone, className = "" }: { endsAt: string; onDone?: () => void; className?: string }) {
  const [now, setNow] = useState<number | null>(null);   // SSR ilə fərq olmasın deyə ilk render-də boş
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [endsAt]);
  const t = now === null ? null : timeLeft(endsAt, now);
  const done = !!t?.done;
  useEffect(() => { if (done) onDone?.(); }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return <span className={className}>…</span>;
  return (
    <span className={`inline-flex items-center gap-1 tabular-nums font-bold ${t.done ? "text-muted" : t.urgent ? "text-red-500" : "text-foreground"} ${className}`}>
      <svg className={`w-3.5 h-3.5 ${t.urgent && !t.done ? "animate-pulse" : ""}`} fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24"><circle cx="12" cy="13" r="8" /><path strokeLinecap="round" d="M12 9v4l2.5 2M9 2h6" /></svg>
      {t.text}
    </span>
  );
}
