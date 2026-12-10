#!/usr/bin/env node
/**
 * Convert Morimens.Info.kr's public data into the team builder's DB format.
 *
 *   db/awakeners.json   db/wheels.json   db/covenants.json   db/build-report.json
 *
 * Contains Morimens community data and content written by Morimens.Info.kr
 * contributors: https://github.com/Morimenz-kr/Morimens.Info.kr
 * That data is CC BY-NC-SA 4.0, so the files this script writes are shared
 * under the same license (see DATA-LICENSE.md). Non-commercial use only; not
 * endorsed by Morimens.Info.kr. This script reads the data; it contains no
 * Info.kr code.
 *
 * Info.kr is the source of truth for which
 * characters, wheels and covenants exist and for their core facts: realm,
 * class, rarity, level stats, wheel owner and main stat, Korean names and
 * effect text. A character Info.kr adds shows up here with no code change.
 *
 * db/legacy/*.json is the last SKeyDB-derived snapshot, frozen. It still
 * supplies what Info.kr does not publish in the engine's shape (English names,
 * search tags, structured skill templates, SKeyDB build variants, in-game
 * lineup tokens) for the records it knows. IDs are kept from it, so saved
 * rosters and the hand-written annotations stay attached; new records get an
 * `ikr-` ID.
 *
 * db/build-report.json lists new records and every place where Info.kr and
 * the legacy snapshot disagree, for review.
 *
 * Usage:
 *   node scripts/build-db.mjs                 # read Info.kr from GitHub
 *   node scripts/build-db.mjs --from <clone>  # read a local Info.kr clone
 *   node scripts/build-db.mjs --check         # exit 1 if the output would change
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DB = path.join(ROOT, 'db')
const INFOKR_RAW = 'https://raw.githubusercontent.com/Morimenz-kr/Morimens.Info.kr/main'

// Korean main-stat labels → the engine's stat keys.
export const MAINSTAT_KO = {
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
export const mainstatOf = (text) =>
  MAINSTAT_KO[String(text ?? '').replace(/\s*[\d.]+%?$/, '').replace(/\s+/g, ' ').trim()] ?? null

// Info.kr character skill order → engine slots.
const COMMAND_SLOTS = ['Strike', 'Defense', 'Skill1', 'Skill2']
const SPECIAL_SLOTS = { '영지 각성': 'Rouse', '광기 폭발': 'Exalt' }
const ENLIGHTEN_SLOTS = ['E1', 'E2', 'E3', 'OverExalt', 'AbsoluteAxiom']
const TALENT_FAMILY = { '광기의 징조': 'madness_omen', '영혼 단련': 'soulforge_aptitude', '영혼 적성': 'soulforge_aptitude' }
// Info.kr party-builder tags → engine team roles, for characters nobody has
// annotated yet. Class gives the first role.
const TAG_ROLES = {
  '허약/약화': 'weak_applier',
  취약: 'vuln_applier',
  광기부여: 'aliemus_battery',
  드로우: 'card_cycler',
  힐: 'healer',
  '영구 힘 추가': 'str_support',
  '배아 추가': 'embryo_gen',
  '죽음 저항 추가': 'death_resist',
  중독: 'poison_stacker',
  부식: 'corrosion_applier',
  희생: 'sacrifice_engine',
}
const CLASS_ROLE = { ASSAULT: 'main_dps', WARDEN: 'shielder' }
// Level stats follow stat(level) = ceil((20 + level) * growth); see lib/stats.ts.
const PRIMARY_SCALING_BASE = 20
const SUBSTAT_KEYS = {
  crit: 'CritRate',
  crit_damage: 'CritDamage',
  keeper_energy_eff_2: 'KeyflareRegen',
  occupation_master: 'RealmMastery',
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

async function infoKr(file) {
  const fromIdx = process.argv.indexOf('--from')
  if (fromIdx >= 0) {
    return JSON.parse(fs.readFileSync(path.join(process.argv[fromIdx + 1], file), 'utf8'))
  }
  const res = await fetch(`${INFOKR_RAW}/${file}`, { signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`Info.kr ${file}: HTTP ${res.status}`)
  return res.json()
}

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    if (fallback !== undefined) return fallback
    throw err
  }
}

export async function loadInputs() {
  // Only the main wheel list: Info.kr's extra "legacy" wheels exist to decode
  // old clear records and are not equipment a player can pick.
  const [manifest, effects, growth, wheelList, covenantList, settings, rules] = await Promise.all([
    infoKr('data/character_manifest.json'),
    infoKr('data/character_effects.json'),
    infoKr('data/character_growth.json'),
    infoKr('data/wheel_list.json'),
    infoKr('data/covenant_list.json'),
    infoKr('data/character_settings.json'),
    infoKr('data/party_builder_rules.json'),
  ])
  return {
    infoKr: { manifest, effects, growth: growth.characters ?? growth, wheels: wheelList, covenants: covenantList, settings, rules },
    legacy: {
      awakeners: readJson(path.join(DB, 'legacy', 'awakeners.json')),
      wheels: readJson(path.join(DB, 'legacy', 'wheels.json')),
      covenants: readJson(path.join(DB, 'legacy', 'covenants.json')),
    },
    idMap: readJson(path.join(DB, 'kr-names.json')),
    annotations: readJson(path.join(ROOT, 'annotations', 'awakeners.json'), {}),
  }
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

const clone = (x) => JSON.parse(JSON.stringify(x))
const byInfoKrId = (group) => Object.fromEntries(Object.entries(group).map(([id, v]) => [v.infoKrId, id]))

/** Growth per level that reproduces every level's stat, or null if none does. */
export function fitGrowth(levels, key) {
  const last = levels[levels.length - 1]
  const guess = Math.round((last[key] / (PRIMARY_SCALING_BASE + last.level)) * 100) / 100
  const fits = (g) => levels.every((l) => Math.ceil((PRIMARY_SCALING_BASE + l.level) * g - 1e-9) === l[key])
  for (const g of [guess, guess - 0.01, guess + 0.01]) if (fits(g)) return Math.round(g * 100) / 100
  return null
}

