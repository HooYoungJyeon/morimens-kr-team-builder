#!/usr/bin/env node
/**
 * Download the D-Tide (융재금구) clear records that Morimens.Info.kr publishes,
 * into .cache/dtide/<period>/ for scripts/dtide/build.mjs to aggregate.
 *
 * Info.kr pays for the API, so this is deliberately gentle:
 *   - one request at a time, with a pause between requests;
 *   - each character's snapshot is checked first with the tiny `metadata=1`
 *     call, and the full snapshot (~2 MB) is downloaded only when its hash
 *     changed since the last run (the cache is kept between CI runs);
 *   - meant to run once a day from CI, never per page view.
 *
 * Morimens.Info.kr 기여자가 작성한 《망각전야》 커뮤니티 데이터·콘텐츠를 포함합니다: https://github.com/Morimenz-kr/Morimens.Info.kr
 * The records are Morimens.Info.kr's data under CC BY-NC-SA 4.0: used
 * non-commercially, with attribution, and the aggregates built from them are
 * shared under the same license. Not endorsed by Morimens.Info.kr.
 * See docs/kr/dtide-stats.md.
 *
 * Usage:
 *   node scripts/dtide/fetch.mjs                 # current period
 *   node scripts/dtide/fetch.mjs --period 74     # a specific period
 *   node scripts/dtide/fetch.mjs --from <dir>    # read Info.kr catalogs from a local clone
 */
import fs from 'node:fs'
import path from 'node:path'

const API = process.env.DTIDE_API || 'https://carriepigeon.khj613401.workers.dev'
const INFOKR_RAW = 'https://raw.githubusercontent.com/Morimenz-kr/Morimens.Info.kr/main'
const CACHE = path.resolve('.cache/dtide')
const PAUSE_MS = 400
const TIMEOUT_MS = 60_000

const args = process.argv.slice(2)
const argValue = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const fromDir = argValue('--from')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function infoKrJson(file) {
  if (fromDir) return JSON.parse(fs.readFileSync(path.join(fromDir, file), 'utf8'))
  const res = await fetch(`${INFOKR_RAW}/${file}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
  return res.json()
}

async function api(pathname, { allow404 = false } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(API + pathname, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (res.status === 404 && allow404) return null
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.json()
    } catch (err) {
      if (attempt >= 3) throw new Error(`${pathname}: ${err.message}`)
      await sleep(5000 * attempt)
    }
  }
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value))
}

async function main() {
  const period = Number(argValue('--period')) || (await infoKrJson('data/dzone_current.json')).period
  if (!Number.isSafeInteger(period) || period <= 0) throw new Error('Could not determine the D-Tide period')
  // The manifest lists every character Info.kr knows, so a new release is
  // picked up here without any change on our side.
  const manifest = await infoKrJson('data/character_manifest.json')
  const dir = path.join(CACHE, String(period))
  const stateFile = path.join(CACHE, 'state.json')
  const state = readJson(stateFile, { characters: {} })
  const log = { period, checked: 0, downloaded: 0, unchanged: 0, missing: [] }

  // Team clear counts: one request.
  const clears = await api(`/api/dzone/clears?period=${period}`, { allow404: true })
  if (clears?.data) writeJson(path.join(dir, 'clears.json'), clears.data)
  else log.missing.push('clears')
  await sleep(PAUSE_MS)

  for (const { id } of manifest) {
    const file = path.join(dir, 'characters', `${id}.json`)
    const meta = await api(`/api/dzone/character/${encodeURIComponent(id)}/usage?period=${period}&metadata=1`, { allow404: true })
    log.checked++
    await sleep(PAUSE_MS)
    if (!meta?.data) {
      log.missing.push(id)
      continue
    }
    const key = `${period}:${id}`
    const known = state.characters[key]
    const hash = meta.snapshotHash ?? String(meta.data.collectedAt)
    if (known?.hash === hash && fs.existsSync(file)) {
      log.unchanged++
      continue
    }
    const full = await api(`/api/dzone/character/${encodeURIComponent(id)}/usage?period=${period}`, { allow404: true })
    await sleep(PAUSE_MS)
    if (!full?.data) {
      log.missing.push(id)
      continue
    }
    writeJson(file, full.data)
    state.characters[key] = { hash, collectedAt: meta.data.collectedAt }
    log.downloaded++
  }

  state.updatedAt = new Date().toISOString()
  writeJson(stateFile, state)
  console.log(JSON.stringify(log))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
