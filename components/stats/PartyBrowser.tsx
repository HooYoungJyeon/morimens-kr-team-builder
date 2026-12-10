"use client";

import { useEffect, useMemo, useState } from "react";
import { useRosterStore } from "@/lib/store";
import {
  formatInt,
  formatPct,
  gradeLabel,
  partyRows,
  shardOf,
  zoneLabel,
  type DtideCatalog,
  type DtideSummary,
  type PartyRow,
  type TeamSettings,
} from "@/lib/dtide";
import {
  DataNotice,
  PeriodSelect,
  Portrait,
  StageFilterBar,
  StatsHeader,
  StatsLink,
  collectedText,
  loadJson,
  numParam,
  useDtide,
  useQueryState,
} from "./shared";
import TeamSettingsView from "./TeamSettingsView";

const PAGE = 20;
const MAX_E_OPTIONS: [string, string][] = [
  ["", "제한 없음"],
  ["0", "명함만"],
  ["1", "1돌 이하"],
  ["2", "2돌 이하"],
  ["3", "3돌 이하"],
];

export default function PartyBrowser() {
  const [params, setParams] = useQueryState();
  const period = numParam(params, "period");
  const zone = numParam(params, "zone");
  const grade = numParam(params, "grade");
  const include = (params.get("with") ?? "").split(",").filter(Boolean);
  const ownedOnly = params.get("owned") === "1";
  const maxE = params.get("maxE");
  const page = numParam(params, "page") ?? 1;
  const { data, error } = useDtide(period);
  const [open, setOpen] = useState<string | null>(null);

  const roster = useRosterStore((s) => s.roster);
  const isHydrated = useRosterStore((s) => s.isHydrated);
  const hydrate = useRosterStore((s) => s.hydrate);
  useEffect(() => {
    if (!isHydrated) hydrate();
  }, [isHydrated, hydrate]);

  // Info.kr IDs of the characters the user marked as owned in the team builder.
  const owned = useMemo(() => {
    if (!data) return new Set<string>();
    const set = new Set<string>();
    for (const [id, c] of Object.entries(data.catalog.characters)) {
      if (c.skey && roster.awakeners[c.skey]?.owned) set.add(id);
    }
    return set;
  }, [data, roster]);

  // Links from the team builder name characters by SKeyDB ID; accept both.
  const includeIds = useMemo(() => {
    if (!data) return include;
    const bySkey = new Map(Object.entries(data.catalog.characters).map(([id, c]) => [c.skey, id]));
    return include.map((id) => bySkey.get(id) ?? id).filter((id) => data.catalog.characters[id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, params]);

  const rows = useMemo(() => {
    if (!data) return [];
    return partyRows(data.summary, {
      zone,
      grade,
      include: includeIds,
      owned: ownedOnly ? owned : null,
      maxEnlighten: maxE === null || maxE === "" ? null : Number(maxE),
    });
  }, [data, zone, grade, includeIds, ownedOnly, owned, maxE]);

  if (error) return <Shell><p className="text-sm text-[var(--realm-caro)]">통계를 불러오지 못했어요. ({error})</p></Shell>;
  if (!data) return <Shell><p className="text-sm text-[var(--text-dim)]">불러오는 중…</p></Shell>;

  const { index, catalog, summary } = data;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const current = Math.min(page, pages);
  const shown = rows.slice((current - 1) * PAGE, current * PAGE);
  const set = (patch: Record<string, string | null>) => {
    setOpen(null);
    setParams({ page: null, ...patch });
  };

  return (
    <Shell>
      <StatsHeader title="파티 조합">
        <PeriodSelect index={index} period={summary.period} onChange={(p) => set({ period: String(p) })} />
        <span>수집 {collectedText(summary.collectedAt)}</span>
      </StatsHeader>

      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--panel)] p-4">
        <StageFilterBar zone={zone} grade={grade} onChange={(z, g) => set({ zone: z ? String(z) : null, grade: g ? String(g) : null })} />
        <MemberPicker
          catalog={catalog}
          summary={summary}
          selected={includeIds}
          onChange={(ids) => set({ with: ids.length ? ids.join(",") : null })}
        />
        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={ownedOnly}
              disabled={!owned.size && !ownedOnly}
              onChange={(e) => set({ owned: e.target.checked ? "1" : null })}
            />
            내 보유 각성체로만 ({owned.size}명)
          </label>
          {!owned.size && (
            <StatsLink href="/">덱 추천 화면에서 보유 각성체를 체크하면 쓸 수 있어요</StatsLink>
          )}
          <label className="flex items-center gap-1.5">
            파티 최고 돌파
            <select
              value={maxE ?? ""}
              onChange={(e) => set({ maxE: e.target.value || null })}
              className="rounded border border-[var(--border)] bg-[var(--panel-2)] px-1.5 py-0.5 text-[var(--text)]"
            >
              {MAX_E_OPTIONS.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
            <span className="text-[var(--text-dim)]">(표본에 그런 클리어가 있는 파티만)</span>
          </label>
        </div>
      </div>

      <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-dim)]">
        <span>
          {formatInt(rows.length)}개 파티 · {zone ? zoneLabel(zone) : "전체 구역"} · {grade ? gradeLabel(grade) : "전체 등급"}
        </span>
        {summary.truncated && <span>클리어가 많은 상위 {formatInt(summary.teams.length)}개 파티 중에서 찾아요</span>}
      </div>

      <ol className="flex flex-col gap-2">
        {shown.map((row, i) => (
          <PartyItem
            key={row.key}
            rank={(current - 1) * PAGE + i + 1}
            row={row}
            catalog={catalog}
            summary={summary}
            open={open === row.key}
            onToggle={() => setOpen(open === row.key ? null : row.key)}
          />
        ))}
        {!rows.length && <li className="rounded-xl border border-[var(--border)] p-6 text-center text-sm text-[var(--text-dim)]">조건에 맞는 파티가 없어요.</li>}
      </ol>

      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-center gap-2 text-sm">
          <button disabled={current <= 1} onClick={() => setParams({ page: String(current - 1) })} className="rounded border border-[var(--border)] px-3 py-1 disabled:opacity-40">
            이전
          </button>
          <span className="text-[var(--text-muted)]">
            {current} / {pages}
          </span>
          <button disabled={current >= pages} onClick={() => setParams({ page: String(current + 1) })} className="rounded border border-[var(--border)] px-3 py-1 disabled:opacity-40">
            다음
          </button>
        </nav>
      )}

      <DataNotice summary={summary} />
    </Shell>
  );
}

