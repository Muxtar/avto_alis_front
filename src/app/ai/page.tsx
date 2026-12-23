"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import AIChat from "@/components/chat/AIChat";
import { useAuth } from "@/lib/AuthContext";

// Daxil olmuş istifadəçidə AI köməkçi çatın içində adi söhbətdir — ayrıca səhifə təkrar olmasın deyə ora yönləndiririk.
export default function AIAssistantPage() {
  const { isLoggedIn, authLoading } = useAuth();
  const router = useRouter();
  useEffect(() => { if (!authLoading && isLoggedIn) router.replace("/?chat=ai"); }, [authLoading, isLoggedIn, router]);
  if (authLoading || isLoggedIn) return null;
  return <AIChat />;
}
