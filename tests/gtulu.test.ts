import { describe, it, expect } from 'vitest'
import { generateTeams } from '@/lib/generate'
import { buildCandidateTeam } from '@/lib/filter'
import { getAwakeners, getWheels, getPosses, getCovenants, getTierLists, getMetaTeams } from '@/lib/db'
import { fullRoster } from './helpers'

const awk = getAwakeners()
const idByName = (n: string) => Object.values(awk).find((a) => a.name === n)?.id as string
const teamIds = (t: any): string[] => t.composition.map((c: any) => c.awakenerId)

describe('Tulu: Godking content drop is synced', () => {
  it('Godking exists with full record data and a real annotation', () => {
    const g = awk['awakener-0063']
    expect(g?.name).toBe('Tulu: Godking')
    expect(g.realm).toBe('AEQUOR')
    expect(g.lineupToken).toBe('xt')
    expect(g.annotationPending).toBe(false)
    expect(g.isLemurian).toBe(true)
    expect(g.enlightens.length).toBe(5)
    expect(g.skills.length).toBe(7)
  })

  it('brings Benthos: Aequor through the declared rewrite, not a name match', () => {
    const g = awk['awakener-0063']
    expect(g.isDivineRealm).toBe(true)
    expect(g.annotation?.realmRewrite).toBe('DIVINE_AEQUOR')
    const gaps = buildCandidateTeam(
      ['Tulu: Godking', 'Miryam', 'Goliath', 'Faros'].map(idByName),
      awk,
      fullRoster()
    ).coverageGaps
    expect(gaps.some((g) => /Benthos: Aequor/.test(g))).toBe(true)
  })

  it('his wheels, posse and the patch covenants are in the catalog', () => {
    const wheels = getWheels()
    expect(wheels['wheel-0185']?.ownerAwakenerId).toBe('awakener-0063')
    expect(wheels['wheel-0186']?.ownerAwakenerId).toBe('awakener-0063')
    // Ownerless event SSR → Mythic, same rule as every other drop.
    expect(wheels['wheel-0187']?.rarity).toBe('MYTHIC')
    expect(getPosses()['posse-0065']?.characterBonusFor).toBe('Tulu: Godking')
    const covs = getCovenants()
    expect(['covenant-0022', 'covenant-0023', 'covenant-0024'].map((id) => covs[id]?.name)).toEqual(
      ['Lunawright', 'Doom Recurring', 'Mare Cogitans']
    )
  })

  it('carries the published ranks: support first, boss-only DPS', () => {
    const entry = getTierLists()['awakener-0063']
    expect(entry.unrankedSince).toBeUndefined()
    expect([entry.dpsRank, entry.supportRank]).toEqual(['C', 'A'])
    expect([entry.endgameSupportRank, entry.endgameSupportFloor]).toEqual(['A', 'E3'])
    // A support first, so he never counts as a second carry beside GMurphy.
    expect(awk['awakener-0063'].annotation?.teamRoles?.[0]).not.toBe('main_dps')
  })
})

describe('Tulu and Tulu: Godking can share a team', () => {
  const lemurianComp = ['Tulu: Godking', 'Murphy: Fauxborn', 'Miryam', 'Tulu'].map(idByName)

  it('generates the Lemurian team with both Tulus when they are pinned', () => {
    const pins = [idByName('Tulu: Godking'), idByName('Tulu')]
    const res = generateTeams({ roster: fullRoster(), mode: 'single', options: { pinnedIds: pins } as any })
    expect(res.teams.length).toBeGreaterThan(0)
    for (const t of res.teams) expect(teamIds(t)).toEqual(expect.arrayContaining(pins))
  })

  it('ships the curated Godking / GMurphy / Miryam / Tulu lineup', () => {
    const comp = getMetaTeams().teams.find((t) => t.awakenerIds.includes('awakener-0063'))
    expect(comp).toBeDefined()
    expect([...comp!.awakenerIds].sort()).toEqual([...lemurianComp].sort())
  })
})

describe('Lemurian suggestions read from the data', () => {
  // The fixture roster runs Astral Reign rules, where GMurphy's Lemurian
  // requirement is live, so a short-handed team always gets the hint.
  const hintFor = (names: string[]) =>
    buildCandidateTeam(names.map(idByName), awk, fullRoster()).coverageGaps.find((g) =>
      /Lemurian options:/.test(g)
    )

  it('offers Godking to a short-handed GMurphy team', () => {
    const hint = hintFor(['Murphy: Fauxborn', 'Thais', 'Aigis', 'Salvador'])
    expect(hint).toBeDefined()
    expect(hint).toMatch(/Tulu: Godking/)
    expect(hint).toMatch(/Miryam/)
  })

  it('still offers Godking when base Tulu is already on the team', () => {
    const hint = hintFor(['Murphy: Fauxborn', 'Tulu', 'Thais', 'Aigis'])
    expect(hint).toBeDefined()
    const options = hint!.split('Lemurian options:')[1]
    expect(options).toMatch(/Tulu: Godking/)
    expect(options).not.toMatch(/(^|, )Tulu(,|\.|$)/)
  })
})
