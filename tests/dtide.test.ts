import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM build scripts, no type declarations
import { makeFixture } from '../scripts/dtide/fixture.mjs'
// @ts-expect-error plain ESM build scripts, no type declarations
import { aggregate } from '../scripts/dtide/build.mjs'
// @ts-expect-error plain ESM build scripts, no type declarations
import { decodeUsage, fnv1a as fnvScript, covenantKey } from '../scripts/dtide/usage-codec.mjs'
import {
  characterUsage,
  fnv1a,
  partyRows,
  shardOf,
  totalClears,
  type DtideCatalog,
  type DtideIndex,
  type DtideSummary,
  type TeamSettings,
} from '../lib/dtide'

const kr = JSON.parse(fs.readFileSync(path.resolve('db/kr-names.json'), 'utf8'))
const characterIds: string[] = Object.values(kr.awakeners).map((a) => (a as { infoKrId: string }).infoKrId)
const wheelIds: string[] = Object.values(kr.wheels).map((w) => (w as { infoKrId: string }).infoKrId)
const covenantIds: string[] = Object.values(kr.covenants).map((c) => (c as { infoKrId: string }).infoKrId)

function build() {
  const { clears, snapshots } = makeFixture({ characterIds, wheelIds, covenantIds })
  const decoded = Object.values(snapshots).map(decodeUsage)
  return { clears, decoded, ...aggregate({ clears, snapshots: decoded, characterOrder: characterIds }) }
}

describe('D-Tide stats build', () => {
  it('uses the same shard hash in the build script and the browser', () => {
    for (const key of ['24|alva|hameln|lily', 'miryam|Murphy_Fauxborn|tulu|tulu_godking', '']) {
      expect(fnv1a(key)).toBe(fnvScript(key))
    }
  })

  it('decodes compact snapshots back to full rows', () => {
    const { decoded } = build()
    const row = decoded[0].rows[0]
    expect(row.members).toHaveLength(4)
    expect(row.members.some((m: { characterId: string }) => m.characterId === decoded[0].characterId)).toBe(true)
    const withCov = decoded.flatMap((s: { rows: { members: unknown[] }[] }) => s.rows.flatMap((r) => r.members)).find((m: { covenant: unknown }) => m.covenant)
    expect(covenantKey(withCov)).toMatch(/^covenant_[^:]+:\d/)
  })

  it('counts every clear once per stage, and per character', () => {
    const { clears, summary } = build()
    const expected = clears.teams.reduce(
      (n: number, t: { buckets: { count: number }[] }) => n + t.buckets.reduce((m, b) => m + b.count, 0),
      0,
    )
    const s = summary as DtideSummary
    expect(totalClears(s, { zone: null, grade: null })).toBe(expected)
    // Four members per clear, so character counts sum to four times the clears.
    const usage = characterUsage(s, { zone: null, grade: null })
    expect(usage.reduce((n, c) => n + c.clears, 0)).toBe(expected * 4)
    expect(usage[0].rate).toBeLessThanOrEqual(1)
  })

  it('filters parties by stage, members and investment', () => {
    const { summary } = build()
    const s = summary as DtideSummary
    const all = partyRows(s, { zone: null, grade: null, include: [], owned: null, maxEnlighten: null })
    expect(all.length).toBe(s.teams.length)
    const zone1 = partyRows(s, { zone: 1, grade: null, include: [], owned: null, maxEnlighten: null })
    expect(zone1.every((p) => p.stages.every(([z]) => z === 1))).toBe(true)
    const pick = all[0].members[0]
    const withPick = partyRows(s, { zone: null, grade: null, include: [pick], owned: null, maxEnlighten: null })
    expect(withPick.every((p) => p.members.includes(pick))).toBe(true)
    const owned = new Set(all[0].members)
    expect(partyRows(s, { zone: null, grade: null, include: [], owned, maxEnlighten: null }).map((p) => p.key)).toEqual([all[0].key])
    const low = partyRows(s, { zone: null, grade: null, include: [], owned: null, maxEnlighten: 1 })
    expect(low.every((p) => p.lowE !== null && p.lowE <= 1)).toBe(true)
  })

  it('stores each party\'s loadouts in the shard the browser will look in', () => {
    const { summary, settings } = build()
    const s = summary as DtideSummary
    const top = partyRows(s, { zone: null, grade: null, include: [], owned: null, maxEnlighten: null })[0]
    const found: TeamSettings = settings[shardOf(top.key)][top.key]
    expect(found).toBeDefined()
    for (const id of top.members) {
      const m = found.members[id]
      expect(m.n).toBeGreaterThan(0)
      expect(m.e.reduce((n, [, c]) => n + c, 0)).toBe(m.n)
    }
    expect(found.samples.length).toBeGreaterThan(0)
  })
})

describe('published D-Tide files', () => {
  const dir = path.resolve('public/dtide')
  const present = fs.existsSync(path.join(dir, 'index.json'))

  it.skipIf(!present)('have a summary for every listed period and names for every character', () => {
    const index: DtideIndex = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'))
    const catalog: DtideCatalog = JSON.parse(fs.readFileSync(path.join(dir, 'catalog.json'), 'utf8'))
    for (const { period } of index.periods) {
      const summary: DtideSummary = JSON.parse(fs.readFileSync(path.join(dir, String(period), 'summary.json'), 'utf8'))
      for (const id of summary.chars) expect(catalog.characters[id]?.ko, id).toBeTruthy()
      expect(summary.teams.length).toBeGreaterThan(0)
    }
  })
})