function statsFromGrowth(g) {
  if (!g?.levels?.length) return null
  const scaling = { CON: fitGrowth(g.levels, 'physique'), ATK: fitGrowth(g.levels, 'attack'), DEF: fitGrowth(g.levels, 'defense') }
  if (Object.values(scaling).some((v) => v === null)) return null
  const first = g.levels[0]
  const substats = {}
  for (const [src, key] of Object.entries(SUBSTAT_KEYS)) {
    if (typeof g.configuredNonLevelAttributes?.[src] === 'number') substats[key] = g.configuredNonLevelAttributes[src]
  }
  return { baseStatsLv1: { CON: first.physique, ATK: first.attack, DEF: first.defense }, statScaling: scaling, substats }
}

function koreanTexts(e) {
  if (!e) return null
  return {
    skills: (e.skills ?? []).map((s) => ({ type: s.type, name: s.name, cost: s.cost ?? null, effect: s.effect, levels: s.levels ?? [], breakthroughs: s.breakthroughs ?? [] })),
    enlighten: (e.enlighten ?? []).map((x) => ({ name: x.name, effect: x.effect, cost: x.cost ?? null })),
    traits: (e.traits ?? []).map((t) => ({ name: t.name, effect: t.effect, levelRange: t.level_range ?? null })),
  }
}

function skillsFromInfoKr(id, name, e) {
  let command = 0
  return (e?.skills ?? []).map((s, i) => {
    const slot = SPECIAL_SLOTS[s.type] ?? COMMAND_SLOTS[Math.min(command++, COMMAND_SLOTS.length - 1)]
    return {
      id: `skill.${id}.${i + 1}`,
      name: s.name,
      slot,
      cost: typeof s.cost?.value === 'number' ? s.cost.value : null,
      ownerAwakenerId: id,
      ownerAwakenerName: name,
      descriptionTemplate: s.effect ?? '',
      descriptionArgs: {},
      route: { slug: `${i + 1}`, canonicalPath: '' },
    }
  })
}

