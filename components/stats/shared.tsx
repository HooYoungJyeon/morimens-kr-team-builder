"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { REALM_COLOR } from "@/components/realm";
import {
  GRADES,
  ZONES,
  gradeLabel,
  zoneLabel,
  type DtideCatalog,
  type DtideIndex,
  type DtideSummary,
} from "@/lib/dtide";

// ---------------------------------------------------------------------------
// Data loading: static files under /dtide, fetched once per page view.
// ---------------------------------------------------------------------------

const requests = new Map<string, Promise<unknown>>();

export function loadJson<T>(url: string): Promise<T> {
  if (!requests.has(url)) {
    requests.set(
      url,
      fetch(url).then((res) => {
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        return res.json();
      }),
    );
  }
  return requests.get(url) as Promise<T>;
}

export interface DtideData {
  index: DtideIndex;
  catalog: DtideCatalog;
  summary: DtideSummary;
}

export function useDtide(period: number | null) {
  const [data, setData] = useState<DtideData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [index, catalog] = await Promise.all([
          loadJson<DtideIndex>("/dtide/index.json"),
          loadJson<DtideCatalog>("/dtide/catalog.json"),
        ]);
        const p = period && index.periods.some((x) => x.period === period) ? period : index.current;
        const summary = await loadJson<DtideSummary>(`/dtide/${p}/summary.json`);
        if (live) setData({ index, catalog, summary });
      } catch (e) {
        if (live) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      live = false;
    };
  }, [period]);
  return { data, error };
}

// ---------------------------------------------------------------------------
// URL query state, so a filtered view can be shared as a link.
// ---------------------------------------------------------------------------

export function useQueryState(): [URLSearchParams, (patch: Record<string, string | null>) => void] {
  const [params, setParams] = useState(() => new URLSearchParams());
  useEffect(() => {
    setParams(new URLSearchParams(window.location.search));
  }, []);
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
    setParams(next);
  };
  return [params, update];
}

export const numParam = (params: URLSearchParams, key: string): number | null => {
  const v = Number(params.get(key));
  return Number.isFinite(v) && v > 0 ? v : null;
};

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

export function Portrait({
  id,
  catalog,
  size = 44,
  showName = false,
}: {
  id: string;
  catalog: DtideCatalog;
  size?: number;
  showName?: boolean;
}) {
  const c = catalog.characters[id];
  const name = c?.ko ?? id;
  const color = REALM_COLOR[(c?.realm ?? "").toUpperCase()] ?? "var(--border-bright)";
  return (
    <span className="inline-flex flex-col items-center gap-1" title={name}>
      <span
        className="relative block overflow-hidden rounded-lg border-2 bg-[var(--panel-2)]"
        style={{ width: size, height: size, borderColor: color }}
      >
        {c?.skey ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/assets/portraits/${c.skey}.webp`} alt={name} className="h-full w-full object-cover object-top" loading="lazy" />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-sm text-[var(--text-muted)]">{name.slice(0, 2)}</span>
        )}
      </span>
      {showName && (
        <span className="max-w-[72px] truncate text-[11px] leading-tight text-[var(--text-muted)]">{name}</span>
      )}
    </span>
  );
}

export function GearIcon({ kind, skey, name, size = 28 }: { kind: "wheels" | "covenants"; skey: string | null; name: string; size?: number }) {
  return (
    <span
      className="inline-block shrink-0 overflow-hidden rounded border border-[var(--border)] bg-[var(--panel-2)]"
      style={{ width: size, height: size }}
      title={name}
    >
      {skey && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/assets/${kind}/${skey}.webp`} alt={name} className="h-full w-full object-cover" loading="lazy" />
      )}
    </span>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-md border px-2.5 py-1 text-xs transition ${
        active
          ? "border-[var(--gold)] bg-[var(--gold)]/10 text-[var(--gold-bright)]"
          : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-bright)]"
      }`}
    >
      {children}
    </button>
  );
}

export function StageFilterBar({
  zone,
  grade,
  onChange,
}: {
  zone: number | null;
  grade: number | null;
  onChange: (zone: number | null, grade: number | null) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-10 text-xs text-[var(--text-dim)]">구역</span>
        <Chip active={zone === null} onClick={() => onChange(null, grade)}>
          전체
        </Chip>
        {ZONES.map((z) => (
          <Chip key={z} active={zone === z} onClick={() => onChange(z, grade)}>
            {zoneLabel(z)}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-10 text-xs text-[var(--text-dim)]">등급</span>
        <Chip active={grade === null} onClick={() => onChange(zone, null)}>
          전체
        </Chip>
        {GRADES.map((g) => (
          <Chip key={g} active={grade === g} onClick={() => onChange(zone, g)}>
            {gradeLabel(g)}
          </Chip>
        ))}
      </div>
    </div>
  );
}

export function PeriodSelect({ index, period, onChange }: { index: DtideIndex; period: number; onChange: (p: number) => void }) {
  return (
    <select
      value={period}
      onChange={(e) => onChange(Number(e.target.value))}
      className="rounded-md border border-[var(--border)] bg-[var(--panel)] px-2 py-1 text-sm text-[var(--text)]"
    >
      {index.periods.map((p) => (
        <option key={p.period} value={p.period}>
          {p.period}기{p.period === index.current ? " (이번 시즌)" : ""}
        </option>
      ))}
    </select>
  );
}

export function collectedText(epochSeconds: number) {
  return new Date(epochSeconds * 1000).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function StatsHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="font-title text-[12.5px] uppercase tracking-[0.35em] text-[var(--gold)]">융재금구</div>
        <h1 className="font-display text-3xl font-semibold leading-none text-[var(--text)]">{title}</h1>
      </div>
      <div className="flex items-center gap-3 text-xs text-[var(--text-dim)]">{children}</div>
    </header>
  );
}

export function Panel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--panel)] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-title text-sm font-semibold tracking-wide text-[var(--text)]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function DataNotice({ summary }: { summary: DtideSummary }) {
  return (
    <div className="mt-6 text-center text-xs leading-relaxed text-[var(--text-dim)]">
      <p>
        Morimens.Info.kr 기여자가 작성한 《망각전야》 커뮤니티 데이터·콘텐츠를 포함합니다:{" "}
        <a
          href="https://github.com/Morimenz-kr/Morimens.Info.kr"
          target="_blank"
          rel="noreferrer"
          className="underline hover:text-[var(--gold-bright)]"
        >
          https://github.com/Morimenz-kr/Morimens.Info.kr
        </a>
      </p>
      <p className="mt-1">
        Morimens.Info.kr이 수집해 공개한 클리어 기록을 하루 한 번 받아 집계했어요. 원본과 이 집계는{" "}
        <a
          href="https://creativecommons.org/licenses/by-nc-sa/4.0/"
          target="_blank"
          rel="noreferrer"
          className="underline hover:text-[var(--gold-bright)]"
        >
          CC BY-NC-SA 4.0
        </a>
        이고, 비상업으로만 써요. Morimens.Info.kr의 보증을 받은 페이지가 아니에요.
      </p>
      <p className="mt-1">
        전체 플레이어가 아닌 {summary.coverage === "complete" ? "수집된 전체 기록" : "수집된 표본"} 기준이고, 승률이
        아니라 클리어 횟수예요. 돌파·명륜·계약 정보는 각성체별 표본에서 나온 값이에요.
      </p>
    </div>
  );
}

export function StatsLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-xs text-[var(--gold)] hover:text-[var(--gold-bright)]">
      {children}
    </Link>
  );
}
