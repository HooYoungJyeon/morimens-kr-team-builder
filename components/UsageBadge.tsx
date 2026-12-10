"use client";

/* Real D-Tide clear evidence for a team: how often this exact four cleared
   high grades in the recorded season. Counts of clears, never a win rate. */

export interface UsageInfo {
  weighted: number;
  high: number;
  total: number;
  summary: string;
}

export default function UsageBadge({
  usage,
  compact = false,
}: {
  usage: UsageInfo;
  compact?: boolean;
}) {
  return (
    <div
      className={`${compact ? "" : "mb-2 "}inline-flex flex-wrap items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300`}
      title={`실전 클리어 기록 (전체 ${usage.total}회). 클리어 횟수일 뿐 승률은 아니에요.`}
    >
      <span aria-hidden>●</span>
      <span>실전 검증</span>
      <span className="text-emerald-200/80">{usage.summary}</span>
    </div>
  );
}
