import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildDb, fitGrowth, mainstatOf } from '../scripts/build-db.mjs'

const db = (file: string) => JSON.parse(fs.readFileSync(path.resolve('db', file), 'utf8'))
const legacy = { awakeners: db('legacy/awakeners.json'), wheels: db('legacy/wheels.json'), covenants: db('legacy/covenants.json') }
const idMap = db('kr-names.json')
const annotations = JSON.parse(fs.readFileSync(path.resolve('annotations/awakeners.json'), 'utf8'))

// stat(level) = ceil((20 + level) * growth), as the game and lib/stats.ts use.
const levels = (con: number, atk: number, def: number) =>
  Array.from({ length: 90 }, (_, i) => {
    const level = i + 1
    const at = (g: number) => Math.ceil((20 + level) * g - 1e-9)
    return { level, physique: at(con), attack: at(atk), defense: at(def) }
  })

const [tawilId, tawil] = Object.entries(idMap.awakeners).find(([, v]) => (v as { infoKrId: string }).infoKrId === 'tawil')! as [string, { infoKrId: string; ko: string }]
const [someWheelId, someWheel] = Object.entries(idMap.wheels)[0] as [string, { infoKrId: string }]
const [someCovId, someCov] = Object.entries(idMap.covenants)[0] as [string, { infoKrId: string }]

/** A small Info.kr input: one known character and one that SKeyDB never had. */
function input() {
  return {
    infoKr: {
      manifest: [
        { id: 'tawil', name: tawil.ko, relems: legacy.awakeners[tawilId].realm.toLowerCase(), class: legacy.awakeners[tawilId].type.toLowerCase(), grade: 'ssr', client_id: 1, image_thumb: 'images/t.webp' },
        { id: 'newbie', name: '새내기', relems: 'aequor', class: 'chorus', grade: 'ssr', client_id: 2, image_thumb: 'images/client_art/thumb/newbie.webp' },
      ],
      effects: {
        newbie: {
          skills: [
            { type: '명령', name: '타격', cost: { type: '산출력', value: 1 }, effect: '피해를 입힌다.' },
            { type: '명령', name: '방어', cost: { type: '산출력', value: 1 }, effect: '방어막을 얻는다.' },
            { type: '명령', name: '첫째', cost: { type: '산출력', value: 1 }, effect: '...' },
            { type: '명령', name: '둘째', cost: { type: '산출력', value: 2 }, effect: '...' },
            { type: '영지 각성', name: '각성', effect: '...' },
            { type: '광기 폭발', name: '폭발', effect: '...' },
          ],
          enlighten: [1, 2, 3, 4, 5].map((n) => ({ name: `돌파${n}`, effect: '...' })),
          traits: [
            { name: '광기의 징조', effect: '...', level_range: 'Lv. 1 ~ 12' },
            { name: '고유 특성', effect: '...', level_range: null },
          ],
          dimensionalImage: { sourceIcon: 'Icon/X_C99.png' },
        },
      },
      growth: {
        tawil: { sourceQuality: 'Orange', levels: levels(1.55, 1.9, 1.6), configuredNonLevelAttributes: { crit: 5 } },
        newbie: { sourceQuality: 'UR', levels: levels(1.65, 2.1, 0.95), configuredNonLevelAttributes: { crit: 6.6, crit_damage: 50 } },
      },
      wheels: [
        { english_name: someWheel.infoKrId, korean_name: '기존 명륜', grade: legacy.wheels[someWheelId].rarity === 'MYTHIC' ? 'SSR' : legacy.wheels[someWheelId].rarity, main_stat: '크리티컬 확률 21.6%', description: '...', owner_character_ids: [] },
        { english_name: 'wheel_newbie_ssr', korean_name: '새내기의 명륜', grade: 'SSR', main_stat: '은열쇠 충전 36', description: '효과', owner_character_ids: ['newbie'] },
        { english_name: 'wheel_free_ssr', korean_name: '누구나 명륜', grade: 'SSR', main_stat: '피해 증폭 12%', description: '효과', owner_character_ids: [] },
      ],
      covenants: [{ english_name: someCov.infoKrId, korean_name: '기존 계약', set_effect_3: '3세트', set_effect_6: '6세트', tags: [] }],
      rules: { character_tags: { 힐: ['newbie'], '영구 힘 추가': ['newbie'] } },
      settings: {
        newbie: [
          {
            settingName: '범용',
            myeongryun_ssr: { main_id: 'wheel_newbie_ssr', substitutes: [someWheel.infoKrId, 'wheel_unknown'] },
            covenant: { main_id: someCov.infoKrId, substitutes: [], main_stats: ['은열쇠 충전'] },
          },
        ],
      },
    },
    legacy,
    idMap,
    annotations,
  }
}

