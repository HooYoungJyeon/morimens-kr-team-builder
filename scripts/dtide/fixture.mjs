#!/usr/bin/env node
/**
 * Write a small, made-up D-Tide dataset in Info.kr's API format, for local
 * development and tests when the real API is not reachable. Never published:
 * it goes to .cache/ (git-ignored) or a temp folder.
 *
 *   node scripts/dtide/fixture.mjs --from <Info.kr clone> [--out .cache/dtide] [--period 75]
 */
import fs from 'node:fs'
import path from 'node:path'

export function makeFixture({ characterIds, wheelIds, covenantIds, period = 75, seed = 7 }) {
  let s = seed
  const rand = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32)
  const pick = (list) => list[Math.floor(rand() * list.length)]
  const ids = characterIds.slice(0, 16)
  const teams = []
  const seen = new Set()
  while (teams.length < 24) {
    const members = new Set()
    while (members.size < 4) members.add(pick(ids))
    const key = [...members].sort().join('|')
    if (seen.has(key)) continue
    seen.add(key)
    const buckets = []
    for (let wave = 1; wave <= 5; wave++) {
      if (rand() < 0.4) continue
      const difficulty = String(1 + Math.floor(rand() * 7))
      if (buckets.some((b) => b.wave === wave && b.difficulty === difficulty)) continue
      const count = 1 + Math.floor(rand() * 60)
      buckets.push({ wave, difficulty, count, gearCount: count })
    }
    if (buckets.length) teams.push({ members: [...members].sort(), buckets })
  }
  const clears = { schemaVersion: 1, period, collectedAt: 1796700000, coverage: 'sample', source: 'fixture', teams }
  const attrs = [
    ['crit_rate', '크리티컬 확률', '%'],
    ['crit_dmg', '크리티컬 피해', '%'],
    ['atk', '공격력', 'pt'],
  ]
  const snapshots = {}
  for (const id of ids) {
    const rows = []
    for (const t of teams.filter((t) => t.members.includes(id))) {
      for (const b of t.buckets) {
        rows.push({
          wave: b.wave,
          difficulty: b.difficulty,
          count: Math.max(1, Math.floor(b.count / 3)),
          members: t.members.map((m) => ({
            characterId: m,
            enlightenment: Math.floor(rand() * 4),
            borrowed: rand() < 0.1,
            wheels: rand() < 0.1 ? null : [{ id: pick(wheelIds), level: Math.floor(rand() * 16) }, { id: pick(wheelIds), level: 15 }].filter((w, i, a) => a.findIndex((x) => x.id === w.id) === i),
            covenant:
              rand() < 0.1
                ? null
                : {
                    completion: 60 + Math.floor(rand() * 41),
                    parts: Array.from({ length: 6 }, (_, i) => ({
                      slot: i + 1,
                      setId: i < 4 ? covenantIds[0] : pick(covenantIds),
                      main: { ...attrObj(attrs[i % 3]), value: 10 + i },
                      subs: [{ ...attrObj(attrs[(i + 1) % 3]), value: 2.5 }],
                    })),
                  },
          })),
        })
      }
    }
    snapshots[id] = compact({ characterId: id, period, collectedAt: 1796700000, coverage: 'sample', source: 'fixture', rows })
  }
  return { clears, snapshots }
}

const attrObj = ([id, label, unit]) => ({ id, label, unit })

/** Info.kr's compactUsage (schemaVersion 2), so the fixture exercises the decoder. */
export function compact(data) {
  const characters = [], wheels = [], sets = [], attributes = [], members = []
  const maps = new Map()
  const intern = (list, value) => {
    let map = maps.get(list)
    if (!map) maps.set(list, (map = new Map()))
    const key = JSON.stringify(value)
    if (!map.has(key)) {
      map.set(key, list.length)
      list.push(value)
    }
    return map.get(key)
  }
  const statRef = (s) => [intern(attributes, [s.id, s.label, s.unit]), s.value]
  const rows = data.rows.map((r) => [
    r.wave,
    r.difficulty,
    r.count,
    r.members.map((m) =>
      intern(members, [
        intern(characters, m.characterId),
        m.enlightenment,
        m.borrowed,
        m.wheels === null ? null : m.wheels.map((w) => [intern(wheels, w.id), w.level]),
        m.covenant === null ? null : [m.covenant.completion, m.covenant.parts.map((p) => [intern(sets, p.setId), statRef(p.main), p.subs.map(statRef)])],
      ]),
    ),
  ])
  return { schemaVersion: 2, characterId: data.characterId, period: data.period, collectedAt: data.collectedAt, coverage: data.coverage, source: data.source, characters, wheels, sets, attributes, members, rows }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2)
  const arg = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d)
  const from = arg('--from')
  if (!from) throw new Error('--from <Info.kr clone> is required')
  const period = Number(arg('--period', 75))
  const out = path.resolve(arg('--out', '.cache/dtide'), String(period))
  const read = (f) => JSON.parse(fs.readFileSync(path.join(from, f), 'utf8'))
  const { clears, snapshots } = makeFixture({
    characterIds: read('data/character_manifest.json').map((c) => c.id),
    wheelIds: read('data/wheel_list.json').map((w) => w.english_name),
    covenantIds: read('data/covenant_list.json').map((c) => c.english_name),
    period,
  })
  fs.mkdirSync(path.join(out, 'characters'), { recursive: true })
  fs.writeFileSync(path.join(out, 'clears.json'), JSON.stringify(clears))
  for (const [id, snap] of Object.entries(snapshots)) fs.writeFileSync(path.join(out, 'characters', `${id}.json`), JSON.stringify(snap))
  console.log(`fixture: ${clears.teams.length} parties, ${Object.keys(snapshots).length} snapshots -> ${out}`)
}
