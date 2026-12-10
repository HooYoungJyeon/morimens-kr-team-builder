#!/usr/bin/env node
/**
 * Aggregate the raw D-Tide snapshots in .cache/dtide/<period>/ (see fetch.mjs)
 * into the small static files the /stats pages read:
 *
 *   public/dtide/index.json              periods available
 *   public/dtide/catalog.json            Korean names and image IDs
 *   public/dtide/<period>/summary.json   clear counts per stage, character and party
 *   public/dtide/<period>/settings/<n>.json
 *                                        per-party loadouts (돌파, 명륜, 계약), sharded
 *
 * Output depends only on the input data, so an unchanged day writes identical
 * files and CI makes no commit.
 *
 * Morimens.Info.kr 기여자가 작성한 《망각전야》 커뮤니티 데이터·콘텐츠를 포함합니다: https://github.com/Morimenz-kr/Morimens.Info.kr
 * The output is built from Morimens.Info.kr's CC BY-NC-SA 4.0 data and is
 * shared under the same license (summary.json carries the attribution).
 * Wheel names Info.kr keeps in a JS module are read as text for two data
 * fields; the module is not executed or copied.
 *
 * Usage:
 *   node scripts/dtide/build.mjs [--period 75] [--cache <dir>] [--out <dir>] [--from <Info.kr clone>]
 */
import fs from 'node:fs'
import path from 'node:path'
import { decodeUsage, teamKey, shardOf, SHARDS, wheelKey, covenantKey, gradeOf } from './usage-codec.mjs'

const INFOKR_RAW = 'https://raw.githubusercontent.com/Morimenz-kr/Morimens.Info.kr/main'
const MAX_TEAMS = 4000 // parties listed in summary.json
const SETTINGS_TEAMS = 1500 // parties that get loadout details
const SAMPLES = 6 // example clears per party
const TOP = 3 // wheel / covenant combinations kept per member

const args = process.argv.slice(2)
const argValue = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const CACHE = path.resolve(argValue('--cache') || '.cache/dtide')
const OUT = path.resolve(argValue('--out') || 'public/dtide')
const fromDir = argValue('--from')

async function infoKrText(file) {
  if (fromDir) return fs.readFileSync(path.join(fromDir, file), 'utf8')
  const res = await fetch(`${INFOKR_RAW}/${file}`, { signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
  return res.text()
}
const infoKrJson = async (file) => JSON.parse(await infoKrText(file))
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value) + '\n')
}

