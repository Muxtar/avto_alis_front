import Link from "next/link";

// Olmayan ünvan — saytın öz dizaynında «tapılmadı» səhifəsi (əvvəl Next.js-in qara, ingiliscə standart səhifəsi çıxırdı).
export default function NotFound() {
  return (
    <div className="page-frame is-text text-center" style={{ paddingTop: 72, paddingBottom: 72 }}>
      <p className="text-5xl font-extrabold tracking-tight text-[var(--brand-to)]">404</p>
      <h1 className="page-title mt-3">Səhifə tapılmadı</h1>
      <p className="text-sm text-muted mt-2">Ünvan səhv yazılıb və ya səhifə silinib.</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <Link href="/" className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[var(--brand-from)] to-[var(--brand-to)]">Ana səhifə</Link>
        <Link href="/elanlar" className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-input-bg border border-input-border text-foreground">Bazar</Link>
        <Link href="/sorgu" className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-input-bg border border-input-border text-foreground">Sorğu</Link>
      </div>
    </div>
  );
}
