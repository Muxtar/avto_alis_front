// Giriş tələb edən səhifədən girişə göndərəndə ünvanı yadda saxlayırıq ki,
// istifadəçi daxil olduqdan sonra ana səhifəyə yox, gəldiyi yerə qayıtsın.
const KEY = "afterLogin";

const safe = (p: string | null): p is string =>
  !!p && p.startsWith("/") && !p.startsWith("//") && !/^\/(giris|verify|complete-profile)(\/|\?|$)/.test(p);

/** Girişə yönləndirmə ünvanı. Cari səhifəni (və ya verilən ünvanı) yadda saxlayır. */
export function loginUrl(from?: string): string {
  if (typeof window !== "undefined") {
    const p = from ?? window.location.pathname + window.location.search;
    try { if (safe(p)) localStorage.setItem(KEY, p); } catch { /* storage bağlı */ }
  }
  return "/giris";
}

/** Girişdən sonra hara getmək lazımdır: yadda saxlanan ünvan (bir dəfəlik), yoxdursa ana səhifə. */
export function takeAfterLogin(fallback = "/"): string {
  if (typeof window === "undefined") return fallback;
  try {
    const p = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    return safe(p) ? p : fallback;
  } catch { return fallback; }
}
