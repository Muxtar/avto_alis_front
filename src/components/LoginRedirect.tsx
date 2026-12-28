"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { loginUrl } from "@/lib/authNav";

// Giriş tələb edən səhifədə qonaq üçün: boş səhifə göstərmək əvəzinə girişə yönləndirir
// (daxil olduqdan sonra həmin səhifəyə qayıdır).
export default function LoginRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace(loginUrl()); }, [router]);
  return null;
}