function PartyItem({
  rank,
  row,
  catalog,
  summary,
  open,
  onToggle,
}: {
  rank: number;
  row: PartyRow;
  catalog: DtideCatalog;
  summary: DtideSummary;
  open: boolean;
  onToggle: () => void;
}) {
  const [settings, setSettings] = useState<TeamSettings | null | undefined>(undefined);
  useEffect(() => {
    if (!open || settings !== undefined) return;
    loadJson<Record<string, TeamSettings>>(`/dtide/${summary.period}/settings/${shardOf(row.key)}.json`)
      .then((shard) => setSettings(shard[row.key] ?? null))
      .catch(() => setSettings(null));
  }, [open, settings, row.key, summary.period]);

  const topStages = [...row.stages].sort((a, b) => b[2] - a[2]).slice(0, 3);
  return (
    <li className="rounded-xl border border-[var(--border)] bg-[var(--panel)]">
      <button onClick={onToggle} className="flex w-full flex-wrap items-center gap-3 p-3 text-left">
        <span className="w-7 text-right text-sm text-[var(--text-dim)]">{rank}</span>
        <span className="flex gap-2">
          {row.members.map((id) => (
            <Portrait key={id} id={id} catalog={catalog} size={48} showName />
          ))}
        </span>
        <span className="flex flex-wrap gap-1">
          {topStages.map(([z, g, c]) => (
            <span key={`${z}:${g}`} className="rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
              {zoneLabel(z)} {gradeLabel(g)} · {formatInt(c)}
            </span>
          ))}
          {row.lowE !== null && row.lowE <= 3 && (
            <span className="rounded bg-emerald-900/40 px-1.5 py-0.5 text-[11px] text-emerald-300">
              {row.lowE === 0 ? "전원 명함 클리어 있음" : `최고 ${row.lowE}돌로 클리어 있음`}
            </span>
          )}
        </span>
        <span className="ml-auto text-right">
          <span className="block text-base font-semibold text-[var(--text)]">{formatInt(row.clears)}회</span>
          <span className="block text-[11px] text-[var(--text-dim)]">{formatPct(row.rate)}</span>
        </span>
        <span className="w-16 text-right text-xs text-[var(--gold)]">{open ? "접기 ▲" : row.hasSettings ? "세팅 보기 ▼" : "상세 ▼"}</span>
      </button>
      {open && (
        <div className="border-t border-[var(--border)] p-3">
          {settings === undefined ? (
            <p className="text-sm text-[var(--text-dim)]">세팅 불러오는 중…</p>
          ) : settings === null ? (
            <p className="text-sm text-[var(--text-dim)]">이 파티는 표본에 세팅 기록이 없어요. 클리어 수만 집계돼 있어요.</p>
          ) : (
            <TeamSettingsView settings={settings} members={row.members} catalog={catalog} summary={summary} />
          )}
        </div>
      )}
    </li>
  );
}

function MemberPicker({
  catalog,
  summary,
  selected,
  onChange,
}: {
  catalog: DtideCatalog;
  summary: DtideSummary;
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const options = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return summary.chars
      .filter((id) => !selected.includes(id))
      .filter((id) => (catalog.characters[id]?.ko ?? id).includes(q) || id.toLowerCase().includes(q.toLowerCase()))
      .slice(0, 8);
  }, [query, selected, catalog, summary]);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-10 text-xs text-[var(--text-dim)]">멤버</span>
      {selected.map((id) => (
        <button
          key={id}
          onClick={() => onChange(selected.filter((x) => x !== id))}
          className="flex items-center gap-1 rounded-md border border-[var(--gold)] bg-[var(--gold)]/10 py-0.5 pl-0.5 pr-2 text-xs text-[var(--gold-bright)]"
          title="빼기"
        >
          <Portrait id={id} catalog={catalog} size={20} />
          {catalog.characters[id]?.ko ?? id} ✕
        </button>
      ))}
      {selected.length < 4 && (
        <span className="relative">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="각성체 이름으로 추가"
            className="w-44 rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-2 py-1 text-xs text-[var(--text)] placeholder:text-[var(--text-dim)]"
          />
          {options.length > 0 && (
            <span className="absolute left-0 top-full z-10 mt-1 flex w-56 flex-col rounded-md border border-[var(--border)] bg-[var(--panel)] p-1 shadow-lg">
              {options.map((id) => (
                <button
                  key={id}
                  onClick={() => {
                    onChange([...selected, id]);
                    setQuery("");
                  }}
                  className="flex items-center gap-2 rounded px-1.5 py-1 text-left text-xs text-[var(--text)] hover:bg-[var(--panel-2)]"
                >
                  <Portrait id={id} catalog={catalog} size={22} />
                  {catalog.characters[id]?.ko ?? id}
                </button>
              ))}
            </span>
          )}
        </span>
      )}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-[1400px] px-4 pb-16 pt-6 sm:px-6">{children}</main>;
}
