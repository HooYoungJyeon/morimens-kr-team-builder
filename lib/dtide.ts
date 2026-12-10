/**
 * D-Tide (융재금구) statistics: types and helpers for the files that
 * scripts/dtide/build.mjs writes under public/dtide/.
 */

export interface DtideIndex {
  current: number
  periods: { period: number; collectedAt: number; clears: number; parties: number }[]
}

export interface DtideCatalog {
  characters: Record<string, { ko: string; skey: string | null; realm: string | null; grade: string | null }>
  wheels: Record<string, { ko: string; skey: string | null; grade: string | null }>
  covenants: Record<string, { ko: string; skey: string | null }>
}

/** [m1, m2, m3, m4, buckets[[zone, grade, count]], lowestTopEnlightenment, hasSettings] */
export type SummaryTeam = [number, number, number, number, [number, number, number][], number | null, 0 | 1]

export interface DtideSummary {
  period: number
  collectedAt: number
  coverage: 'sample' | 'complete'
  source: string
  /** Info.kr's recommended attribution line, shown with the data. */
  attribution?: string
  license?: string
  exactCounts: boolean
  snapshots: number
  chars: string[]
  /** [zone, grade, clears] */
  stages: [number, number, number][]
  /** "zone:grade" -> [characterIndex, clears][] */
  charCounts: Record<string, [number, number][]>
  teams: SummaryTeam[]
  teamsTotal: number
  truncated: boolean
  /** [id, label, unit] */
  attributes: [string, string, string][]
}

export interface MemberSettings {
  /** sample clears this member's own records cover */
  n: number
  /** [돌파 level or null (unknown), clears] */
  e: [number | null, number][]
  /** clears with a borrowed copy */
  b: number
  /** [wheel ids joined by '|' ('' = none equipped), clears, average level per wheel] */
  w: [string, number, (number | null)[]][]
  wu: number
  /** [covenant sets, e.g. 'covenant_April:4|covenant_vampire:2', clears] */
  c: [string, number][]
  cu: number
  /** average covenant completion (%) */
  cp: number | null
  /** [slot, attribute key, clears] */
  m: [number, string, number][]
  /** [attribute key, clears, mean total value] */
  s: [string, number, number][]
}

/** [characterId, 돌파, borrowed (1/0/null), wheels [[id, level]] | null, covenant sets | null, completion | null] */
export type SampleMember = [string, number | null, 0 | 1 | null, [string, number | null][] | null, string | null, number | null]
export type SampleClear = [number, number | null, number, SampleMember[]]

export interface TeamSettings {
  members: Record<string, MemberSettings>
  samples: SampleClear[]
}

export const ZONES = [1, 2, 3, 4, 5] as const
export const GRADES = [1, 2, 3, 4, 5, 6, 7] as const
const GRADE_LABEL: Record<number, string> = { 1: 'C', 2: 'B', 3: 'A', 4: 'S', 5: 'SS', 6: 'SSS', 7: '특수' }
export const gradeLabel = (g: number | null) => (g === null ? '?' : GRADE_LABEL[g] ?? String(g))
export const zoneLabel = (z: number) => `${z}구역`

export function enlightenLabel(level: number | null): string {
  if (level === null) return '미수집'
  if (level === 0) return '명함'
  if (level <= 3) return `${level}돌`
  return `잠재력 ${level}`
}

/** Same FNV-1a as scripts/dtide/usage-codec.mjs, to find a party's settings shard. */
export function fnv1a(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}
export const SHARDS = 16
export const shardOf = (key: string) => fnv1a(key) % SHARDS

export interface StageFilter {
  zone: number | null
  grade: number | null
}

const stageMatch = (zone: number, grade: number, f: StageFilter) =>
  (f.zone === null || zone === f.zone) && (f.grade === null || grade === f.grade)

export function totalClears(summary: DtideSummary, f: StageFilter): number {
  return summary.stages.reduce((n, [z, g, c]) => (stageMatch(z, g, f) ? n + c : n), 0)
}

/** Clears per grade for one zone (or all zones), for the distribution chart. */
export function gradeDistribution(summary: DtideSummary, zone: number | null): { grade: number; clears: number }[] {
  return GRADES.map((grade) => ({ grade, clears: totalClears(summary, { zone, grade }) }))
}

/** Characters by clears in the selected stages. Rate = share of those clears that used them. */
export function characterUsage(summary: DtideSummary, f: StageFilter) {
  const total = totalClears(summary, f)
  const counts = new Map<number, number>()
  for (const [z, g] of summary.stages) {
    if (!stageMatch(z, g, f)) continue
    for (const [i, c] of summary.charCounts[`${z}:${g}`] ?? []) counts.set(i, (counts.get(i) ?? 0) + c)
  }
  return [...counts]
    .map(([i, clears]) => ({ id: summary.chars[i], clears, rate: total ? clears / total : 0 }))
    .sort((a, b) => b.clears - a.clears || a.id.localeCompare(b.id))
}

export interface PartyRow {
  key: string
  members: string[]
  clears: number
  rate: number
  stages: [number, number, number][]
  lowE: number | null
  hasSettings: boolean
}

export interface PartyFilter extends StageFilter {
  include: string[]
  owned: Set<string> | null
  maxEnlighten: number | null
}

export function partyRows(summary: DtideSummary, f: PartyFilter): PartyRow[] {
  const total = totalClears(summary, f)
  const rows: PartyRow[] = []
  for (const t of summary.teams) {
    const members = t.slice(0, 4).map((i) => summary.chars[i as number])
    if (!f.include.every((id) => members.includes(id))) continue
    if (f.owned && !members.every((id) => f.owned!.has(id))) continue
    const lowE = t[5]
    if (f.maxEnlighten !== null && (lowE === null || lowE > f.maxEnlighten)) continue
    const stages = t[4].filter(([z, g]) => stageMatch(z, g, f))
    const clears = stages.reduce((n, s) => n + s[2], 0)
    if (!clears) continue
    rows.push({ key: [...members].sort().join('|'), members, clears, rate: total ? clears / total : 0, stages, lowE, hasSettings: t[6] === 1 })
  }
  return rows.sort((a, b) => b.clears - a.clears || a.key.localeCompare(b.key))
}

/** 'covenant_April:4|covenant_vampire:2' -> [['covenant_April', 4], ['covenant_vampire', 2]] */
export function parseCovenantKey(key: string): [string, number][] {
  return key
    .split('|')
    .filter(Boolean)
    .map((part) => {
      const i = part.lastIndexOf(':')
      return [part.slice(0, i), Number(part.slice(i + 1))]
    })
}

export function attributeLabels(summary: DtideSummary): Map<string, { label: string; unit: string }> {
  return new Map(summary.attributes.map(([id, label, unit]) => [`${id}:${unit}`, { label, unit }]))
}

export const formatPct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`
export const formatInt = (n: number) => n.toLocaleString('ko-KR')
