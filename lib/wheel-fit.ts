/** Wheel purpose tags and role fit.

Derives what each Wheel of Destiny is FOR (offense, shields, keyflare, …) from
its SKeyDB search tags, mainstat, and effect text, then scores how well a wheel
serves a unit's team role. This is what stops a keyflare bot walking off with
Blade of the Titan while the carry runs a sigil-economy wheel.

Derivation is automatic so new wheels work without maintenance, and
annotations/wheels.json can override any wheel whose derived purposes are
wrong — the same annotate-and-match model used for awakeners. Pure functions,
no fs, so both the server assigner and (later) client autofill can use it. **/

import type { EnrichedWheel, TeamRole } from './types'

export type WheelPurpose =
  | 'offense' // raises the wielder's damage output (base dmg, final dmg, dmg amp)
  | 'crit' // crit rate / crit dmg
  | 'str' // STR generation
  | 'shield'
  | 'heal'
  | 'death_resist'
  | 'keyflare'
  | 'aliemus'
  | 'card_economy' // draw, arithmetica, hand limit, discard payoffs
  | 'tentacle'
  | 'poison'
  | 'counter'
  | 'embryo'
  | 'economy' // sigils / shop — out-of-combat value

export interface WheelPurposeOverrides {
  [wheelId: string]: WheelPurpose[]
}

// searchTags → purposes (SKeyDB's tags are hand-set and reliable when present).
const TAG_PURPOSE: Record<string, WheelPurpose> = {
  'Crit DMG': 'crit',
  'Crit Rate': 'crit',
  'STR Up': 'str',
  Shield: 'shield',
  Heal: 'heal',
  'Death Resistance': 'death_resist',
  Keyflare: 'keyflare',
  Aliemus: 'aliemus',
  Draw: 'card_economy',
  Arithmetica: 'card_economy',
  'Hand Limit': 'card_economy',
  Discard: 'card_economy',
  'Tentacle DMG': 'tentacle',
  Poison: 'poison',
  Counter: 'counter',
  'Embryo Fusion': 'embryo',
  'Sigil Gain': 'economy',
  'Sigil Yield': 'economy',
}

// mainstat → weak purpose signal (only used when nothing stronger derives).
const MAINSTAT_PURPOSE: Record<string, WheelPurpose> = {
  CRIT_RATE: 'crit',
  CRIT_DMG: 'crit',
  DMG_AMP: 'offense',
  KEYFLARE_REGEN: 'keyflare',
  ALIEMUS_REGEN: 'aliemus',
  DEATH_RESISTANCE: 'death_resist',
  SIGIL_YIELD: 'economy',
}

