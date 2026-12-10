#!/usr/bin/env node
/**
 * Build db/kr-names.json: Korean display names for awakeners, wheels and
 * covenants, linked to the SKeyDB ids this app uses.
 *
 * Korean names come from Morimens.Info.kr (github.com/Morimenz-kr/Morimens.Info.kr),
 * whose data is licensed CC BY-NC-SA 4.0. Game names themselves belong to the
 * game's owners; see README "Credits".
 *
 * Usage:
 *   node scripts/build-kr-names.mjs                 # fetch Info.kr data from GitHub
 *   node scripts/build-kr-names.mjs --from <dir>    # read <dir>/data/*.json from a local clone
 *   node scripts/build-kr-names.mjs --check         # exit 1 if anything is unmatched
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const INFOKR_RAW = 'https://raw.githubusercontent.com/Morimenz-kr/Morimens.Info.kr/main'

const args = process.argv.slice(2)
const fromIdx = args.indexOf('--from')
const fromDir = fromIdx >= 0 ? args[fromIdx + 1] : null
const checkOnly = args.includes('--check')

async function loadInfoKr(file) {
  if (fromDir) return JSON.parse(await readFile(path.join(fromDir, 'data', file), 'utf8'))
  const res = await fetch(`${INFOKR_RAW}/data/${file}`)
  if (!res.ok) throw new Error(`Info.kr ${file}: HTTP ${res.status}`)
  return res.json()
}
async function loadDb(file) {
  const raw = JSON.parse(await readFile(path.join(ROOT, 'db', 'legacy', file), 'utf8'))
  return Array.isArray(raw) ? raw : Object.values(raw)
}

const slugify = (s) =>
  String(s)
    .toLowerCase()
    .replace(/^(wheel|covenant)_/, '')
    .replace(/['’"「」]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

// Info.kr and SKeyDB name covenants differently (internal ids vs English titles).
// Each pair below was checked against the 3-piece set bonus, which must agree.
const COVENANT_MAP = {
  covenant_April: 'april-tribute',
  covenant_vampire: 'life-drain',
  covenant_medicine: 'dream-of-medicine',
  covenant_party: 'feast-from-afar',
  covenant_deus: 'deus-ex-machina',
  covenant_reEvolve: 're-evolution',
  covenant_wolf: 'steppenwolf',
  covenant_rabbit: 'cursed-rabbit',
  covenant_blood: 'scarlet-embrace',
  covenant_scarlet: 'crimson-pulse',
  covenant_twins_black: 'twisted-twins-black',
  covenant_twins_white: 'twisted-twins-white',
  covenant_butterfly: 'organic-form',
  covenant_betray: 'paradox',
  covenant_sungood: 'photosynthesis-ritual',
  covenant_36rings: 'ring-of-chamber-36',
  covenant_virgin: 'cocoon-of-the-maiden',
  covenant_snail: 'sweet-slug',
  covenant_grave: 'burial-grounds-sighs',
  covenant_revelation: 'unstained-chronicle',
  covenant_ocean: 'returnal-line',
  covenant_moonmaking: 'lunawright',
  covenant_misfortune_reborn: 'doom-recurring',
  covenant_living_will: 'mare-cogitans',
}

// Info.kr wheel ids whose English slug differs from SKeyDB's. Filled from the
// unmatched report; each entry should be checked by owner or description.
const WHEEL_SLUG_OVERRIDES = JSON.parse(
  await readFile(path.join(ROOT, 'annotations', 'kr-wheel-overrides.json'), 'utf8').catch(() => '{}')
)

const MAINSTAT_KO = {
  '크리티컬 확률': 'CRIT_RATE',
  '크리티컬 피해': 'CRIT_DMG',
  '은열쇠 충전': 'KEYFLARE_REGEN',
  '영역 숙련': 'REALM_MASTERY',
  영역숙련: 'REALM_MASTERY',
  '피해 증폭': 'DMG_AMP',
  '광기 회복': 'ALIEMUS_REGEN',
  '죽음 저항': 'DEATH_RESISTANCE',
  '검은 인장 드롭율': 'SIGIL_YIELD',
  '검은 인장 드롭': 'SIGIL_YIELD',
}

function firstNumber(s) {
  const m = String(s ?? '').match(/\d+(?:\.\d+)?/)
  return m ? Number(m[0]) : null
}

async function main() {
  const [manifest, effects, wheelsKr, covenantsKr] = await Promise.all([
    loadInfoKr('character_manifest.json'),
    loadInfoKr('character_effects.json'),
    loadInfoKr('wheel_list.json'),
    loadInfoKr('covenant_list.json'),
  ])
  const [awakeners, wheels, covenants] = await Promise.all([
    loadDb('awakeners.json'),
    loadDb('wheels.json'),
    loadDb('covenants.json'),
  ])

  const out = {
    source: {
      repo: 'https://github.com/Morimenz-kr/Morimens.Info.kr',
      license: 'CC BY-NC-SA 4.0',
      generatedAt: new Date().toISOString(),
    },
    awakeners: {},
    wheels: {},
    covenants: {},
    unmatched: { awakeners: [], wheels: [], covenants: [], infoKrAwakeners: [], infoKrWheels: [] },
  }

  // --- Awakeners: in-game code first (from the dimensional-image icon), then slug.
  const byCode = new Map(awakeners.map((a) => [a.ingameId, a]))
  const bySlug = new Map(awakeners.map((a) => [a.route?.slug ?? slugify(a.name), a]))
  const used = new Set()
  for (const c of manifest) {
    const icon = effects[c.id]?.dimensionalImage?.sourceIcon ?? ''
    const code = icon.match(/_([A-Z]\d\d)\.png$/)?.[1]
    let hit = null
    let matchedBy = null
    if (code && byCode.has(code)) {
      hit = byCode.get(code)
      matchedBy = 'ingameCode'
    } else {
      // Variants (Ramona: Timeworn, Ogier: Oathbound, ...) have no dimensional image.
      const candidates = [c.name_en, c.id, c.id.replace(/^GOgier$/, 'ogier-oathbound')]
      for (const cand of candidates.filter(Boolean)) {
        const s = slugify(cand)
        if (bySlug.has(s)) {
          hit = bySlug.get(s)
          matchedBy = 'slug'
          break
        }
      }
    }
    if (!hit || used.has(hit.id)) {
      out.unmatched.infoKrAwakeners.push(c.id)
      continue
    }
    used.add(hit.id)
    out.awakeners[hit.id] = {
      ko: c.name,
      aliases: [...new Set(c.name_aliases ?? [])],
      infoKrId: c.id,
      clientId: c.client_id ?? null,
      matchedBy,
    }
  }
  out.unmatched.awakeners = awakeners.filter((a) => !used.has(a.id)).map((a) => `${a.id} ${a.name}`)

  // --- Wheels. Info.kr uses internal ids (wheel_merciful_upbringing) where
  // SKeyDB uses the English title (Merciful Nurturing), so slugs rarely agree.
  // Passes, in order: reviewed override / slug, exclusive owner, effect numbers.
  const wheelBySlug = new Map(wheels.map((w) => [w.route?.slug ?? slugify(w.name), w]))
  const awakenerByInfoKr = new Map(Object.entries(out.awakeners).map(([id, v]) => [v.infoKrId, id]))
  const usedW = new Set()
  const pending = []
  const link = (w, hit, matchedBy) => {
    usedW.add(hit.id)
    out.wheels[hit.id] = {
      ko: w.korean_name,
      aliases: [...new Set(w.name_aliases ?? [])],
      infoKrId: w.english_name,
      clientItemId: w.clientItemId ?? null,
      matchedBy,
    }
  }
  for (const w of wheelsKr) {
    const override = WHEEL_SLUG_OVERRIDES[w.english_name]
    const hit = wheelBySlug.get(override ?? slugify(w.english_name))
    if (hit && !usedW.has(hit.id)) link(w, hit, override ? 'override' : 'slug')
    else pending.push(w)
  }

  const rarityGroup = (r) => (r === 'MYTHIC' ? 'SSR' : r)
  const statOf = (w) => MAINSTAT_KO[String(w.main_stat ?? '').replace(/\s*[\d.]+%?$/, '').replace(/\s+/g, ' ').trim()]
  const fits = (w, e) =>
    !usedW.has(e.id) && rarityGroup(e.rarity) === w.grade && e.mainstatKey === statOf(w)

  // Exclusive wheels: same owner, rarity and main stat is unambiguous.
  for (const w of pending.splice(0)) {
    const owners = (w.owner_character_ids ?? []).map((o) => awakenerByInfoKr.get(o)).filter(Boolean)
    const cands = owners.length ? wheels.filter((e) => fits(w, e) && owners.includes(e.ownerAwakenerId)) : []
    if (cands.length === 1) link(w, cands[0], 'owner')
    else pending.push(w)
  }

  // Everything else: compare the numbers in the effect text.
  const numsKo = (w) => (String(w.description ?? '').match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
  const numsEn = (e) => {
    const out = []
    for (const a of Object.values(e.descriptionArgs ?? {})) {
      for (const v of a.values ?? [a.value]) if (v != null && !isNaN(Number(v))) out.push(Number(v))
    }
    const tmpl = String(e.descriptionTemplate ?? '').replace(/\[[^\]]*\]/g, '')
    for (const m of tmpl.match(/\d+(?:\.\d+)?/g) ?? []) out.push(Number(m))
    return out
  }
  const similarity = (a, b) => {
    const count = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map())
    const ca = count(a)
    const cb = count(b)
    let inter = 0
    for (const [k, n] of ca) inter += Math.min(n, cb.get(k) ?? 0)
    const union = a.length + b.length - inter
    return union ? inter / union : 0
  }
  for (const w of pending.splice(0)) {
    const ko = numsKo(w)
    const ranked = wheels
      .filter((e) => fits(w, e))
      .map((e) => ({ e, s: similarity(ko, numsEn(e)) }))
      .sort((x, y) => y.s - x.s)
    const [best, second] = ranked
    if (best && best.s >= 0.6 && best.s - (second?.s ?? 0) >= 0.15) link(w, best.e, `effectNumbers:${best.s.toFixed(2)}`)
    else
      out.unmatched.infoKrWheels.push(
        `${w.english_name} ${w.korean_name} [${w.grade} ${statOf(w) ?? w.main_stat}]` +
          (best ? ` best=${best.e.name} ${best.s.toFixed(2)}` + (second ? ` / ${second.e.name} ${second.s.toFixed(2)}` : '') : '')
      )
  }
  out.unmatched.wheels = wheels.filter((w) => !usedW.has(w.id)).map((w) => `${w.id} ${w.name} [${w.rarity} ${w.mainstatKey}]`)

  // --- Covenants: fixed table, verified by the 3-piece bonus value.
  const covBySlug = new Map(covenants.map((c) => [c.route?.slug ?? slugify(c.name), c]))
  for (const c of covenantsKr) {
    const hit = covBySlug.get(COVENANT_MAP[c.english_name])
    if (!hit) {
      out.unmatched.covenants.push(`${c.english_name} ${c.korean_name}`)
      continue
    }
    const enVal = Number(hit.setEffects?.find((e) => e.set === 3)?.descriptionArgs?.Arg1?.value)
    const koVal = firstNumber(c.set_effect_3)
    if (enVal !== koVal) {
      out.unmatched.covenants.push(`${c.english_name}: 3-piece ${koVal} != ${hit.name} ${enVal}`)
      continue
    }
    out.covenants[hit.id] = { ko: c.korean_name, infoKrId: c.english_name }
  }

  const n = (o) => Object.keys(o).length
  console.log(
    `awakeners ${n(out.awakeners)}/${awakeners.length}, wheels ${n(out.wheels)}/${wheels.length}, covenants ${n(out.covenants)}/${covenants.length}`
  )
  for (const [k, v] of Object.entries(out.unmatched)) if (v.length) console.log(`unmatched ${k} (${v.length}):\n  ${v.join('\n  ')}`)

  const anyUnmatched = Object.values(out.unmatched).some((v) => v.length)
  if (checkOnly) process.exit(anyUnmatched ? 1 : 0)
  await writeFile(path.join(ROOT, 'db', 'kr-names.json'), JSON.stringify(out, null, 2) + '\n')
  console.log('wrote db/kr-names.json')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
