// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

import type { TeamAnalysis } from './team-analysis'

export type Realm = 'CHAOS' | 'CARO' | 'AEQUOR' | 'ULTRA'
export type AwakenerType = 'ASSAULT' | 'WARDEN' | 'CHORUS'

// Raw awakener rarities: SSR | SR | Genesis (alt/anniversary units).
// Raw wheel rarities: R | SR | SSR | N. 'MYTHIC' is a DERIVED wheel value the
// sync assigns to ownerless SSR wheels (campaign/battlepass/Sediment, black
// border) — confirmed against the Wheel Guide. SKeyDB stores these as SSR with
// no ownerAwakenerId.
export type Rarity = 'R' | 'SR' | 'SSR' | 'MYTHIC' | 'N' | 'Genesis'

export type EnlightenSlot = 'E0' | 'E1' | 'E2' | 'E3' | 'OE' | 'AA'
export type SkillSlot = 'Strike' | 'Defense' | 'Skill1' | 'Skill2' | 'Rouse' | 'Exalt' | 'OverExalt'
export type ArcRuleset = 'FADED_LEGACY' | 'ASTRAL_REIGN'
export type ViabilityTier = 1 | 2 | 3 | 4

// Wheel build tiers as they actually appear in SKeyDB awakener-builds.
// There is no MYTHIC build tier — a Mythic-rarity wheel recommended as BIS is
// tagged BIS_SSR; its Mythic-ness is conveyed by the wheel's `rarity` field.
export type WheelTier = 'BIS_SSR' | 'ALT_SSR' | 'BIS_SR' | 'GOOD'

export type TeamRole =
  | 'main_dps'
  | 'sub_dps'
  | 'embryo_gen'
  | 'aliemus_battery'
  | 'vuln_applier'
  | 'weak_applier'
  | 'shielder'
  | 'healer'
  | 'death_resist'
  | 'str_support'
  | 'keyflare_support'
  | 'card_cycler'
  | 'tentacle_enabler'
  | 'leap_support'
  | 'annihilation_support'
  | 'ultra_space_manager'
  | 'sacrifice_engine'
  | 'birth_ritual_stacker'
  | 'corrosion_applier'
  | 'strike_enabler'
  | 'relic_gen'
  | 'poison_stacker'

export type SynergyTag =
  | 'leap_user'
  | 'quasar_user'
  | 'embryo_consumer'
  | 'infinite_devour'
  | 'strike_synergy'
  | 'lemurian_preferred'
  | 'counter_scaling'
  | 'low_hp_scaling'
  | 'kill_scaling'
  | 'tentacle_scaling'
  | 'aliemus_hungry'
  | 'keyflare_hungry'
  | 'divine_realm'
  | 'high_aliemus_cost'
  | 'sacrifice_synergy'
  | 'bleed_stacker'
  | 'poison_stacker'
  | 'creativity_engine'
  | 'sin_stacker'

// ---------------------------------------------------------------------------
// Scaling-argument shape used inside descriptionArgs (SKeyDB v3)
// ---------------------------------------------------------------------------

export type DescriptionArg =
  | { kind: 'fixed'; value: string; suffix?: string }
  | { kind: 'linear'; base: string; gainPerLevel: string; suffix?: string }
  | { kind: 'scaling'; values: string[]; suffix?: string }
  | Record<string, unknown>

// ---------------------------------------------------------------------------
// SKeyDB base types (as they come from the per-record files)
// ---------------------------------------------------------------------------

export interface SkeyEnlighten {
  id: string
  name: string
  slot: 'E1' | 'E2' | 'E3' | 'OverExalt' | 'AbsoluteAxiom'
  ownerAwakenerId: string
  ownerAwakenerName: string
  descriptionTemplate: string
  descriptionArgs: Record<string, DescriptionArg>
  route: { slug: string; canonicalPath: string }
}

export interface SkeySkillUpgrade {
  upgraderType?: string
  upgraderSlot?: string
  operation?: string
  patch?: {
    descriptionTemplate?: string
    descriptionArgs?: Record<string, DescriptionArg>
  }
}

export interface SkeySkill {
  id: string
  name: string
  slot: SkillSlot
  cost?: number | null
  cardKeywords?: string[]
  ownerAwakenerId: string
  ownerAwakenerName: string
  descriptionTemplate: string
  descriptionArgs: Record<string, DescriptionArg>
  upgrades?: SkeySkillUpgrade[]
  route: { slug: string; canonicalPath: string }
}

