import { describe, it, expect } from 'vitest'
import { recommendCovenant, isTeamUniqueCovenant, buildTeamRecommendation } from '@/lib/assign'
import { buildCandidateTeam } from '@/lib/filter'
import { getAwakeners } from '@/lib/db'
import { fullRoster } from './helpers'
import type { UserRoster } from '@/lib/types'

/* ---------------------------------------------------------------------------
   Team Unique covenants.

   A player can hold several copies of a set, and for most sets that lets two
   teammates both wear it. Team Unique sets (Life Drain, April Tribute, Dream of
   Medicine, …) only apply once per team, so a second copy on the same team is
   dead weight. Reported with Aigis and Thais both handed Life Drain.
--------------------------------------------------------------------------- */

const awk = getAwakeners()
const idByName = (n: string) => Object.values(awk).find((a) => a.name === n)!.id
const LIFE_DRAIN = 'covenant-0013'
const BURIAL = 'covenant-0006'

function withTwoCopies(roster: UserRoster, covenantId: string): UserRoster {
  const copy = (id: string) => ({ id, threePieceComplete: true, sixPieceComplete: true, completionPercent: 100 })
  return {
    ...roster,
    covenants: {
      ...roster.covenants,
      [covenantId]: { owned: true, threePieceComplete: true, sixPieceComplete: true, completionPercent: 100, copies: [copy('a'), copy('b')] },
    },
  }
}

describe('Team Unique covenants', () => {
  it('reads Team Unique from the set text', () => {
    expect(isTeamUniqueCovenant(LIFE_DRAIN)).toBe(true)
    expect(isTeamUniqueCovenant(BURIAL)).toBe(false)
  })

  it('gives Life Drain to one teammate even when two copies are owned', () => {
    const roster = withTwoCopies(fullRoster(), LIFE_DRAIN)
    const used = new Set<string>()
    const holders = new Map<string, string>()
    const aigis = recommendCovenant(awk[idByName('Aigis')], roster, 'keyflare_support', used, holders)
    const thais = recommendCovenant(awk[idByName('Thais')], roster, 'keyflare_support', used, holders)
    const sets = [aigis.covenantId, thais.covenantId]
    expect(sets.filter((s) => s === LIFE_DRAIN)).toHaveLength(1)
    const fallback = aigis.covenantId === LIFE_DRAIN ? thais : aigis
    expect(fallback.covenantId).not.toBe('')
    expect(fallback.teamUniqueFallback).toMatch(/Life Drain is Team Unique and already worn by (Aigis|Thais)/)
  })

  it('still lets two teammates share a non-unique set when two copies exist', () => {
    const roster = withTwoCopies(fullRoster(), BURIAL)
    const used = new Set<string>()
    const holders = new Map<string, string>()
    const faint = awk[idByName('Faint')]
    const a = recommendCovenant(faint, roster, 'death_resist', used, holders)
    const b = recommendCovenant(faint, roster, 'death_resist', used, holders)
    if (a.covenantId === BURIAL) expect(b.covenantId).toBe(BURIAL)
    expect(b.teamUniqueFallback).toBeUndefined()
  })

  it('gives a contested Life Drain to Thais over Aigis on a built team', () => {
    // Both are A supports since the 2026-12-04 re-tier, so this rests on
    // Thais's explicit Life Drain claim, not on rank.
    expect(awk[idByName('Thais')].annotation?.covenantClaims).toContain(LIFE_DRAIN)
    const roster = withTwoCopies(fullRoster(), LIFE_DRAIN)
    const ids = ['Mouchette', 'Helot', 'Aigis', 'Thais'].map(idByName)
    const team = buildTeamRecommendation(buildCandidateTeam(ids, awk, roster), 1, roster, awk)
    const covOf = (name: string) =>
      team.composition.find((c) => c.awakenerId === idByName(name))!.covenantRecommendation
    expect(covOf('Thais').covenantId).toBe(LIFE_DRAIN)
    expect(covOf('Aigis').covenantId).not.toBe(LIFE_DRAIN)
    expect(covOf('Aigis').teamUniqueFallback).toMatch(/already worn by Thais/)
  })

  it('always gives April Tribute to a DPS before anyone else who lists it', () => {
    const APRIL = 'covenant-0014'
    expect(awk[idByName('Mouchette')]).toBeDefined()
    const roster = withTwoCopies(fullRoster(), APRIL)
    // Mouchette is the main DPS, GLotan's carry build also leads with April Tribute.
    const ids = ['Lotan: Cetarchon', 'Mouchette', 'Aigis', 'Thais'].map(idByName)
    const team = buildTeamRecommendation(buildCandidateTeam(ids, awk, roster), 1, roster, awk)
    const wearers = team.composition
      .filter((c) => c.covenantRecommendation.covenantId === APRIL)
      .map((c) => awk[c.awakenerId].name)
    expect(wearers).toEqual(['Mouchette'])
  })

  it('never puts the same Team Unique set on two members of a built team', () => {
    const roster = withTwoCopies(fullRoster(), LIFE_DRAIN)
    const ids = ['Mouchette', 'Helot', 'Aigis', 'Thais'].map(idByName)
    const team = buildTeamRecommendation(buildCandidateTeam(ids, awk, roster), 1, roster, awk)
    const unique = team.composition
      .map((c) => c.covenantRecommendation.covenantId)
      .filter((id) => id && isTeamUniqueCovenant(id))
    expect(new Set(unique).size).toBe(unique.length)
  })
})