function latestPeriod() {
  const periods = fs
    .readdirSync(CACHE)
    .filter((d) => /^\d+$/.test(d))
    .map(Number)
    .sort((a, b) => b - a)
  if (!periods.length) throw new Error(`No periods in ${CACHE}; run scripts/dtide/fetch.mjs first`)
  return periods[0]
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

export async function buildCatalog() {
  const [manifest, wheelList, covenantList, extraSrc] = await Promise.all([
    infoKrJson('data/character_manifest.json'),
    infoKrJson('data/wheel_list.json'),
    infoKrJson('data/covenant_list.json'),
    infoKrText('js/character-usage-equipment.mjs').catch(() => ''),
  ])
  const kr = readJson(path.resolve('db/kr-names.json'))
  const skeyOf = (group) =>
    Object.fromEntries(Object.entries(kr[group]).map(([skey, v]) => [v.infoKrId, skey]))
  const awakenerSkey = skeyOf('awakeners')
  const wheelSkey = skeyOf('wheels')
  const covenantSkey = skeyOf('covenants')

  const characters = {}
  for (const c of manifest) {
    characters[c.id] = { ko: c.name, skey: awakenerSkey[c.id] ?? null, realm: c.relems ?? null, grade: c.grade ?? null }
  }
  const wheels = {}
  for (const w of wheelList) {
    wheels[w.english_name] = { ko: w.korean_name, skey: wheelSkey[w.english_name] ?? null, grade: w.grade ?? null }
  }
  // Wheels found in records but missing from the main list (Info.kr keeps them
  // in a JS module; read the two fields we need without executing it).
  for (const m of extraSrc.matchAll(/english_name:\s*'([^']+)'[\s\S]*?korean_name:\s*'([^']+)'(?:[\s\S]*?grade:\s*'([^']+)')?/g)) {
    wheels[m[1]] ??= { ko: m[2], skey: wheelSkey[m[1]] ?? null, grade: m[3] ?? null }
  }
  const covenants = {}
  for (const c of covenantList) {
    covenants[c.english_name] = { ko: c.korean_name, skey: covenantSkey[c.english_name] ?? null }
  }
  return { characters, wheels, covenants }
}

// ---------------------------------------------------------------------------
// Aggregation
// ---------------------------------------------------------------------------

function topEntries(map, n) {
  return [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, n)
}
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d

/** Loadout summary for one member, over that member's own sample rows. */
export function memberSettings(rows, id, attrs) {
  let n = 0
  let borrowed = 0
  let wheelUnknown = 0
  let covUnknown = 0
  let completionSum = 0
  let completionN = 0
  const e = new Map()
  const wheelCombos = new Map()
  const wheelLevels = new Map() // combo -> Map(wheel -> [sum, n])
  const covCombos = new Map()
  const mains = new Map() // `${slot}|${attr}` -> count
  const subs = new Map() // attr -> [count, sum]
  for (const row of rows) {
    const m = row.members.find((x) => x.characterId === id)
    if (!m) continue
    const c = row.count
    n += c
    const lvl = m.enlightenment === null ? 'u' : m.enlightenment
    e.set(lvl, (e.get(lvl) || 0) + c)
    if (m.borrowed) borrowed += c
    const wk = wheelKey(m)
    if (wk === null) wheelUnknown += c
    else {
      wheelCombos.set(wk, (wheelCombos.get(wk) || 0) + c)
      const levels = wheelLevels.get(wk) || new Map()
      for (const w of m.wheels) {
        if (w.level === null) continue
        const acc = levels.get(w.id) || [0, 0]
        acc[0] += w.level * c
        acc[1] += c
        levels.set(w.id, acc)
      }
      wheelLevels.set(wk, levels)
    }
    const ck = covenantKey(m)
    if (ck === null) covUnknown += c
    else {
      covCombos.set(ck, (covCombos.get(ck) || 0) + c)
      if (typeof m.covenant.completion === 'number') {
        completionSum += m.covenant.completion * c
        completionN += c
      }
      const totals = new Map()
      for (const p of m.covenant.parts) {
        const mk = `${attrs.key(p.main)}`
        mains.set(`${p.slot}|${mk}`, (mains.get(`${p.slot}|${mk}`) || 0) + c)
        for (const s of p.subs) {
          const sk = attrs.key(s)
          totals.set(sk, (totals.get(sk) || 0) + s.value)
        }
      }
      for (const [sk, v] of totals) {
        const acc = subs.get(sk) || [0, 0]
        acc[0] += c
        acc[1] += v * c
        subs.set(sk, acc)
      }
    }
  }
  const slotMains = []
  for (let slot = 1; slot <= 6; slot++) {
    const inSlot = new Map([...mains].filter(([k]) => k.startsWith(`${slot}|`)).map(([k, v]) => [k.slice(2), v]))
    for (const [attr, count] of topEntries(inSlot, 2)) slotMains.push([slot, attr, count])
  }
  return {
    n,
    e: topEntries(e, 31).map(([lvl, count]) => [lvl === 'u' ? null : lvl, count]),
    b: borrowed,
    w: topEntries(wheelCombos, TOP).map(([key, count]) => {
      const levels = wheelLevels.get(key)
      const ids = key ? key.split('|') : []
      return [key, count, ids.map((wid) => (levels.get(wid) ? round(levels.get(wid)[0] / levels.get(wid)[1]) : null))]
    }),
    wu: wheelUnknown,
    c: topEntries(covCombos, TOP),
    cu: covUnknown,
    cp: completionN ? round(completionSum / completionN) : null,
    m: slotMains,
    s: [...subs.entries()]
      .sort((a, b) => b[1][0] - a[1][0] || a[0].localeCompare(b[0]))
      .slice(0, 6)
      .map(([attr, [count, sum]]) => [attr, count, round(sum / count, 2)]),
  }
}

function sampleRow(row) {
  return [
    row.wave,
    gradeOf(row.difficulty),
    row.count,
    row.members.map((m) => [
      m.characterId,
      m.enlightenment,
      m.borrowed === null ? null : m.borrowed ? 1 : 0,
      m.wheels === null ? null : m.wheels.map((w) => [w.id, w.level]),
      covenantKey(m),
      m.covenant?.completion ?? null,
    ]),
  ]
}

export function aggregate({ clears, snapshots, characterOrder }) {
  // Attribute dictionary shared by every snapshot of the period.
  const attrIndex = new Map()
  const attrList = []
  const attrs = {
    key(s) {
      const k = `${s.id}:${s.unit}`
      if (!attrIndex.has(k)) {
        attrIndex.set(k, attrList.length)
        attrList.push([s.id, s.label, s.unit])
      }
      return k
    },
  }

  // Party rows seen from each member's perspective.
  const teamRows = new Map() // key -> Map(perspective id -> rows)
  for (const snap of snapshots) {
    for (const row of snap.rows) {
      if (row.members.length !== 4 || gradeOf(row.difficulty) === null) continue
      const key = teamKey(row.members.map((m) => m.characterId))
      let byChar = teamRows.get(key)
      if (!byChar) teamRows.set(key, (byChar = new Map()))
      const list = byChar.get(snap.characterId) || []
      list.push(row)
      byChar.set(snap.characterId, list)
    }
  }

  // Clear counts per party and stage. Prefer the exact clear index; without
  // it, fall back to the largest count any one perspective saw.
  let teams
  if (clears?.teams?.length) {
    teams = clears.teams.map((t) => ({
      key: teamKey(t.members),
      members: [...t.members].sort(),
      buckets: t.buckets
        .map((b) => [b.wave, gradeOf(b.difficulty), b.count])
        .filter((b) => b[1] !== null),
    }))
  } else {
    teams = [...teamRows.entries()].map(([key, byChar]) => {
      const best = new Map()
      for (const rows of byChar.values()) {
        const local = new Map()
        for (const r of rows) {
          const s = `${r.wave}:${gradeOf(r.difficulty)}`
          local.set(s, (local.get(s) || 0) + r.count)
        }
        for (const [s, c] of local) best.set(s, Math.max(best.get(s) || 0, c))
      }
      return {
        key,
        members: key.split('|'),
        buckets: [...best].map(([s, c]) => [...s.split(':').map(Number), c]),
      }
    })
  }
  teams = teams.filter((t) => t.buckets.length)
  for (const t of teams) {
    t.buckets.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    t.total = t.buckets.reduce((n, b) => n + b[2], 0)
  }
  teams.sort((a, b) => b.total - a.total || a.key.localeCompare(b.key))

  // Character index: Info.kr's order, then anything new seen in the data.
  const chars = [...characterOrder]
  const charIdx = new Map(chars.map((id, i) => [id, i]))
  const idx = (id) => {
    if (!charIdx.has(id)) {
      charIdx.set(id, chars.length)
      chars.push(id)
    }
    return charIdx.get(id)
  }

  // Exact per-stage totals and character counts (from every party, before truncation).
  const stageTotals = new Map()
  const charCounts = new Map()
  for (const t of teams) {
    for (const [w, g, c] of t.buckets) {
      const s = `${w}:${g}`
      stageTotals.set(s, (stageTotals.get(s) || 0) + c)
      const per = charCounts.get(s) || new Map()
      for (const id of t.members) per.set(idx(id), (per.get(idx(id)) || 0) + c)
      charCounts.set(s, per)
    }
  }

  // Loadouts for the most-cleared parties that have sample rows.
  const settings = Array.from({ length: SHARDS }, () => ({}))
  let withSettings = 0
  const listed = teams.slice(0, MAX_TEAMS)
  for (const t of listed) {
    const byChar = teamRows.get(t.key)
    t.lowE = null
    t.has = 0
    if (!byChar) continue
    // Lowest investment seen: the smallest "highest 돌파 in the party".
    for (const rows of byChar.values()) {
      for (const r of rows) {
        const levels = r.members.map((m) => m.enlightenment)
        if (levels.some((l) => l === null)) continue
        const top = Math.max(...levels)
        if (t.lowE === null || top < t.lowE) t.lowE = top
      }
    }
    if (withSettings >= SETTINGS_TEAMS) continue
    const members = {}
    let anchor = null
    let anchorN = -1
    for (const id of t.members) {
      const rows = byChar.get(id) || []
      members[id] = memberSettings(rows, id, attrs)
      if (members[id].n > anchorN) {
        anchor = id
        anchorN = members[id].n
      }
    }
    const samples = [...(byChar.get(anchor) || [])]
      .sort((a, b) => b.count - a.count || b.difficulty.localeCompare(a.difficulty) || a.wave - b.wave)
      .slice(0, SAMPLES)
      .map(sampleRow)
    settings[shardOf(t.key)][t.key] = { members, samples }
    t.has = 1
    withSettings++
  }

  const stageKeys = [...stageTotals.keys()].sort((a, b) => {
    const [aw, ag] = a.split(':').map(Number)
    const [bw, bg] = b.split(':').map(Number)
    return aw - bw || ag - bg
  })
  const summary = {
    chars,
    stages: stageKeys.map((s) => [...s.split(':').map(Number), stageTotals.get(s)]),
    charCounts: Object.fromEntries(
      stageKeys.map((s) => [s, [...charCounts.get(s)].sort((a, b) => b[1] - a[1] || a[0] - b[0])]),
    ),
    teams: listed.map((t) => [...t.members.map(idx), t.buckets, t.lowE, t.has]),
    teamsTotal: teams.length,
    truncated: teams.length > listed.length,
    attributes: attrList,
  }
  return { summary, settings, withSettings }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const period = Number(argValue('--period')) || latestPeriod()
  const dir = path.join(CACHE, String(period))
  const clearsFile = path.join(dir, 'clears.json')
  const clears = fs.existsSync(clearsFile) ? readJson(clearsFile) : null
  const charDir = path.join(dir, 'characters')
  const files = fs.existsSync(charDir) ? fs.readdirSync(charDir).filter((f) => f.endsWith('.json')).sort() : []
  const snapshots = files.map((f) => decodeUsage(readJson(path.join(charDir, f))))
  if (!clears && !snapshots.length) throw new Error(`No data for period ${period}`)

  const catalog = await buildCatalog()
  const { summary, settings, withSettings } = aggregate({
    clears,
    snapshots,
    characterOrder: Object.keys(catalog.characters),
  })
  // Keep names for anything new the data mentions but the manifest doesn't.
  for (const id of summary.chars) catalog.characters[id] ??= { ko: id, skey: null, realm: null, grade: null }

  const collectedAt = Math.max(clears?.collectedAt || 0, ...snapshots.map((s) => s.collectedAt || 0))
  const out = path.join(OUT, String(period))
  fs.rmSync(path.join(out, 'settings'), { recursive: true, force: true })
  writeJson(path.join(out, 'summary.json'), {
    period,
    collectedAt,
    coverage: clears?.coverage ?? 'sample',
    source: 'Morimens.Info.kr',
    attribution: 'Morimens.Info.kr 기여자가 작성한 《망각전야》 커뮤니티 데이터·콘텐츠를 포함합니다: https://github.com/Morimenz-kr/Morimens.Info.kr',
    license: 'CC BY-NC-SA 4.0',
    exactCounts: Boolean(clears?.teams?.length),
    snapshots: snapshots.length,
    ...summary,
  })
  settings.forEach((shard, i) => writeJson(path.join(out, 'settings', `${i}.json`), shard))
  writeJson(path.join(OUT, 'catalog.json'), catalog)

  const indexFile = path.join(OUT, 'index.json')
  const index = fs.existsSync(indexFile) ? readJson(indexFile) : { periods: [] }
  const total = summary.stages.reduce((n, s) => n + s[2], 0)
  index.periods = [
    ...index.periods.filter((p) => p.period !== period),
    { period, collectedAt, clears: total, parties: summary.teamsTotal },
  ].sort((a, b) => b.period - a.period)
  index.current = index.periods[0].period
  writeJson(indexFile, index)

  console.log(
    JSON.stringify({
      period,
      clears: total,
      parties: summary.teamsTotal,
      listed: summary.teams.length,
      withSettings,
      snapshots: snapshots.length,
      exactCounts: Boolean(clears?.teams?.length),
      summaryKB: Math.round(fs.statSync(path.join(out, 'summary.json')).size / 1024),
      settingsKB: Math.round(
        settings.reduce((n, _, i) => n + fs.statSync(path.join(out, 'settings', `${i}.json`)).size, 0) / 1024,
      ),
    }),
  )
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
