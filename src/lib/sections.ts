// Bazar bölməsinə aid səhifələr — başlıq (Navbar), sol zolaq və telefonun alt menyusu eyni siyahıdan oxuyur.
const BAZAR_PATHS = [
  "/elanlar", "/marketplace", "/cart", "/favorites", "/locations", "/seller", "/object",
  "/orders", "/offers", "/iadeler", "/account", "/shared", "/g",
  "/earnings", "/receipts", "/reklam", "/inquiries", "/shared-links",
];

export function isBazarPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  // /business/<id> — mağazanın açıq səhifəsi (Bazar); /business özü «Biznes kabinetim»dir (Hesab).
  if (/^\/business\/\d+/.test(pathname)) return true;
  return BAZAR_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
