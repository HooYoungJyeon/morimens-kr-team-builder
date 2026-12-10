/** Real D-Tide clear statistics (db/usage-stats.json).
Built by scripts/build-usage-stats.mjs from Morimens.Info.kr's anonymised clear
summary (CC BY-NC-SA 4.0). These are counts of clears, so they show what people
actually clear high grades with — they are not win rates, and a team missing
from them may simply be rare, not weak. Server-side only (reads from disk). **/

import fs from 'fs'
import path from 'path'

export interface UsageStage {
  zone: number
  grade: number
  count: number
  rate: number
}

export interface UsageParty {
  key: string
  ids: string[]
  /** Clears weighted by difficulty grade (grade 7 = 1.5, grade 6 = 1, ... grade 1 = 0.1). */
  weighted: number
  /** Clears at grade 6–7. */
  high: number
  total: number
  stages: UsageStage[]
}

interface UsageCount {
  weighted: number
  high: number
  total: number
}

export interface UsageStats {
  source: {
    repo: string
    license: string
    period: number
    since: string
    fetchedAt: string | null
    recordCount: number
  }
  highGrade: number
  parties: UsageParty[]
  awakeners: Record<string, UsageCount>
  pairs: Record<string, UsageCount>
}

let cache: { stats: UsageStats | null; byKey: Map<string, UsageParty> } | undefined

export function getUsageStats(): UsageStats | null {
  if (!cache) {
    const file = path.join(process.cwd(), 'db', 'usage-stats.json')
    const stats = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as UsageStats) : null
    cache = { stats, byKey: new Map((stats?.parties ?? []).map((p) => [p.key, p])) }
  }
  return cache.stats
}

export const partyKey = (ids: string[]): string => [...ids].sort().join('|')

export function getUsageParty(ids: string[]): UsageParty | undefined {
  getUsageStats()
  return cache!.byKey.get(partyKey(ids))
}

/** Saturating 0..1 scale on a log axis: `full` weighted clears reach 1. */
const saturate = (x: number, full: number) => Math.min(1, Math.log1p(Math.max(0, x)) / Math.log1p(full))

// Weights sized to sit alongside the annotation synergy term (cap 0.7).
const EXACT_MAX = 0.5 // this exact four seen clearing high grades
const PAIR_MAX = 0.2 // its pairs seen together in clears
const EXACT_FULL = 100 // weighted clears for full exact credit
const PAIR_FULL = 50 // weighted clears for full pair credit

export interface UsageEvidence {
  value: number
  party?: UsageParty
  /** How many of the six pairs appear together in recorded clears. */
  pairsSeen: number
}

export function usageEvidence(ids: string[]): UsageEvidence {
  const stats = getUsageStats()
  if (!stats || ids.length !== 4) return { value: 0, pairsSeen: 0 }
  const party = getUsageParty(ids)
  const exact = party ? EXACT_MAX * saturate(party.weighted, EXACT_FULL) : 0
  const sorted = [...ids].sort()
  let pairSum = 0
  let pairsSeen = 0
  for (let i = 0; i < 4; i++)
    for (let j = i + 1; j < 4; j++) {
      const p = stats.pairs[`${sorted[i]}|${sorted[j]}`]
      if (!p) continue
      pairsSeen++
      pairSum += saturate(p.weighted, PAIR_FULL)
    }
  const value = Math.round((exact + (PAIR_MAX * pairSum) / 6) * 100) / 100
  return { value, party, pairsSeen }
}

/** Short Korean description of where a party was cleared, for labels. */
export function describeParty(p: UsageParty, highGrade = 6): string {
  const high = p.stages.filter((s) => s.grade >= highGrade)
  if (!high.length) return `실전 클리어 ${p.total}회 (5급 이하)`
  const zones = [...new Set(high.map((s) => s.zone))].sort().join('·')
  const top = Math.max(...high.map((s) => s.grade))
  return `${highGrade}~7급 클리어 ${p.high}회 · 최고 ${top}급 · 구역 ${zones}`
}