function enlightensFromInfoKr(id, name, e) {
  return (e?.enlighten ?? []).slice(0, ENLIGHTEN_SLOTS.length).map((x, i) => ({
    id: `enlighten.${id}.${i + 1}`,
    name: x.name,
    slot: ENLIGHTEN_SLOTS[i],
    ownerAwakenerId: id,
    ownerAwakenerName: name,
    descriptionTemplate: x.effect ?? '',
    descriptionArgs: {},
    route: { slug: `${i + 1}`, canonicalPath: '' },
  }))
}

function talentsFromInfoKr(id, name, e, g) {
  return (e?.traits ?? []).map((t, i) => {
    const upgrade = g?.talentUpgrades?.find((u) => u.name === t.name)
    return {
      id: `talent.${id}.${i + 1}`,
      name: t.name,
      family: TALENT_FAMILY[t.name] ?? 'passive',
      maxLevel: upgrade?.maxLevel ?? 1,
      ownerAwakenerId: id,
      ownerAwakenerName: name,
      descriptionTemplate: t.effect ?? '',
      descriptionArgs: {},
    }
  })
}

/**
 * Info.kr's guide-based recommended setting, in the engine's build shape.
 * @param {string} awakenerId
 * @param {any[]} settingsList
 * @param {(id: string) => string | null} wheelId
 * @param {(id: string) => string | null} covenantId
 * @param {(wheelId: string) => boolean} [isHighRarity]
 */
export function buildFromSettings(awakenerId, settingsList, wheelId, covenantId, isHighRarity = () => false) {
  if (!settingsList?.length) return null
  // The tier follows the wheel's own rarity, not the guide's slot: guides
  // often put an SSR in the "SR" slot (e.g. Miriam's 끝나지 않는 계산).
  const tierOf = (id, main) => (isHighRarity(id) ? (main ? 'BIS_SSR' : 'ALT_SSR') : main ? 'BIS_SR' : 'GOOD')
  const builds = settingsList.map((s, i) => {
    const wheels = []
    for (const key of ['myeongryun_ssr', 'myeongryun_sr', 'myeongryun']) {
      const slot = s[key]
      if (!slot?.main_id) continue
      const ids = [slot.main_id, ...(slot.substitutes ?? [])].map(wheelId).filter(Boolean)
      ids.forEach((id, j) => {
        const tier = tierOf(id, j === 0)
        const last = wheels[wheels.length - 1]
        if (j > 0 && last?.tier === tier && last.substitute) last.wheelIds.push(id)
        else wheels.push({ wheelIds: [id], tier, ...(j > 0 ? { substitute: true } : {}) })
      })
    }
    const covenants = [s.covenant?.main_id, ...(s.covenant?.substitutes ?? [])].map(covenantId).filter(Boolean)
    return {
      id: `${awakenerId}-infokr-${i + 1}`,
      label: s.settingName || '범용',
      recommendedCovenantIds: covenants,
      recommendedWheels: wheels,
      substatPriorityGroups: [],
      recommendedWheelMainstats: [],
      covenantMainStatsKo: s.covenant?.main_stats ?? [],
      source: 'infokr',
    }
  })
  return { awakenerId, primaryBuildId: builds[0].id, builds }
}

/**
 * A first-guess annotation from Info.kr's tags and the character's class, so
 * a new character takes part in team generation before anyone reviews it.
 * Marked `estimated`; a real entry in annotations/awakeners.json replaces it.
 */
