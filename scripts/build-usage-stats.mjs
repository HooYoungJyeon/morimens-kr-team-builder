#!/usr/bin/env node
/**
 * Build db/usage-stats.json from real D-Tide (융재금구) clear records.
 *
 * Source: Morimens.Info.kr `data/dzone_usage_current.json` (CC BY-NC-SA 4.0),
 * an anonymised per-stage summary of public clears: for each of the 5 zones ×
 * 7 difficulty grades, how many clears used each awakener and the most common
 * 4-person parties (top ~100 per stage). It counts clears, not attempts, so it
 * says what people clear with, never a win rate.
 *
 * Usage:
 *   node scripts/build-usage-stats.mjs               # fetch from GitHub
 *   node scripts/build-usage-stats.mjs --from <dir>  # read <dir>/data/dzone_usage_current.json
 *
 * Needs db/kr-names.json (npm run sync:kr) to turn game client ids into app ids.
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE_URL =
  'https://raw.githubusercontent.com/Morimenz-kr/Morimens.Info.kr/main/data/dzone_usage_current.json'

// How much one clear at each difficulty grade counts. Grades 6–7 are the
// content the tool is for; easy grades are cleared by almost anything, so they
// say little about what a team is worth.
export const DIFFICULTY_WEIGHT = { 1: 0.1, 2: 0.1, 3: 0.2, 4: 0.3, 5: 0.5, 6: 1, 7: 1.5 }
const HIGH_GRADE = 6

const args = process.argv.slice(2)
const fromIdx = args.indexOf('--from')
const fromDir = fromIdx >= 0 ? args[fromIdx + 1] : null

async function loadSource() {
  if (fromDir) return JSON.parse(await readFile(path.join(fromDir, 'data', 'dzone_usage_current.json'), 'utf8'))
  const res = await fetch(SOURCE_URL)
  if (!res.ok) throw new Error(`usage snapshot: HTTP ${res.status}`)
  return res.json()
}

const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d

async function main() {
  const src = await loadSource()
  const kr = JSON.parse(await readFile(path.join(ROOT, 'db', 'kr-names.json'), 'utf8'))
  const idByClient = new Map(
    Object.entries(kr.awakeners)
      .filter(([, v]) => v.clientId != null)
      .map(([id, v]) => [Number(v.clientId), id])
  )
  const unknownTids = new Set()
  const toId = (tid) => {
    const id = idByClient.get(Number(tid))
    if (!id) unknownTids.add(tid)
    return id
  }

  const { period, since, stages } = src.data
  const parties = new Map() // key -> { ids, weighted, high, total, stages: [] }
  const awakeners = {} // id -> { weighted, high, total }
  const pairs = {} // "a|b" -> { weighted, high, total }
  const stageSummary = []

  for (const st of stages) {
    const grade = Number(st.difficulty)
    const w = DIFFICULTY_WEIGHT[grade] ?? 0
    const isHigh = grade >= HIGH_GRADE
    stageSummary.push({ zone: st.wave, grade, records: st.recordCount, partiesListed: st.parties?.length ?? 0 })

    for (const a of st.awakeners ?? []) {
      const id = toId(a.tid)
      if (!id) continue
      const e = (awakeners[id] ??= { weighted: 0, high: 0, total: 0 })
      e.weighted += a.count * w
      e.total += a.count
      if (isHigh) e.high += a.count
    }

    for (const p of st.parties ?? []) {
      const ids = p.awakeners.map((a) => toId(a.tid))
      if (ids.length !== 4 || ids.some((x) => !x)) continue
      ids.sort()
      const key = ids.join('|')
      const e = parties.get(key) ?? { ids, weighted: 0, high: 0, total: 0, stages: [] }
      e.weighted += p.count * w
      e.total += p.count
      if (isHigh) e.high += p.count
      e.stages.push({ zone: st.wave, grade, count: p.count, rate: round(p.rate) })
      parties.set(key, e)

      for (let i = 0; i < 4; i++)
        for (let j = i + 1; j < 4; j++) {
          const pk = `${ids[i]}|${ids[j]}`
          const pe = (pairs[pk] ??= { weighted: 0, high: 0, total: 0 })
          pe.weighted += p.count * w
          pe.total += p.count
          if (isHigh) pe.high += p.count
        }
    }
  }

  const partyList = [...parties.entries()]
    .map(([key, e]) => ({
      key,
      ids: e.ids,
      weighted: round(e.weighted, 2),
      high: e.high,
      total: e.total,
      stages: e.stages.sort((a, b) => b.grade - a.grade || a.zone - b.zone),
    }))
    .sort((a, b) => b.weighted - a.weighted)

  const roundAll = (o) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { ...v, weighted: round(v.weighted, 2) }]))

  const out = {
    source: {
      repo: 'https://github.com/Morimenz-kr/Morimens.Info.kr',
      file: 'data/dzone_usage_current.json',
      license: 'CC BY-NC-SA 4.0',
      period,
      since: new Date(since * 1000).toISOString(),
      fetchedAt: src.fetchedAt ? new Date(src.fetchedAt * 1000).toISOString() : null,
      recordCount: src.data.recordCount,
      note: 'Counts of public clears (top parties per stage only). Not a win rate.',
    },
    difficultyWeight: DIFFICULTY_WEIGHT,
    highGrade: HIGH_GRADE,
    stages: stageSummary,
    parties: partyList,
    awakeners: roundAll(awakeners),
    pairs: roundAll(pairs),
  }

  await writeFile(path.join(ROOT, 'db', 'usage-stats.json'), JSON.stringify(out) + '\n')
  const highRecords = stageSummary.filter((s) => s.grade >= HIGH_GRADE).reduce((s, x) => s + x.records, 0)
  console.log(
    `period ${period}: ${src.data.recordCount} clears (${highRecords} at grade ${HIGH_GRADE}+), ` +
      `${partyList.length} distinct parties, ${Object.keys(pairs).length} pairs, ${Object.keys(awakeners).length} awakeners`
  )
  if (unknownTids.size) console.log(`unknown client ids (skipped): ${[...unknownTids].join(', ')}`)
  console.log('wrote db/usage-stats.json')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
