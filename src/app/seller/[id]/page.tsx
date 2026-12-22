"use client";
import { useParams } from "next/navigation";
import SellerProfile from "@/components/SellerProfile";

export default function SellerProfilePage() {
  const params = useParams();
  return <SellerProfile id={String(params.id)} />;
}
