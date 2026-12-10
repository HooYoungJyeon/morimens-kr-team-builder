import type { Metadata } from "next";
import PartyBrowser from "@/components/stats/PartyBrowser";

export const metadata: Metadata = {
  title: "융재금구 파티 조합 · Morimens Team Builder",
  description: "망각전야 융재금구 클리어 파티와 멤버별 돌파·명륜·비밀계약 세팅.",
};

export default function PartiesPage() {
  return <PartyBrowser />;
}