export interface SkeyTalent {
  id: string
  name: string
  family: 'madness_omen' | 'soulforge_aptitude' | 'gnostic_potential' | 'passive'
  maxLevel: number
  defaultMaxed?: boolean
  ownerAwakenerId: string
  ownerAwakenerName: string
  descriptionTemplate: string
  descriptionArgs: Record<string, DescriptionArg>
}

// SKeyDB awakener-builds: each awakener has one build record containing one or
// more named build variants (DPS, Support, Core, Tank, ...).
export interface SkeyBuildVariant {
  id: string
  label: string
  recommendedCovenantIds: string[]
  /** `substitute`: an Info.kr guide alternate, ranked after the BiS list. */
  recommendedWheels: Array<{ wheelIds: string[]; tier: WheelTier; substitute?: boolean }>
  substatPriorityGroups: string[][]
  recommendedWheelMainstats: string[]
}

export interface SkeyBuild {
  awakenerId: string
  primaryBuildId: string
  builds: SkeyBuildVariant[]
}

// ---------------------------------------------------------------------------
// Annotation type (hand-maintained)
// ---------------------------------------------------------------------------

/** Realm rewrites, keyed by the in-game name of the resulting realm. */
export type RealmRewrite =
  | 'PROPAGATION_CARO'
  | 'DIVINE_AEQUOR'
  | 'SINGULARITY_ULTRA'
  | 'PRIMORDIA_CHAOS'

export interface AwakenerAnnotation {
  id: string

  // Strategic identity
  teamRoles: TeamRole[]
  synergyTags: SynergyTag[]

  // Team compatibility
  requires: string[]
  synergizesWith: string[]
  conflictsWith: string[]
  requiresCondition?: string

  // Investment thresholds
  viabilityFloor: EnlightenSlot
  enlightenBreakpoints: EnlightenSlot[]
  keySkillSlots: SkillSlot[]
  keyTalents: Array<'madness_omen' | 'soulforge_aptitude' | 'gnostic_potential'>

  // Posse guidance
  anchorPosse?: string
  /**
   * Covenant sets this unit keeps over other non-DPS teammates when both want
   * the same set (a Team Unique set like Life Drain, or a set with too few
   * copies). Damage dealers still claim first.
   */
  covenantClaims?: string[]
  recommendedPosses: string[]

  // Known strong pairings with explanation
  keyPairings?: Array<{
    partnerId: string   // awakener ID
    reason: string      // why they work together
  }>

  // Ultra-specific
  leapPriority?: 'high' | 'mid' | 'low' | 'none'
  rousePriority?: 'high' | 'mid' | 'low'
  leapNote?: string

  // Divine Realm
  isDivineRealm: boolean
  divineRealmNote?: string

  // General
  /**
   * Legacy single-axis grade. Kept because generation and older UI read it,
   * but it conflates two questions players ask separately — Kathigu-Ra is a
   * top-end carry and a bottom-tier support, Clementine is the reverse. Prefer
   * dpsRank / supportRank below, merged in from annotations/tier-lists.json.
   */
  tier: 'S' | 'A' | 'B' | 'C'
  /** How well they carry as main DPS. Absent = not ranked as a DPS at all. */
  dpsRank?: 'S' | 'A' | 'B+' | 'B' | 'C'
  /** How much they improve a team as support. Absent = not ranked as support. */
  supportRank?: 'S' | 'A' | 'B' | 'C+' | 'C'
  /** Investment level at which the DPS rank applies, when the source stated one. */
  dpsFloor?: EnlightenSlot
  /** Investment level at which the support rank applies, when the source stated one. */
  supportFloor?: EnlightenSlot
  /**
   * The endgame lists are a second, independent ranking for D-Effect Zone
   * Nightmare and Madness. They assume a maxed account, so they diverge
   * sharply from the newbie grades above — Clementine is newbie C and endgame
   * A as a carry, Helot: Catena is the reverse. Read the pair that matches the
   * content being planned; never fall back from one to the other.
   */
  endgameDpsRank?: 'A' | 'B' | 'C' | 'X'
  /** How much they improve a team as support at Nightmare/Madness. */
  endgameSupportRank?: 'S' | 'A' | 'B' | 'C'
  /** Investment level at which the endgame DPS rank applies. Often OE or AA. */
  endgameDpsFloor?: EnlightenSlot
  /** Investment level at which the endgame support rank applies. */
  endgameSupportFloor?: EnlightenSlot
  /**
   * Which realm rewrite this character brings, if any.
   *
   * A handful of characters replace their realm's rules wholesale — Saya and
   * Caraboo both turn Caro into Propagation: Caro, Vortice makes Divine Aequor,
   * Arachne Singularity: Ultra, Lotan: Cetarchon Primordia: Chaos. The coverage
   * notes for these used to match on character name, which meant every new
   * rewriter silently got no note until someone remembered to add a branch.
   * Declaring it here keys the behaviour to the mechanic instead of the person.
   */
  realmRewrite?: RealmRewrite
  notes: string
  /** Guessed by scripts/build-db.mjs from Info.kr tags; not reviewed yet. */
  estimated?: boolean
  contentNotes?: {
    arc1?: string
    arc2?: string
    dtide?: string
  }
}

