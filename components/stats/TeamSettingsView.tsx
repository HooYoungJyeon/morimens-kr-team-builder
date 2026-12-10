"use client";

import { useState } from "react";
import {
  attributeLabels,
  enlightenLabel,
  formatInt,
  formatPct,
  gradeLabel,
  parseCovenantKey,
  zoneLabel,
  type DtideCatalog,
  type DtideSummary,
  type MemberSettings,
  type TeamSettings,
} from "@/lib/dtide";
import { GearIcon, Portrait } from "./shared";

const ROMAN = ["I", "II", "III", "IV", "V", "VI"];

export default function TeamSettingsView({
  settings,
  members,
  catalog,
  summary,
}: {
  settings: TeamSettings;
  members: string[];
  catalog: DtideCatalog;
  summary: DtideSummary;
}) {
  const attrs = attributeLabels(summary);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[11px] text-[var(--text-dim)]">
        세팅 비율은 이 파티의 모든 구역·등급 표본을 합친 값이에요. 각 멤버의 수치는 그 멤버 기준 표본에서 나왔어요.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {members.map((id) => (
          <MemberCard key={id} id={id} m={settings.members[id]} catalog={catalog} attrs={attrs} />
        ))}
      </div>
      {settings.samples.length > 0 && <Samples settings={settings} catalog={catalog} />}
    </div>
  );
}