export function estimateAnnotation(id, type, tags) {
  const roles = [CLASS_ROLE[type], ...tags.map((t) => TAG_ROLES[t])].filter(Boolean)
  const teamRoles = [...new Set(roles)]
  return {
    id,
    teamRoles: teamRoles.length ? teamRoles : ['sub_dps'],
    synergyTags: [],
    requires: [],
    synergizesWith: [],
    conflictsWith: [],
    viabilityFloor: 'E0',
    enlightenBreakpoints: [],
    keySkillSlots: [],
    keyTalents: ['madness_omen'],
    recommendedPosses: [],
    isDivineRealm: false,
    tier: 'B',
    notes: 'Info.kr 태그와 클래스로 자동 추정한 역할이에요. 아직 검토 전이에요.',
    estimated: true,
  }
}

export function buildDb({ infoKr: src, legacy, idMap, annotations }) {
  // Info.kr tag → character IDs, inverted to character → tags.
  const tagsOf = {}
  for (const [tag, ids] of Object.entries(src.rules?.character_tags ?? {})) {
    for (const cid of ids) (tagsOf[cid] ??= []).push(tag)
  }
  const report = { newAwakeners: [], newWheels: [], newCovenants: [], diffs: [], infoKrGaps: [], pendingAnnotation: [] }
  const diff = (kind, id, field, legacyValue, infoKrValue) => {
    if (JSON.stringify(legacyValue) !== JSON.stringify(infoKrValue)) report.diffs.push({ kind, id, field, legacy: legacyValue, infoKr: infoKrValue })
  }

  // --- ID maps (Info.kr id → our id) -------------------------------------
  const awkLegacy = byInfoKrId(idMap.awakeners)
  const wheelLegacy = byInfoKrId(idMap.wheels)
  const covLegacy = byInfoKrId(idMap.covenants)
  const awkId = (infoId) => awkLegacy[infoId] ?? `ikr-${infoId}`
  const wheelIds = new Set(src.wheels.map((w) => w.english_name))
  const covIds = new Set(src.covenants.map((c) => c.english_name))
  const wheelId = (infoId) => (wheelIds.has(infoId) ? wheelLegacy[infoId] ?? `ikr-${infoId}` : null)
  const covenantId = (infoId) => (covIds.has(infoId) ? covLegacy[infoId] ?? `ikr-${infoId}` : null)
  const wheelGrade = Object.fromEntries(src.wheels.map((w) => [wheelId(w.english_name), String(w.grade ?? '').toUpperCase()]))
  const highRarityWheel = (id) => wheelGrade[id] === 'SSR'

  // --- Awakeners ----------------------------------------------------------
  const awakeners = {}
  for (const c of src.manifest) {
    const id = awkId(c.id)
    const old = awkLegacy[c.id] ? legacy.awakeners[awkLegacy[c.id]] : null
    const e = src.effects[c.id]
    const g = src.growth[c.id]
    const rec = old
      ? clone(old)
      : {
          id,
          name: c.name,
          realm: '',
          type: '',
          faction: '',
          rarity: '',
          searchTags: [],
          route: { slug: c.id, canonicalPath: '' },
          assets: {},
          isDivineRealm: false,
          isLemurian: false,
          enlightens: enlightensFromInfoKr(id, c.name, e),
          skills: skillsFromInfoKr(id, c.name, e),
          talents: talentsFromInfoKr(id, c.name, e, g),
          build: null,
        }
    if (!old) report.newAwakeners.push({ id, name: c.name })

    const realm = String(c.relems ?? '').toUpperCase()
    const type = String(c.class ?? '').toUpperCase()
    const rarity = g?.sourceQuality === 'UR' ? 'Genesis' : String(c.grade ?? '').toUpperCase()
    if (old) {
      diff('awakener', id, 'realm', old.realm, realm)
      diff('awakener', id, 'type', old.type, type)
      diff('awakener', id, 'rarity', old.rarity, rarity)
    }
    rec.realm = realm
    rec.type = type
    rec.rarity = rarity
    rec.nameKo = c.name
    rec.infoKrId = c.id
    rec.clientId = c.client_id ?? null
    rec.infoKrImage = c.image_thumb ?? null
    const code = e?.dimensionalImage?.sourceIcon?.match(/_([A-Z]\d\d)\.png/)?.[1]
    if (code) rec.ingameId = code

    const stats = statsFromGrowth(g)
    if (stats) {
      if (old) {
        diff('awakener', id, 'baseStatsLv1', old.baseStatsLv1, stats.baseStatsLv1)
        diff('awakener', id, 'statScaling', old.statScaling, stats.statScaling)
      }
      rec.primaryScalingBase = PRIMARY_SCALING_BASE
      rec.baseStatsLv1 = stats.baseStatsLv1
      rec.statScaling = stats.statScaling
      rec.substatsLv1 = { ...(old?.substatsLv1 ?? {}), ...stats.substats }
    }
    rec.ko = koreanTexts(e)
    rec.infoKrBuild = buildFromSettings(id, src.settings[c.id], wheelId, covenantId, highRarityWheel)
    // New characters use Info.kr's setting as their build. Known ones keep the
    // SKeyDB build (substat priorities, viability); the engine reads
    // infoKrBuild directly to rank wheels (lib/assign.ts pickInfoKrVariant).
    if (!old && rec.infoKrBuild) rec.build = rec.infoKrBuild

    // The annotation embedded in the legacy record is the maintained copy
    // (upstream edits it in place); annotations/awakeners.json covers new ones.
    rec.annotation = old?.annotation ?? annotations[id] ?? null
    rec.annotationPending = !rec.annotation
    if (!rec.annotation) {
      report.pendingAnnotation.push({ id, name: c.name })
      rec.annotation = estimateAnnotation(id, type, tagsOf[c.id] ?? [])
    }
    awakeners[id] = rec
  }

  // --- Wheels -------------------------------------------------------------
  const wheels = {}
  for (const w of src.wheels) {
    const id = wheelId(w.english_name)
    if (wheels[id]) continue
    const old = wheelLegacy[w.english_name] ? legacy.wheels[wheelLegacy[w.english_name]] : null
    const ownerInfo = (w.owner_character_ids ?? [])[0]
    // Info.kr leaves the owner blank on some signature wheels; keep the legacy
    // owner there rather than turning them into free-for-all wheels.
    const owner = ownerInfo ? awakeners[awkId(ownerInfo)] : old?.ownerAwakenerId ? awakeners[old.ownerAwakenerId] ?? null : null
    const grade = String(w.grade ?? '').toUpperCase()
    // Flinlabs files ownerless SSR wheels as Mythic; follow that for new ones,
    // and keep the legacy rarity while the base grade agrees.
    const baseOf = (r) => (r === 'MYTHIC' ? 'SSR' : r)
    const rarity = old && baseOf(old.rarity) === grade ? old.rarity : grade === 'SSR' && !owner ? 'MYTHIC' : grade
    const mainstat = mainstatOf(w.main_stat)
    const rec = old
      ? clone(old)
      : {
          id,
          name: w.korean_name ?? w.english_name,
          rarity,
          realm: owner?.realm ?? 'NEUTRAL',
          mainstatKey: mainstat ?? '',
          searchTags: [],
          descriptionTemplate: w.description ?? '',
          descriptionArgs: {},
          isMythic: rarity === 'MYTHIC',
          isNWheel: grade === 'N',
          hasCombatEffect: Boolean(w.description),
          assets: {},
          route: { slug: w.english_name, canonicalPath: '' },
        }
    if (!old) report.newWheels.push({ id, name: rec.name })
    if (old) {
      diff('wheel', id, 'rarity', old.rarity, rarity)
      if (mainstat) diff('wheel', id, 'mainstatKey', old.mainstatKey, mainstat)
      diff('wheel', id, 'ownerAwakenerId', old.ownerAwakenerId ?? null, owner?.id ?? null)
      if (!ownerInfo && old.ownerAwakenerId) report.infoKrGaps.push({ kind: 'wheel', id, field: 'owner', kept: old.ownerAwakenerId })
    }
    if (mainstat) rec.mainstatKey = mainstat
    if (owner) {
      if (rec.ownerAwakenerId !== owner.id) rec.ownerAwakenerName = owner.name
      rec.ownerAwakenerId = owner.id
    } else {
      delete rec.ownerAwakenerId
      delete rec.ownerAwakenerName
    }
    rec.nameKo = w.korean_name ?? rec.name
    rec.descriptionKo = w.description ?? ''
    rec.infoKrId = w.english_name
    rec.infoKrImage = w.image_thumb ?? w.image_path ?? null
    wheels[id] = rec
  }

  // --- Covenants ----------------------------------------------------------
  const covenants = {}
  for (const c of src.covenants) {
    const id = covenantId(c.english_name)
    const old = covLegacy[c.english_name] ? legacy.covenants[covLegacy[c.english_name]] : null
    const effectsKo = [
      { set: 3, text: c.set_effect_3 ?? '' },
      { set: 6, text: c.set_effect_6 ?? '' },
    ]
    const rec = old
      ? clone(old)
      : {
          id,
          name: c.korean_name,
          setEffects: effectsKo.map((x) => ({ set: x.set, descriptionTemplate: x.text })),
          acquisitionSource: c.source ?? undefined,
          route: { slug: c.english_name, canonicalPath: '' },
        }
    if (!old) report.newCovenants.push({ id, name: c.korean_name })
    rec.nameKo = c.korean_name
    rec.setEffectsKo = effectsKo
    rec.tagsKo = c.tags ?? []
    rec.infoKrId = c.english_name
    rec.infoKrImage = c.image_path ?? null
    covenants[id] = rec
  }

  // Keep the legacy record order (generation breaks ties by iteration order),
  // then anything new in Info.kr's order.
  const ordered = (records, legacyRecords) =>
    Object.fromEntries([
      ...Object.keys(legacyRecords).filter((id) => records[id]).map((id) => [id, records[id]]),
      ...Object.entries(records).filter(([id]) => !legacyRecords[id]),
    ])
  const out = {
    awakeners: ordered(awakeners, legacy.awakeners),
    wheels: ordered(wheels, legacy.wheels),
    covenants: ordered(covenants, legacy.covenants),
  }
  report.counts = { awakeners: Object.keys(awakeners).length, wheels: Object.keys(wheels).length, covenants: Object.keys(covenants).length }
  return { ...out, report }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const check = process.argv.includes('--check')
  const out = buildDb(await loadInputs())
  const files = {
    'awakeners.json': out.awakeners,
    'wheels.json': out.wheels,
    'covenants.json': out.covenants,
    'build-report.json': { source: 'Morimens.Info.kr (CC BY-NC-SA 4.0) + db/legacy (SKeyDB snapshot)', ...out.report },
  }
  let changed = []
  for (const [name, data] of Object.entries(files)) {
    const file = path.join(DB, name)
    const text = JSON.stringify(data, null, 2) + '\n'
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
    if (before !== text) changed.push(name)
    if (!check) fs.writeFileSync(file, text)
  }
  const r = out.report
  console.log(
    `awakeners ${r.counts.awakeners} (new ${r.newAwakeners.length}), wheels ${r.counts.wheels} (new ${r.newWheels.length}), ` +
      `covenants ${r.counts.covenants} (new ${r.newCovenants.length}); ${r.diffs.length} differences from legacy; ` +
      `${r.pendingAnnotation.length} without annotation`,
  )
  if (check) {
    if (changed.length) {
      console.error(`Out of date: ${changed.join(', ')}. Run node scripts/build-db.mjs`)
      process.exit(1)
    }
    console.log('Up to date.')
  } else if (changed.length) console.log(`Wrote ${changed.join(', ')}`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
