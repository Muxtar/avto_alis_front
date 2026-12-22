"use client";
import { useSyncExternalStore } from "react";
import { useAuth } from "@/lib/AuthContext";

const QUERY = "(min-width: 1280px)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

/** Geniş ekran + daxil olmuş istifadəçi: sol menyu zolağı və daimi çat siyahısı göstərilir. */
export function useWideShell() {
  const { isLoggedIn } = useAuth();
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
  return isLoggedIn && wide;
}
