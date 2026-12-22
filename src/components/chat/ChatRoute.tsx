"use client";
// Çat səhifəsinin (/ və /messages) məzmunu. Geniş ekranda çat qabıqda daimi durur (SiteChrome),
// ona görə səhifənin özü boşdur; dar ekranda və qonaq üçün çat burada render olunur.
import { Suspense } from "react";
import ChatApp from "./ChatApp";
import { useWideShell } from "./useWideShell";

export default function ChatRoute() {
  const wide = useWideShell();
  if (wide) return null;
  return <Suspense fallback={null}><ChatApp /></Suspense>;
}
