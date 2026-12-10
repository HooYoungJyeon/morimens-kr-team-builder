import { describe, it, expect } from 'vitest'
import { getUsageStats, usageEvidence } from '@/lib/usage'
import { buildCandidateTeam } from '@/lib/filter'
import { generateTeams } from '@/lib/generate'
import { getAwakeners } from '@/lib/db'
import { fullRoster } from './helpers'

const stats = getUsageStats()!
const awakeners = getAwakeners()

describe('real clear statistics', () => {
  it('links every recorded party to known awakeners', () => {
    expect(stats.parties.length).toBeGreaterThan(100)
    for (const p of stats.parties) for (const id of p.ids) expect(awakeners[id]).toBeDefined()
  })

  it('gives the most-cleared party near-full credit and an unseen four none for the exact match', () => {
    const top = stats.parties[0]
    expect(usageEvidence(top.ids).value).toBeGreaterThanOrEqual(0.5)
    expect(usageEvidence(top.ids).party?.key).toBe(top.key)
    const seen = new Set(stats.parties.map((p) => p.key))
    const ids = Object.keys(awakeners)
    let unseen: string[] | null = null
    for (let i = 0; i + 4 <= ids.length && !unseen; i++) {
      const four = ids.slice(i, i + 4)
      if (!seen.has([...four].sort().join('|'))) unseen = four
    }
    expect(usageEvidence(unseen!).party).toBeUndefined()
    expect(usageEvidence(unseen!).value).toBeLessThanOrEqual(0.2)
  })

  it('drops the term when the player turns statistics off', () => {
    const roster = fullRoster()
    const top = stats.parties[0].ids
    const on = buildCandidateTeam(top, awakeners, roster)
    roster.settings = { ...roster.settings, useUsageStats: false }
    const off = buildCandidateTeam(top, awakeners, roster)
    expect(on.usage?.high).toBeGreaterThan(0)
    expect(off.usage).toBeUndefined()
    expect(on.score - off.score).toBeCloseTo(usageEvidence(top).value, 2)
  })

  it('fills a full-roster D-Tide lineup with parties that cleared high grades', () => {
    const r = generateTeams({ roster: fullRoster(), mode: 'dtide' })
    expect(r.teams).toHaveLength(5)
    expect(r.teams.filter((t) => (t.usage?.high ?? 0) > 0).length).toBeGreaterThanOrEqual(4)
  })
})
