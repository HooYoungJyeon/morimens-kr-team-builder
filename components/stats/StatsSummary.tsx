"use client";

import { useMemo, useState } from "react";
import {
  characterUsage,
  formatInt,
  formatPct,
  gradeDistribution,
  gradeLabel,
  partyRows,
  totalClears,
  zoneLabel,
} from "@/lib/dtide";
import {
  DataNotice,
  Panel,
  PeriodSelect,
  Portrait,
  StageFilterBar,
  StatsHeader,
  StatsLink,
  collectedText,
  numParam,
  useDtide,
  useQueryState,
} from "./shared";

export default function StatsSummary() {
  const [params, setParams] = useQueryState();
  const period = numParam(params, "period");
  const zone = numParam(params, "zone");
  const grade = numParam(params, "grade");
  const { data, error } = useDtide(period);
  const [showAll, setShowAll] = useState(false);

  const view = useMemo(() => {
    if (!data) return null;
    const { summary } = data;
    const f = { zone, grade };
    const total = totalClears(summary, f);
    const chars = characterUsage(summary, f);
    const parties = partyRows(summary, { ...f, include: [], owned: null, maxEnlighten: null });
    const dist = gradeDistribution(summary, zone);
    return { total, chars, parties, dist };
  }, [data, zone, grade]);

  if (error) return <Shell><p className="text-sm text-[var(--realm-caro)]">통계를 불러오지 못했어요. ({error})</p></Shell>;
  if (!data || !view) return <Shell><p className="text-sm text-[var(--text-dim)]">불러오는 중…</p></Shell>;

  const { index, catalog, summary } = data;
  const { total, chars, parties, dist } = view;
  const maxDist = Math.max(1, ...dist.map((d) => d.clears));
  const shownChars = showAll ? chars : chars.slice(0, 20);
  const topRate = chars[0]?.rate || 1;
  const stageQuery = [zone ? `zone=${zone}` : "", grade ? `grade=${grade}` : "", period ? `period=${period}` : ""]
    .filter(Boolean)
    .join("&");
  const scope = `${zone ? zoneLabel(zone) : "전체 구역"} · ${grade ? gradeLabel(grade) : "전체 등급"}`;

  return (
    <Shell>
      <StatsHeader title="통계 요약">
        <PeriodSelect index={index} period={summary.period} onChange={(p) => setParams({ period: String(p) })} />
        <span>수집 {collectedText(summary.collectedAt)}</span>
      </StatsHeader>

      <div className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--panel)] p-4">
        <StageFilterBar
          zone={zone}
          grade={grade}
          onChange={(z, g) => setParams({ zone: z ? String(z) : null, grade: g ? String(g) : null })}
        />
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="클리어 기록" value={formatInt(total)} sub={scope} />
        <Kpi
          label="파티 종류"
          value={
            zone === null && grade === null
              ? formatInt(summary.teamsTotal)
              : `${formatInt(parties.length)}${summary.truncated ? "+" : ""}`
          }
          sub="서로 다른 4인 조합"
        />
        <Kpi
          label="가장 많이 쓴 각성체"
          value={chars[0] ? catalog.characters[chars[0].id]?.ko ?? chars[0].id : "-"}
          sub={chars[0] ? `${formatPct(chars[0].rate)} 사용` : ""}
        />
        <Kpi
          label="가장 많이 쓴 파티"
          value={parties[0] ? `${formatInt(parties[0].clears)}회` : "-"}
          sub={parties[0] ? parties[0].members.map((id) => catalog.characters[id]?.ko ?? id).join(" / ") : ""}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <div className="flex flex-col gap-4">
          <Panel title={`등급별 클리어 수 · ${zone ? zoneLabel(zone) : "전체 구역"}`}>
            <div className="flex h-40 items-end gap-2">
              {dist.map((d) => (
                <button
                  key={d.grade}
                  onClick={() => setParams({ grade: grade === d.grade ? null : String(d.grade) })}
                  className="group flex flex-1 flex-col items-center gap-1"
                  title={`${gradeLabel(d.grade)}: ${formatInt(d.clears)}회`}
                >
                  <span className="text-[10px] text-[var(--text-dim)]">{formatInt(d.clears)}</span>
                  <span
                    className="w-full rounded-t transition-opacity group-hover:opacity-80"
                    style={{
                      height: `${Math.max(2, (d.clears / maxDist) * 110)}px`,
                      background: grade === d.grade ? "var(--gold)" : "var(--border-bright)",
                    }}
                  />
                  <span className={`text-xs ${grade === d.grade ? "text-[var(--gold-bright)]" : "text-[var(--text-muted)]"}`}>
                    {gradeLabel(d.grade)}
                  </span>
                </button>
              ))}
            </div>
          </Panel>

          <Panel title="파티 사용률" action={<StatsLink href={`/stats/parties${stageQuery ? `?${stageQuery}` : ""}`}>상세 조합 보기 →</StatsLink>}>
            <ol className="flex flex-col gap-2">
              {parties.slice(0, 10).map((p, i) => (
                <li key={p.key} className="flex items-center gap-3">
                  <span className="w-5 text-right text-xs text-[var(--text-dim)]">{i + 1}</span>
                  <span className="flex gap-1.5">
                    {p.members.map((id) => (
                      <Portrait key={id} id={id} catalog={catalog} size={40} showName />
                    ))}
                  </span>
                  <span className="ml-auto text-right">
                    <span className="block text-sm text-[var(--text)]">{formatPct(p.rate)}</span>
                    <span className="block text-[11px] text-[var(--text-dim)]">{formatInt(p.clears)}회</span>
                  </span>
                </li>
              ))}
              {!parties.length && <li className="text-sm text-[var(--text-dim)]">이 조건의 클리어 기록이 없어요.</li>}
            </ol>
          </Panel>
        </div>

        <Panel
          title="각성체 사용률"
          action={
            chars.length > 20 && (
              <button onClick={() => setShowAll(!showAll)} className="text-xs text-[var(--gold)] hover:text-[var(--gold-bright)]">
                {showAll ? "상위 20명만" : `전체 ${chars.length}명 보기`}
              </button>
            )
          }
        >
          <ol className="flex flex-col gap-1.5">
            {shownChars.map((c, i) => (
              <li key={c.id} className="flex items-center gap-2">
                <span className="w-5 text-right text-xs text-[var(--text-dim)]">{i + 1}</span>
                <Portrait id={c.id} catalog={catalog} size={28} />
                <span className="w-24 truncate text-sm text-[var(--text)]">{catalog.characters[c.id]?.ko ?? c.id}</span>
                <span className="relative h-2.5 flex-1 overflow-hidden rounded bg-[var(--panel-2)]">
                  <span className="absolute inset-y-0 left-0 rounded" style={{ width: `${(c.rate / topRate) * 100}%`, background: "var(--gold)", opacity: 0.75 }} />
                </span>
                <span className="w-14 text-right text-xs text-[var(--text)]">{formatPct(c.rate)}</span>
                <span className="hidden w-16 text-right text-[11px] text-[var(--text-dim)] sm:block">{formatInt(c.clears)}회</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[11px] text-[var(--text-dim)]">사용률: 선택한 구역·등급의 클리어 기록 중 해당 각성체가 들어간 비율</p>
        </Panel>
      </div>

      <DataNotice summary={summary} />
    </Shell>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--panel)] p-3">
      <div className="text-[11px] text-[var(--text-dim)]">{label}</div>
      <div className="mt-1 truncate text-lg font-semibold text-[var(--text)]">{value}</div>
      {sub && <div className="truncate text-[11px] text-[var(--text-muted)]">{sub}</div>}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-[1400px] px-4 pb-16 pt-6 sm:px-6">{children}</main>;
}
