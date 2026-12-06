import { describe, it, expect } from 'vitest'
import { parseSkeydbCollection, applySkeydbCollection } from '@/lib/skeydb-import'
import { createEmptyRoster } from '@/lib/roster'
import { getAwakeners, getWheels, getPosses } from '@/lib/db'

const known = {
  awakenerIds: Object.keys(getAwakeners()),
  wheelIds: Object.keys(getWheels()),
  posseIds: Object.keys(getPosses()),
}
const idByName = (n: string) => Object.values(getAwakeners()).find((a) => a.name === n)!.id

// Shaped like SKeyDB's "Save to File" download (collection v2 envelope).
function skeydbFile(payload: Record<string, unknown>, version = 2) {
  return JSON.stringify({ version, updatedAt: '2026-12-06T00:00:00.000Z', payload: { displayUnowned: true, ...payload } })
}

describe('parseSkeydbCollection', () => {
  it('reads a v2 SKeyDB collection file', () => {
    const r = parseSkeydbCollection(skeydbFile({ ownedAwakeners: { 'awakener-0001': 2 }, awakenerLevels: {}, ownedWheels: {}, ownedPosses: {} }))
    expect(r.ok).toBe(true)
  })

  it('rejects broken JSON, other files and other versions', () => {
    expect(parseSkeydbCollection('{nope')).toEqual({ ok: false, error: 'invalid_json' })
    expect(parseSkeydbCollection(JSON.stringify({ awakeners: {}, wheels: {} }))).toEqual({ ok: false, error: 'not_skeydb' })
    expect(parseSkeydbCollection(skeydbFile({ ownedAwakeners: {} }, 1))).toEqual({ ok: false, error: 'unsupported_version' })
  })
})

describe('applySkeydbCollection', () => {
  const thais = idByName('Thais')
  const tulu = idByName('Tulu: Godking')
  const lotan = idByName('Lotan') // a free starter

  it('maps SKeyDB dupe counts onto E0–E3 and +1–+12', () => {
    const parsed = parseSkeydbCollection(
      skeydbFile({
        ownedAwakeners: { [thais]: 0, [tulu]: 7 },
        awakenerLevels: { [thais]: 70, [tulu]: 90 },
        ownedWheels: { 'wheel-0185': 2, 'wheel-0001': 15 },
        ownedPosses: { 'posse-0065': 0 },
      })
    )
    if (!parsed.ok) throw new Error('parse failed')
    const { roster, summary } = applySkeydbCollection(createEmptyRoster(), parsed.collection, known)
    expect(roster.awakeners[thais]).toMatchObject({ owned: true, enlightenSlot: 'E0', enlightenCopies: 0, characterLevel: 70 })
    // 7 dupes = 8 copies = Over-Exalt.
    expect(roster.awakeners[tulu]).toMatchObject({ owned: true, enlightenSlot: 'OE', enlightenCopies: 0, characterLevel: 90 })
    expect(roster.wheels['wheel-0185']).toEqual({ owned: true, starLevel: 2, stackLevel: 0 })
    expect(roster.wheels['wheel-0001']).toEqual({ owned: true, starLevel: 3, stackLevel: 12 })
    expect(roster.posses['posse-0065']).toEqual({ unlocked: true })
    expect(summary).toMatchObject({ awakeners: 2, wheels: 2, posses: 1, unknownIds: [] })
  })

  it('unowns what the file leaves out, except free starters, and keeps app-only data', () => {
    const base = createEmptyRoster()
    base.awakeners[thais] = { ...base.awakeners[lotan], owned: true, skillLevels: { ...base.awakeners[lotan].skillLevels, Exalt: 6 } }
    base.wheels['wheel-0185'] = { owned: true, starLevel: 3, stackLevel: 0 }
    const parsed = parseSkeydbCollection(skeydbFile({ ownedAwakeners: { [tulu]: 0 }, awakenerLevels: {}, ownedWheels: {}, ownedPosses: {} }))
    if (!parsed.ok) throw new Error('parse failed')
    const { roster } = applySkeydbCollection(base, parsed.collection, known)
    expect(roster.awakeners[thais].owned).toBe(false)
    expect(roster.awakeners[thais].skillLevels.Exalt).toBe(6)
    expect(roster.wheels['wheel-0185'].owned).toBe(false)
    expect(roster.awakeners[lotan].owned).toBe(true)
  })

  it('reports ids this app does not have yet instead of failing', () => {
    const parsed = parseSkeydbCollection(skeydbFile({ ownedAwakeners: { 'awakener-9999': 0 }, awakenerLevels: {}, ownedWheels: { 'wheel-9999': 0 }, ownedPosses: {} }))
    if (!parsed.ok) throw new Error('parse failed')
    const { summary } = applySkeydbCollection(createEmptyRoster(), parsed.collection, known)
    expect(summary.unknownIds).toEqual(['awakener-9999', 'wheel-9999'])
  })
})