// English effect-text patterns, checked against descriptionTemplate. Used only
// for a wheel with no Korean text (see TEXT_PURPOSE_KO below).
const TEXT_PURPOSE: [RegExp, WheelPurpose][] = [
  // "Inflict Fixed Corrosion" is the 2.6.x wording for what used to read "deal fixed Corrosion DMG".
  [/Base DMG|Final DMG|Active DMG|DMG Amplification|deal .*DMG|Exalt DMG|Pursuit|Fixed \{?Corrosion/i, 'offense'],
  [/Crit\.? (Rate|DMG)/i, 'crit'],
  [/\bSTR\b|Temporary STR/i, 'str'],
  [/Shield/i, 'shield'],
  [/recover .*HP|HP Recovery|Healing|restore .*HP/i, 'heal'],
  [/Death Resistance/i, 'death_resist'],
  [/Keyflare/i, 'keyflare'],
  [/Aliemus/i, 'aliemus'],
  [/[Dd]raw \d|Arithmetica [Cc]ost|Hand Limit|Discard Pile|return it to your hand/i, 'card_economy'],
  [/Tentacle/i, 'tentacle'],
  [/Poison/i, 'poison'],
  [/Counter/i, 'counter'],
  [/Embryo/i, 'embryo'],
  [/Sigil|shop|stock/i, 'economy'],
]

// Korean effect-text patterns, checked against descriptionKo (Morimens.Info.kr).
// Korean is the primary source: Info.kr refreshes it daily, while the English
// text is a frozen SKeyDB snapshot. On the 153 wheels both exist for, these
// agree with the English patterns on 136; most of the rest are English misses
// (e.g. "치명타" wording, HP heals phrased "HP의 N%를 회복").
const TEXT_PURPOSE_KO: [RegExp, WheelPurpose][] = [
  [/기본 피해|최종 피해|피해 증폭|피해를 .{0,6}입|능동 피해|광기 폭발.{0,10}피해|추격|고정 (부식|침식)|(부식|침식) 피해/, 'offense'],
  [/크리티컬|치명타/, 'crit'],
  [/힘/, 'str'],
  [/방어막|실드|보호막/, 'shield'],
  [/HP.{0,15}회복|회복량|치유/, 'heal'],
  [/죽음 저항/, 'death_resist'],
  [/은열쇠 (에너지|충전)/, 'keyflare'],
  // "광기 폭발" is Exalt, a skill name, not Aliemus gain.
  [/광기(?! 폭발)/, 'aliemus'],
  // "드로우 덱/더미" is the draw pile; shuffling a card in is not card economy.
  [/드로우(?! (덱|더미))|\d+장을? 뽑|카드를 뽑|산출력 소모|손패 (한도|상한)|버림 패|손패로/, 'card_economy'],
  [/촉수/, 'tentacle'],
  [/중독/, 'poison'],
  [/반격/, 'counter'],
  [/배아/, 'embryo'],
  [/검은 인장|블랙 프린트|상점|재고|구매|할인/, 'economy'],
]

/** All purposes a wheel serves. Overrides > searchTags/text > mainstat. */
export function deriveWheelPurposes(
  wheel: Pick<EnrichedWheel, 'id' | 'mainstatKey' | 'descriptionTemplate'> & {
    searchTags?: string[]
    descriptionKo?: string
  },
  overrides?: WheelPurposeOverrides
): Set<WheelPurpose> {
  const override = overrides?.[wheel.id]
  if (override && override.length) return new Set(override)

  const purposes = new Set<WheelPurpose>()
  for (const t of wheel.searchTags ?? []) {
    const p = TAG_PURPOSE[t]
    if (p) purposes.add(p)
  }
  const ko = wheel.descriptionKo?.trim()
  const [rules, desc] = ko ? [TEXT_PURPOSE_KO, ko] : [TEXT_PURPOSE, wheel.descriptionTemplate ?? '']
  for (const [re, p] of rules) {
    if (re.test(desc)) purposes.add(p)
  }
  if (purposes.size === 0) {
    const p = wheel.mainstatKey ? MAINSTAT_PURPOSE[wheel.mainstatKey] : undefined
    if (p) purposes.add(p)
  }
  return purposes
}

// What each role WANTS from a wheel.
const ROLE_WANTS: Partial<Record<TeamRole, WheelPurpose[]>> = {
  main_dps: ['offense', 'crit', 'str', 'tentacle', 'poison', 'counter', 'embryo'],
  sub_dps: ['offense', 'crit', 'str', 'tentacle', 'poison', 'counter', 'embryo'],
  shielder: ['shield', 'death_resist', 'heal'],
  healer: ['heal', 'shield', 'death_resist'],
  death_resist: ['death_resist', 'shield', 'heal'],
  keyflare_support: ['keyflare', 'card_economy', 'aliemus'],
  aliemus_battery: ['aliemus', 'keyflare'],
  str_support: ['str', 'aliemus'],
  embryo_gen: ['embryo', 'aliemus', 'keyflare'],
  poison_stacker: ['poison', 'offense', 'aliemus'],
  corrosion_applier: ['aliemus', 'offense', 'crit'],
  card_cycler: ['card_economy', 'keyflare', 'aliemus'],
  tentacle_enabler: ['tentacle', 'str', 'aliemus'],
  leap_support: ['aliemus', 'card_economy'],
  vuln_applier: ['aliemus', 'keyflare'],
  weak_applier: ['aliemus', 'keyflare'],
  sacrifice_engine: ['heal', 'shield', 'aliemus'],
  relic_gen: ['aliemus', 'keyflare', 'card_economy'],
}

const DPS_ROLES = new Set<TeamRole>(['main_dps', 'sub_dps'])
// 'str' counts as damage-side here: a Base-DMG/STR stat stick feeds the
// wielder's own output, so on a non-DPS it is as wasted as a crit wheel —
// this is how Blade of the Titan kept landing on keyflare bots. Roles that
// genuinely want STR (str_support, tentacle_enabler) still reach it through
// their wanted-purposes list, so this only tightens the anti-fit gate.
const DAMAGE_PURPOSES = new Set<WheelPurpose>(['offense', 'crit', 'str'])
const SUPPORT_ONLY_PURPOSES = new Set<WheelPurpose>([
  'heal',
  'shield',
  'death_resist',
  'economy',
])

/**
 * 2 = the wheel serves this role; 1 = neutral (unknown wheel or unmapped
 * role); 0 = anti-fit — the wheel's every derived purpose points the other
 * way (a pure damage wheel on a keyflare bot, a pure sigil-economy wheel on
 * the carry). Anti-fit wheels are skipped whenever any alternative exists.
 */
const SUPPORT_MAINSTATS = new Set([
  'KEYFLARE_REGEN',
  'ALIEMUS_REGEN',
  'SIGIL_YIELD',
  'DEATH_RESISTANCE',
])

export function wheelFitScore(
  wheel: Pick<EnrichedWheel, 'id' | 'mainstatKey' | 'descriptionTemplate'> & {
    searchTags?: string[]
    descriptionKo?: string
  },
  role: TeamRole | string | undefined,
  overrides?: WheelPurposeOverrides
): number {
  const wants = role ? ROLE_WANTS[role as TeamRole] : undefined
  if (!wants) return 1
  const purposes = deriveWheelPurposes(wheel, overrides)
  if (purposes.size === 0) return 1

  const isDps = DPS_ROLES.has(role as TeamRole)
  // The mainstat is the wheel's identity; effect riders are seasoning. A
  // keyflare-regen wheel with an STR-after-posse rider (Heart of Silver) is
  // still a support wheel — the rider must not promote it to a strong fit on
  // a carry, or every keyflare stick with a damage garnish outranks real
  // damage wheels.
  const supportIdentity = !!wheel.mainstatKey && SUPPORT_MAINSTATS.has(wheel.mainstatKey)
  const maxFit = isDps && supportIdentity ? 1 : 2

  if ([...purposes].some((p) => wants.includes(p))) return maxFit

  if (isDps) {
    // A wheel offering ONLY support-side value does nothing for a carry.
    return [...purposes].every((p) => SUPPORT_ONLY_PURPOSES.has(p)) || supportIdentity ? 0 : 1
  }
  // A wheel offering ONLY the wielder's own damage does nothing for a support.
  return [...purposes].every((p) => DAMAGE_PURPOSES.has(p)) ? 0 : 1
}