// ---------------------------------------------------------------------------
// Enriched awakener (base + annotation merged)
// ---------------------------------------------------------------------------

export interface InfoKrTexts {
  skills: { type: string; name: string; cost: { type?: string; value?: number } | null; effect: string; levels: Record<string, unknown>[]; breakthroughs: Record<string, unknown>[] }[]
  enlighten: { name: string; effect: string; cost: { type?: string; value?: number } | null }[]
  traits: { name: string; effect: string; levelRange: string | null }[]
}

export interface EnrichedAwakener {
  id: string
  name: string
  /** Original English name, kept when APP_LOCALE=ko swaps `name` to Korean. */
  nameEn?: string
  /** Korean name from Morimens.Info.kr (scripts/build-db.mjs). */
  nameKo?: string
  /** Morimens.Info.kr character ID. */
  infoKrId?: string
  clientId?: number | null
  /** Korean skill, enlighten and trait text from Info.kr, for display. */
  ko?: InfoKrTexts | null
  /** Info.kr's guide-based recommended settings, in the build shape. */
  infoKrBuild?: SkeyBuild | null
  realm: Realm
  type: AwakenerType
  faction: string
  rarity: Rarity
  searchTags: string[]
  route: { slug: string; canonicalPath: string }
  assets: Record<string, string>

  // Optional descriptive fields carried through from the record (useful for
  // the AI prompt; all optional so older DB files stay valid)
  availabilityType?: string
  aliases?: string[]
  ingameId?: string
  numericId?: number
  lineupToken?: string
  primaryScalingBase?: number
  baseStatsLv1?: Record<string, number>
  substatsLv1?: Record<string, number>
  statScaling?: { CON: number; ATK: number; DEF: number }
  substatScaling?: Record<string, number>

  // Derived in the sync from searchTags (authoritative; not hand-maintained):
  // Divine units = Arachne/Saya/Vortice/Murphy: Fauxborn; Lemurians = the 5 with
  // the 'Lemurian' searchTag.
  isDivineRealm?: boolean
  isLemurian?: boolean

  enlightens: SkeyEnlighten[]
  skills: SkeySkill[]
  talents: SkeyTalent[]
  build: SkeyBuild | null

  annotation: AwakenerAnnotation | null
  annotationPending: boolean
}

// ---------------------------------------------------------------------------
// Wheel
// ---------------------------------------------------------------------------

export interface EnrichedWheel {
  id: string
  name: string
  /** Original English name, kept when APP_LOCALE=ko swaps `name` to Korean. */
  nameEn?: string
  nameKo?: string
  /** Korean effect text from Info.kr. */
  descriptionKo?: string
  infoKrId?: string
  rarity: Rarity
  realm: string
  mainstatKey: string
  ownerAwakenerId?: string
  ownerAwakenerName?: string
  lineupToken?: string
  searchTags: string[]
  descriptionTemplate?: string
  descriptionArgs?: Record<string, DescriptionArg>
  lore?: string
  isMythic: boolean
  isNWheel: boolean
  hasCombatEffect: boolean
  assets: Record<string, string>
  route: { slug: string; canonicalPath: string }
}

// ---------------------------------------------------------------------------
// Covenant
// ---------------------------------------------------------------------------

export interface CovenantSetEffect {
  set: number
  descriptionTemplate: string
  descriptionArgs?: Record<string, DescriptionArg>
}