function MemberCard({
  id,
  m,
  catalog,
  attrs,
}: {
  id: string;
  m: MemberSettings | undefined;
  catalog: DtideCatalog;
  attrs: Map<string, { label: string; unit: string }>;
}) {
  const [detail, setDetail] = useState(false);
  const name = catalog.characters[id]?.ko ?? id;
  if (!m || !m.n) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-2)] p-3">
        <div className="flex items-center gap-2">
          <Portrait id={id} catalog={catalog} size={36} />
          <span className="text-sm text-[var(--text)]">{name}</span>
        </div>
        <p className="mt-2 text-xs text-[var(--text-dim)]">표본에 세팅 기록이 없어요.</p>
      </div>
    );
  }
  const pct = (count: number) => formatPct(count / m.n, 0);
  const known = m.e.filter(([lvl]) => lvl !== null);
  const knownTotal = known.reduce((n, [, c]) => n + c, 0);
  const wheelKnown = m.n - m.wu;
  const covKnown = m.n - m.cu;
  const stat = (key: string, value?: number) => {
    const a = attrs.get(key);
    if (!a) return key;
    return value === undefined ? a.label : `${a.label} ${value}${a.unit === "%" ? "%" : ""}`;
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-2)] p-3">
      <div className="flex items-center gap-2">
        <Portrait id={id} catalog={catalog} size={36} />
        <div>
          <div className="text-sm font-semibold text-[var(--text)]">{name}</div>
          <div className="text-[11px] text-[var(--text-dim)]">
            표본 {formatInt(m.n)}회{m.b ? ` · 지원 ${pct(m.b)}` : ""}
          </div>
        </div>
      </div>

      <Section title="돌파">
        <div className="flex flex-wrap gap-1">
          {known.slice(0, 5).map(([lvl, c]) => (
            <span key={String(lvl)} className="rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-[11px] text-[var(--text)]">
              {enlightenLabel(lvl)} <span className="text-[var(--text-dim)]">{formatPct(c / (knownTotal || 1), 0)}</span>
            </span>
          ))}
          {!known.length && <span className="text-[11px] text-[var(--text-dim)]">미수집</span>}
        </div>
      </Section>

      <Section title="명륜" note={wheelKnown < m.n ? `미수집 ${pct(m.wu)}` : undefined}>
        <ul className="flex flex-col gap-1.5">
          {m.w.map(([key, count, levels]) => {
            const ids = key ? key.split("|") : [];
            return (
              <li key={key || "none"} className="flex items-center gap-1.5">
                {ids.length ? (
                  ids.map((wid, i) => {
                    const w = catalog.wheels[wid];
                    return (
                      <span key={wid} className="flex min-w-0 items-center gap-1">
                        <GearIcon kind="wheels" skey={w?.skey ?? null} name={w?.ko ?? wid} />
                        <span className="min-w-0">
                          <span className="block truncate text-[11px] leading-tight text-[var(--text)]">{w?.ko ?? wid}</span>
                          {levels[i] !== null && (
                            <span className="block text-[10px] leading-tight text-[var(--text-dim)]">강화 평균 {levels[i]}</span>
                          )}
                        </span>
                      </span>
                    );
                  })
                ) : (
                  <span className="text-[11px] text-[var(--text-muted)]">명륜 없음</span>
                )}
                <span className="ml-auto pl-1 text-[11px] text-[var(--text-muted)]">{formatPct(count / (wheelKnown || 1), 0)}</span>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="비밀계약" note={m.cp !== null ? `완성도 평균 ${m.cp}%` : undefined}>
        <ul className="flex flex-col gap-1">
          {m.c.map(([key, count]) => (
            <li key={key} className="flex items-center gap-1.5">
              {parseCovenantKey(key).map(([cid, n]) => {
                const c = catalog.covenants[cid];
                return (
                  <span key={cid} className="flex items-center gap-1">
                    <GearIcon kind="covenants" skey={c?.skey ?? null} name={c?.ko ?? cid} size={22} />
                    <span className="text-[11px] text-[var(--text)]">
                      {c?.ko ?? cid} <span className="text-[var(--text-dim)]">{n}</span>
                    </span>
                  </span>
                );
              })}
              <span className="ml-auto pl-1 text-[11px] text-[var(--text-muted)]">{formatPct(count / (covKnown || 1), 0)}</span>
            </li>
          ))}
          {!m.c.length && <li className="text-[11px] text-[var(--text-dim)]">미수집</li>}
        </ul>
        {m.m.length > 0 && (
          <button onClick={() => setDetail(!detail)} className="mt-1.5 text-[11px] text-[var(--gold)] hover:text-[var(--gold-bright)]">
            {detail ? "주옵·부옵 접기" : "주옵·부옵 보기"}
          </button>
        )}
        {detail && (
          <div className="mt-1.5 flex flex-col gap-1.5 text-[11px]">
            <div>
              <div className="mb-0.5 text-[var(--text-dim)]">부위별 주옵션</div>
              <ul className="grid grid-cols-1 gap-0.5">
                {[1, 2, 3, 4, 5, 6].map((slot) => {
                  const inSlot = m.m.filter(([s]) => s === slot);
                  if (!inSlot.length) return null;
                  return (
                    <li key={slot} className="text-[var(--text)]">
                      <span className="inline-block w-6 text-[var(--text-dim)]">{ROMAN[slot - 1]}</span>
                      {inSlot.map(([, key, c]) => `${stat(key)} ${formatPct(c / (covKnown || 1), 0)}`).join(" · ")}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div>
              <div className="mb-0.5 text-[var(--text-dim)]">자주 붙은 부옵션 (6부위 합계 평균)</div>
              <ul className="flex flex-wrap gap-1">
                {m.s.map(([key, c, mean]) => (
                  <li key={key} className="rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-[var(--text)]">
                    {stat(key, mean)} <span className="text-[var(--text-dim)]">{formatPct(c / (covKnown || 1), 0)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[11px]">
        <span className="font-semibold text-[var(--text-muted)]">{title}</span>
        {note && <span className="text-[var(--text-dim)]">{note}</span>}
      </div>
      {children}
    </div>
  );
}

function Samples({ settings, catalog }: { settings: TeamSettings; catalog: DtideCatalog }) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold text-[var(--text-muted)]">클리어 기록 예시 (같은 세팅 묶음)</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-[11px]">
          <thead>
            <tr className="text-left text-[var(--text-dim)]">
              <th className="py-1 pr-2 font-normal">구역·등급</th>
              <th className="py-1 pr-2 font-normal">횟수</th>
              {settings.samples[0][3].map(([id]) => (
                <th key={id} className="py-1 pr-2 font-normal">
                  {catalog.characters[id]?.ko ?? id}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {settings.samples.map(([zone, grade, count, members], i) => (
              <tr key={i} className="border-t border-[var(--border)] align-top">
                <td className="py-1.5 pr-2 text-[var(--text)]">
                  {zoneLabel(zone)} {gradeLabel(grade)}
                </td>
                <td className="py-1.5 pr-2 text-[var(--text)]">{formatInt(count)}</td>
                {members.map(([id, e, borrowed, wheels, cov, completion]) => (
                  <td key={id} className="py-1.5 pr-2 text-[var(--text)]">
                    <div>
                      {enlightenLabel(e)}
                      {borrowed ? <span className="text-[var(--text-dim)]"> · 지원</span> : null}
                    </div>
                    <div className="text-[var(--text-muted)]">
                      {wheels === null
                        ? "명륜 미수집"
                        : wheels.length
                          ? wheels.map(([wid, lvl]) => `${catalog.wheels[wid]?.ko ?? wid}${lvl !== null ? ` +${lvl}` : ""}`).join(", ")
                          : "명륜 없음"}
                    </div>
                    <div className="text-[var(--text-dim)]">
                      {cov
                        ? parseCovenantKey(cov)
                            .map(([cid, n]) => `${catalog.covenants[cid]?.ko ?? cid} ${n}`)
                            .join(" + ") + (completion !== null ? ` (${completion}%)` : "")
                        : "계약 미수집"}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
