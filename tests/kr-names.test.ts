import { describe, it, expect } from 'vitest'
import krNames from '@/db/kr-names.json'
import { getAwakeners, getWheels } from '@/lib/db'
import { generateTeams } from '@/lib/generate'
import { fullRoster } from './helpers'
import covenantsRaw from '@/db/covenants.json'

const covenantIds = new Set(
  (Array.isArray(covenantsRaw) ? covenantsRaw : Object.values(covenantsRaw)).map(
    (c: { id: string }) => c.id
  )
)

describe('Korean names (db/kr-names.json)', () => {
  it('covers every awakener, wheel and covenant', () => {
    expect(Object.keys(krNames.awakeners).sort()).toEqual(Object.keys(getAwakeners()).sort())
    expect(Object.keys(krNames.wheels).sort()).toEqual(Object.keys(getWheels()).sort())
    expect(Object.keys(krNames.covenants).sort()).toEqual([...covenantIds].sort())
  })

  it('reports nothing unmatched', () => {
    for (const list of Object.values(krNames.unmatched)) expect(list).toEqual([])
  })

  it('uses each Info.kr entry once', () => {
    for (const group of [krNames.awakeners, krNames.wheels, krNames.covenants]) {
      const ids = Object.values(group).map((v) => v.infoKrId)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })

  it('maps known pairs', () => {
    const ko = (id: string) => (krNames.awakeners as Record<string, { ko: string }>)[id]?.ko
    const byName = Object.fromEntries(Object.values(getAwakeners()).map((a) => [a.name, a.id]))
    expect(ko(byName['Tawil'])).toBe('타비')
    expect(ko(byName['Ogier: Oathbound'])).toBe('서약·오지에')
  })

  it('generates a full D-Tide lineup with Korean names when APP_LOCALE=ko', () => {
    process.env.APP_LOCALE = 'ko'
    try {
      const tawilId = Object.values(getAwakeners()).find((a) => a.nameEn === 'Tawil')?.id
      expect(tawilId).toBeDefined()
      expect(getAwakeners()[tawilId!].name).toBe('타비')
      const r = generateTeams({ roster: fullRoster(), mode: 'dtide' })
      expect(r.teams).toHaveLength(5)
    } finally {
      delete process.env.APP_LOCALE
    }
  })
})