export interface EnrichedCovenant {
  id: string
  name: string
  /** Original English name, kept when APP_LOCALE=ko swaps `name` to Korean. */
  nameEn?: string
  nameKo?: string
  /** Korean 3-set and 6-set effect text from Info.kr. */
  setEffectsKo?: { set: number; text: string }[]
  tagsKo?: string[]
  infoKrId?: string
  setEffects: CovenantSetEffect[]
  setBonuses?: number[]
  acquisitionSource?: string
  lineupToken?: string
  lore?: string
  assets?: Record<string, string>
  route: { slug: string; canonicalPath: string }
}

// ---------------------------------------------------------------------------
// Posse
// ---------------------------------------------------------------------------

export interface EnrichedPosse {
  id: string
  name: string
  realm: string
  descriptionTemplate?: string
  descriptionArgs?: Record<string, DescriptionArg>
  acquisitionSource?: string
  lore?: string
  ownerAwakenerId?: string
  lineupToken?: string
  // Engine-internal posses (the Primordial Memory pool that Lotan: Cetarchon's
  // talent discovers from) are marked `equippable: false` upstream and carry no
  // lineupToken. Absent on records that predate the field, which are all
  // equippable — see getPosses() in lib/db.ts.
  equippable?: boolean
  collectible?: boolean
  classification?: string
  hasCharacterBonus: boolean
  characterBonusFor: string | null
  assets?: Record<string, string>
  route: { slug: string; canonicalPath: string }
}

// ---------------------------------------------------------------------------
// User roster (localStorage)
// ---------------------------------------------------------------------------

export interface AwakenerEntry {
  owned: boolean
  enlightenSlot: EnlightenSlot
  enlightenCopies: number
  characterLevel: number
  skillLevels: Record<SkillSlot, number>
  talentLevels: {
    madnessOmen: number
    soulforgeAptitude: number
    gnosticPotential: number
  }
  equippedCovenantId?: string
}

export interface WheelEntry {
  owned: boolean
  starLevel: number      // 0–3
  stackLevel: number     // 0–12
}

/**
 * One physical copy of a covenant set.
 *
 * Patch 2.6.0 made duplicate sets the intended way to gear several characters
 * in the same covenant, so a set is no longer one item with one completion
 * state. Each copy rolls its own pieces and substats — your second Death
 * Resistance set is always the worse-rolled one — and each can be bound
 * independently.
 */
export interface CovenantCopy {
  /** Stable within the set so a binding survives reordering or deletion. */
  id: string
  threePieceComplete: boolean
  sixPieceComplete: boolean
  completionPercent: number
  pieces?: CovenantPiece[]
  /** Aggregate rolled substats the player wants to record (by stat key). */
  substatTotals?: Record<string, number>
  /**
   * Awakener this copy is bound to, if any. A bound copy is Prismatic: its
   * main attribute gains +50%, and no other awakener can equip it. Binding
   * unlocks at Investigation Level 60 and unbinding costs 10 pieces per slot,
   * so it is close to permanent in practice.
   */
  boundTo?: string
}

export interface CovenantEntry {
  owned: boolean
  /**
   * Per-copy records. Optional: a roster written before 2.6.0 describes a
   * single copy through the legacy fields below. Read through
   * `covenantCopies()` in lib/roster.ts rather than touching either shape
   * directly — it normalises both into one array.
   */
  copies?: CovenantCopy[]
  /** @deprecated v2 single-copy fields. Kept so old exports import cleanly. */
  threePieceComplete: boolean
  /** @deprecated v2 single-copy fields. */
  sixPieceComplete: boolean
  /** @deprecated v2 single-copy fields. */
  completionPercent: number
  /** @deprecated v2 single-copy fields. */
  pieces?: CovenantPiece[]
  /** @deprecated v2 single-copy fields. */
  substatTotals?: Record<string, number>
}

export interface CovenantPiece {
  slot: 1 | 2 | 3 | 4 | 5 | 6
  mainStatKey: string
  mainStatValue: number
  substats: Array<{
    statKey: string
    value: number
    level: number
  }>
}

export interface PosseEntry {
  unlocked: boolean
}

export interface AppSettings {
  arcRuleset: ArcRuleset
  preferredRealm?: Realm
  /** Add real D-Tide clear statistics to team scores. Undefined means on. */
  useUsageStats?: boolean
}

export interface UserRoster {
  version: number
  lastUpdated: string
  keeperLevel: number
  awakeners: Record<string, AwakenerEntry>
  wheels: Record<string, WheelEntry>
  covenants: Record<string, CovenantEntry>
  posses: Record<string, PosseEntry>
  /**
   * Counts of acquisition items held, keyed by the slug in
   * annotations/acquisition.json. Optional so rosters exported before this
   * existed still import cleanly.
   */
  currencies?: Record<string, number>
  settings: AppSettings
}