describe('Info.kr character DB builder', () => {
  it('reads Korean main stats', () => {
    expect(mainstatOf('크리티컬 확률 21.6%')).toBe('CRIT_RATE')
    expect(mainstatOf('영역 숙련 36')).toBe('REALM_MASTERY')
    expect(mainstatOf('모르는 스탯 3')).toBeNull()
  })

  it('recovers per-level growth from the level table', () => {
    expect(fitGrowth(levels(1.65, 2.1, 0.95), 'attack')).toBe(2.1)
    expect(fitGrowth([{ level: 1, attack: 1 }, { level: 90, attack: 999 }], 'attack')).toBeNull()
  })

  it('keeps known characters under their existing ID, with their annotation', () => {
    const { awakeners } = buildDb(input())
    const t = awakeners[tawilId]
    expect(t.nameKo).toBe(tawil.ko)
    expect(t.annotation).toEqual(legacy.awakeners[tawilId].annotation)
    expect(t.skills).toEqual(legacy.awakeners[tawilId].skills)
  })

  it('adds a character Info.kr has and SKeyDB never had', () => {
    const { awakeners, wheels, report } = buildDb(input())
    const n = awakeners['ikr-newbie']
    expect(n).toBeDefined()
    expect(n.name).toBe('새내기')
    expect(n.realm).toBe('AEQUOR')
    expect(n.type).toBe('CHORUS')
    expect(n.rarity).toBe('Genesis')
    expect(n.ingameId).toBe('C99')
    expect(n.skills.map((s: { slot: string }) => s.slot)).toEqual(['Strike', 'Defense', 'Skill1', 'Skill2', 'Rouse', 'Exalt'])
    expect(n.enlightens.map((e: { slot: string }) => e.slot)).toEqual(['E1', 'E2', 'E3', 'OverExalt', 'AbsoluteAxiom'])
    expect(n.talents.map((t: { family: string }) => t.family)).toEqual(['madness_omen', 'passive'])
    expect(n.statScaling).toEqual({ CON: 1.65, ATK: 2.1, DEF: 0.95 })
    expect(n.baseStatsLv1).toEqual({ CON: 35, ATK: 45, DEF: 20 })
    expect(n.annotationPending).toBe(true)
    // Nobody annotated it yet: roles are guessed from Info.kr tags, and marked so.
    expect(n.annotation.estimated).toBe(true)
    expect(n.annotation.teamRoles).toEqual(['healer', 'str_support'])
    expect(report.newAwakeners).toEqual([{ id: 'ikr-newbie', name: '새내기' }])
    expect(report.pendingAnnotation.map((p: { id: string }) => p.id)).toContain('ikr-newbie')

    // Its signature wheel points at it; an ownerless SSR is filed as Mythic.
    expect(wheels['ikr-wheel_newbie_ssr'].ownerAwakenerId).toBe('ikr-newbie')
    expect(wheels['ikr-wheel_newbie_ssr'].mainstatKey).toBe('KEYFLARE_REGEN')
    expect(wheels['ikr-wheel_free_ssr'].rarity).toBe('MYTHIC')

    // Info.kr's recommended setting becomes its build, in our IDs.
    const b = n.build.builds[0]
    expect(b.recommendedWheels[0]).toEqual({ wheelIds: ['ikr-wheel_newbie_ssr'], tier: 'BIS_SSR' })
    expect(b.recommendedWheels[1].wheelIds).toEqual([someWheelId])
    expect(b.recommendedCovenantIds).toEqual([someCovId])
  })

  it('lists new records after the known ones, so known ones keep their order', () => {
    const { awakeners } = buildDb(input())
    expect(Object.keys(awakeners)).toEqual([tawilId, 'ikr-newbie'])
  })
})

describe('committed character DB (db/*.json)', () => {
  it('has a Korean name and an Info.kr ID on every record', () => {
    for (const file of ['awakeners.json', 'wheels.json', 'covenants.json']) {
      for (const rec of Object.values(db(file)) as { id: string; nameKo?: string; infoKrId?: string }[]) {
        expect(rec.nameKo, `${file} ${rec.id}`).toBeTruthy()
        expect(rec.infoKrId, `${file} ${rec.id}`).toBeTruthy()
      }
    }
  })

  it('keeps every legacy ID, so saved rosters still resolve', () => {
    for (const file of ['awakeners.json', 'wheels.json', 'covenants.json']) {
      const now = db(file)
      for (const id of Object.keys(db(`legacy/${file}`))) expect(now[id], `${file} ${id}`).toBeDefined()
    }
  })
})
