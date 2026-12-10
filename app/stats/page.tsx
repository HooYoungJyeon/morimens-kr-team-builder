import type { Metadata } from "next";
import StatsSummary from "@/components/stats/StatsSummary";

export const metadata: Metadata = {
  title: "융재금구 통계 · Morimens Team Builder",
  description: "망각전야 융재금구 클리어 기록의 구역·등급별 각성체 사용률과 파티 사용률.",
};

export default function StatsPage() {
  return <StatsSummary />;
}