// ---------------------------------------------------------------------------
// Viability
// ---------------------------------------------------------------------------

export interface ViabilityResult {
  tier: ViabilityTier
  label: 'Raid-Ready' | 'Functional' | 'Underinvested' | 'Not Ready'
  score: number
  subscores: {
    enlighten: number
    skill: number
    talent: number
    wheel: number
  }
  flags: string[]
}

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

export type GenerationMode = 'preference' | 'build-around' | 'dtide'

export interface GenerationPreferences {
  priority: 'damage' | 'survivability' | 'balanced' | 'speed' | 'boss-kill'
  content: 'story' | 'phantasmal-dive' | 'dtide'
  preferredRealm?: Realm
}

/** One additive term in a team's score, for the breakdown panel. */
export interface ScoreComponent {
  label: string
  value: number
  /** Why this term exists and what moves it. */
  detail: string
}

export interface CandidateTeam {
  awakenerIds: string[]
  realmComposition: Realm[]
  hasMixingPenalty: boolean
  mixingNote?: string
  roleCoverage: TeamRole[]
  coverageGaps: string[]
  score: number
  /** Every term that produced `score`, in the order they are applied. */
  scoreBreakdown?: ScoreComponent[]
  // Set when this team comes from the curated meta library rather than search.
  metaName?: string
  metaSource?: string
  /** Real clear statistics for this exact four, when they exist. */
  usage?: { weighted: number; high: number; total: number; summary: string }
}

// ---------------------------------------------------------------------------
// AI output
// ---------------------------------------------------------------------------

export interface WheelAssignment {
  slot: 1 | 2
  wheelId: string
  tier: WheelTier | 'FALLBACK'
  // Why the arc's ruleset changed this pick — currently set when Faded Legacy
  // rules route an ability-bearing R wheel onto a support ahead of a stat stick.
  arcNote?: string
}

export interface CovenantRecommendation {
  covenantId: string
  /** Which copy of the set to wear. Absent when nothing is owned. */
  copyId?: string
  /** True when the assigned copy is bound to this awakener (Prismatic, +50% mainstat). */
  prismatic?: boolean
  sixPieceAvailable: boolean
  completionPercent?: number
  prioritySubstats: string[]
  acquisitionNote?: string
  note?: string
  /**
   * Set when the awakener's first-choice set is Team Unique and a teammate
   * already wears it, so this is their next-best set. Shown beside the covenant.
   */
  teamUniqueFallback?: string
}

export interface PosseRecommendation {
  posseId: string
  priority: 'lead' | 'anchor' | 'strong' | 'situational' | 'chaos_memory_pick'
  reason: string
  characterBonusActive?: string
}

export interface CharacterAssignment {
  awakenerId: string
  roleInThisTeam: string
  wheelAssignments: WheelAssignment[]
  covenantRecommendation: CovenantRecommendation
  skillNote?: string
  talentNote?: string
}

export interface TeamRecommendation {
  rank: number
  composition: CharacterAssignment[]
  posseRecommendations: PosseRecommendation[]
  compositionNote: string
  coverageGaps: string[]
  realmNote?: string
  investmentWarnings: string[]
  // Present when the team is a curated meta composition.
  metaName?: string
  metaSource?: string
  // Deterministic explanation of what the composition is doing.
  analysis?: TeamAnalysis
  /** The engine's own ranking score, surfaced so players can sanity-check it. */
  score?: number
  scoreBreakdown?: ScoreComponent[]
  /** Real clear statistics for this exact four, when they exist. */
  usage?: CandidateTeam['usage']
}

export interface AITeamResponse {
  teams: TeamRecommendation[]
}

// ---------------------------------------------------------------------------
// Meta-team reference (app/admin/annotations/meta-teams.json)
// Curated example compositions the prompt-builder feeds to the AI as reference.
// ---------------------------------------------------------------------------

export interface MetaTeam {
  name: string
  awakenerIds: string[]
  awakenerNames: string[]
  realm: Realm
  tier?: 'S' | 'A' | 'B' | 'C'
  arcContext?: 'arc1' | 'arc2'
  source?: string
  notes: string
}

export interface MetaTeamsFile {
  _note: string
  teams: MetaTeam[]
}