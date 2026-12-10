/** Deterministic gear / posse / covenant assignment.
Turns a CandidateTeam (who is on the team) into a fully-geared TeamRecommendation
(what each unit equips, which posse the team runs, what to level). This is the
second half of the algorithm: generateCandidateTeams / solveDtide pick the
members, and this module assigns their kit from the player's owned inventory.

Everything here is deterministic — it reads the build data (recommended wheels,
covenants, mainstats, substats) and the roster, and resolves the best owned
option per slot. No AI is involved; the AI layer (if any) only narrates the
result. Source data verified present for 56/57 awakeners' builds. **/

import { resolveSubstatPriority, type SubstatKey } from './substats'
import type {
  EnrichedAwakener,
  EnrichedPosse,
  UserRoster,
  CandidateTeam,
  SkeyBuildVariant,
  WheelTier,
  WheelAssignment,
  CovenantRecommendation,
  PosseRecommendation,
  CharacterAssignment,
  TeamRecommendation,
} from './types'
import {
  getAwakenerEntry,
  getWheelEntry,
  isDualSSRUnlocked,
  getCovenantEntry,
  covenantCopies,
  copiesAvailableTo,
  rankCopiesFor,
  getPosseEntry,
} from './roster'
import { getBisData, getCovenants, getTierLists, getWheels, getWheelPurposeOverrides, type BisVariant } from './db'
import { analyzeTeam } from './team-analysis'
import { wheelFitScore, type WheelPurposeOverrides } from './wheel-fit'
import { teamWants, posseFitScore, posseFitReason } from './posse-fit'
import {
  ARC1_PRIORITY_R_WHEEL_IDS,
  COSTCO_WHEEL_IDS,
  rWheelsPreferredOnSupports,
} from './arc-rules'

// Best-to-worst wheel tier order.
const WHEEL_TIER_ORDER: WheelTier[] = ['BIS_SSR', 'ALT_SSR', 'BIS_SR', 'GOOD']

// Normalise a BiS tier ("SR_SHOP") to the assigner's tier vocabulary.
function normTier(tier: string): WheelTier {
  if (tier === 'BIS_SSR' || tier === 'ALT_SSR' || tier === 'BIS_SR' || tier === 'GOOD') {
    return tier
  }
  return 'GOOD' // SR_SHOP and anything else
}

// Choose the BiS variant that best matches how the unit is being used. A
// damage role prefers a "dps"/"carry" variant; otherwise a support/standard one.
function pickBisVariant(awakenerId: string, role?: string): BisVariant | null {
  const entry = getBisData()[awakenerId]
  if (!entry || !entry.variants.length) return null
  if (entry.variants.length === 1) return entry.variants[0]
  const wantsDps = !!role && /dps|carry/i.test(role)
  const dps = entry.variants.find((v) => /dps|carry/i.test(v.variant))
  const sup = entry.variants.find((v) => /sup|support|tank|defen|standard/i.test(v.variant))
  if (wantsDps && dps) return dps
  if (!wantsDps && sup) return sup
  return entry.variants[0]
}

// Recommended wheels for a unit, tier-grouped, sourced from BiS data first and
// falling back to the awakener's build record.
function recommendedWheelsFor(
  awakener: EnrichedAwakener,
  role?: string
): { tier: WheelTier; wheelIds: string[]; substitute?: boolean }[] {
  type Rec = { tier: WheelTier; wheelIds: string[]; substitute?: boolean }
  const bis = pickBisVariant(awakener.id, role)
  const base: Rec[] =
    bis && bis.wheels.length
      ? bis.wheels.map((w) => ({ tier: normTier(w.tier), wheelIds: [w.wheelId] }))
      : (primaryVariant(awakener)?.recommendedWheels ?? []).map((r) => ({
          tier: r.tier,
          wheelIds: r.wheelIds,
        }))
  const kr = pickInfoKrVariant(awakener, role)?.recommendedWheels ?? []
  if (!kr.length) return base
  // The guide's main picks go first and its substitutes last. The tier sort
  // downstream is stable, so within a tier Info.kr's main pick stays ahead of
  // the BiS one, and the BiS alternates stay ahead of Info.kr's substitutes.
  // Another character's signature wheel is left out of the Info.kr picks: real
  // clears rarely follow those (Miriam's guide names Murphy's 어둠 속의 안식,
  // while 36% of her clears wear her own 신앙의 힘 and 0% that), and taking one
  // can strip its owner on the same lineup.
  const wheels = getWheels()
  const othersSignature = (id: string) => {
    const owner = wheels[id]?.ownerAwakenerId
    return !!owner && owner !== awakener.id
  }
  const seen = new Set<string>()
  const out: Rec[] = []
  const mains = kr.filter((r) => !r.substitute)
  const subs = kr.filter((r) => r.substitute)
  const fromKr = new Set<Rec>([...mains, ...subs])
  for (const r of [...mains, ...base, ...subs] as Rec[]) {
    const ids = r.wheelIds.filter((id) => !seen.has(id) && !(fromKr.has(r) && othersSignature(id)))
    ids.forEach((id) => seen.add(id))
    if (ids.length) out.push({ tier: r.tier, wheelIds: ids, ...(r.substitute ? { substitute: true } : {}) })
  }
  return out
}

// Recommended covenant ids for a unit, BiS-first. Info.kr's covenant picks are
// not merged in: tried both ahead of and behind BiS, and either way the
// assigned covenants matched real D-Tide clears slightly worse.
function recommendedCovenantsFor(awakener: EnrichedAwakener, role?: string): string[] {
  const bis = pickBisVariant(awakener.id, role)
  if (bis && bis.covenants.length) return bis.covenants.map((c) => c.covenantId)
  return primaryVariant(awakener)?.recommendedCovenantIds ?? []
}

/**
 * The Info.kr setting (hand-curated from Korean community guides) that fits
 * the role. Its wheel picks go ahead of the Mythag BiS tables because they
 * match real D-Tide clears better: in season 75 its first wheel is among the
 * three most-used wheels for 39 of 62 characters (BiS: 32), and across 42 test
 * rosters the share of assigned wheels seen in real clears rose from 67% to
 * 69% (mean usage share 7.5% to 8.4%). See docs/kr/character-db.md.
 */
const KR_DPS_LABEL = /딜/
const KR_SUPPORT_LABEL = /탱|서폿|서포|힐|죽음 저항|죽저|은열쇠|셔틀|디버퍼|인장|영역 숙련/
export function pickInfoKrVariant(
  awakener: EnrichedAwakener,
  role?: string
): SkeyBuildVariant | null {
  const builds = awakener.infoKrBuild?.builds ?? []
  if (!builds.length) return null
  if (builds.length === 1) return builds[0]
  const wantsDps = !!role && /dps|carry/i.test(role)
  const dps = builds.find((b) => KR_DPS_LABEL.test(b.label))
  const sup = builds.find((b) => KR_SUPPORT_LABEL.test(b.label) && !KR_DPS_LABEL.test(b.label))
  if (wantsDps && dps) return dps
  if (!wantsDps && sup) return sup
  return builds[0]
}

/**
 * Covenant substats this awakener wants, in priority order, for the BiS
 * variant their role picks. BiS preferredStats first, SKeyDB's ordered groups
 * when the BiS list names none (see lib/substats.ts).
 */
export function substatPriorityFor(awakener: EnrichedAwakener, role?: string): SubstatKey[] {
  return resolveSubstatPriority(
    pickBisVariant(awakener.id, role)?.preferredStats,
    primaryVariant(awakener)?.substatPriorityGroups
  )
}

// The build variant the player should follow (its designated primary, else the
// first listed).
function primaryVariant(awakener: EnrichedAwakener): SkeyBuildVariant | null {
  const build = awakener.build
  if (!build || !build.builds.length) return null
  return build.builds.find(v => v.id === build.primaryBuildId) ?? build.builds[0]
}

// ---------------------------------------------------------------------------
// Wheel assignment
// ---------------------------------------------------------------------------

// Roles whose value comes from their own numbers. Cheri's handbook draws the
// line exactly here: the raw stats on SR/SSR wheels matter on the main damage
// dealer and the shielder, and everyone else is more useful holding an R wheel
// while Faded Legacy rules are active.
const STAT_HUNGRY_ROLES = new Set<string>(['main_dps', 'sub_dps', 'shielder'])

// MYTHIC wheels that are paid/event exclusives with niche team-specific effects.
// They should never be auto-assigned as generic filler — only equip them when
// they explicitly appear in a unit's BiS list.
const NICHE_MYTHIC_WHEEL_IDS = new Set([
  'wheel-0043', // Special Training — Posse-triggered crit, very situational
  'wheel-0044', // School Day — D-Mark/Ashen Ruins aliemus, highly mode-specific
  'wheel-0045', // Dear Papa Noel — event wheel, niche use
  'wheel-0046', // Countdown Moment — event wheel, niche use
  'wheel-0047', // Stakes of Wisdom — event wheel, niche use
  'wheel-0130', // Private Afternoon — event wheel, niche use
  'wheel-0165', // Sakura Reveries — paid event wheel
  'wheel-0183', // Imago's Clinic — event wheel, exploration-start card
  'wheel-0184', // Next Time It Rains — event wheel, exploration-start sigils/card
  'wheel-0187', // A Shore Unreached — event wheel, Gnosis Rouse crit + Keyflare Rouse refund
])

// Assign up to 2 wheels to a unit, best-tier-first, from owned inventory.
// A wheel is a physical item: it cannot sit on two units at once unless its
// Dual-SSR copy is unlocked (stackLevel 12). `usedWheelIds` is mutated so the
// same wheel is not double-assigned across a multi-team D-Tide solution.
// Slots that cannot be filled from inventory emit a FALLBACK entry pointing at
// the best recommended wheel as an acquisition target.
export function assignWheels(
  awakener: EnrichedAwakener,
  roster: UserRoster,
  usedWheelIds: Set<string> = new Set(),
  role?: string,
  // wheelId → awakenerId that has first claim on it. A wheel reserved for
  // someone else is off-limits to substitution/filler passes, so a support
  // geared early can never steal a later carry's owned BiS wheel.
  reservedWheels?: Map<string, string>
): WheelAssignment[] {
  const reservedForOther = (wheelId: string): boolean => {
    const owner = reservedWheels?.get(wheelId)
    return !!owner && owner !== awakener.id
  }
  // The arc changes what a good wheel IS, not just how good it is, so it has to
  // reach the assigner rather than only the viability scorer. Read from the
  // roster the caller already passed instead of widening the signature.
  const arc = roster.settings.arcRuleset
  const preferRWheels =
    rWheelsPreferredOnSupports(arc) && !STAT_HUNGRY_ROLES.has(role ?? '')
  const ranked = [...recommendedWheelsFor(awakener, role)].sort(
    (a, b) => WHEEL_TIER_ORDER.indexOf(a.tier) - WHEEL_TIER_ORDER.indexOf(b.tier)
  )
  // No early return on empty BiS — signature wheels (Pass 0) and owned SR/R
  // fillers (Pass 2) still apply (e.g. a limited character without a BiS row).

  const wheels = getWheels()
  const isHighRarity = (id: string): boolean => {
    const r = wheels[id]?.rarity
    return r === 'SSR' || r === 'MYTHIC'
  }

  // Overlimit Causality: a character may field two SSR/MYTHIC wheels only if at
  // least ONE of the two is an owned +12 (stackLevel 12). Either the already-
  // equipped first wheel OR the incoming candidate satisfies it — whichever is
  // +12 unlocks the pair. If both slots would be high-rarity but neither is +12,
  // the second slot must be filled with SR/R/N instead.
  // (MYTHIC counts as SSR for this rule.)
  const breaksOverlimit = (candidate: string): boolean => {
    if (out.length !== 1) return false
    if (!isHighRarity(candidate)) return false
    if (!isHighRarity(out[0].wheelId)) return false
    // Legal only if either wheel is an owned +12. isDualSSRUnlocked requires
    // owned, so an unowned FALLBACK target in slot 1 can never unlock the pair.
    return (
      !isDualSSRUnlocked(roster, out[0].wheelId) &&
      !isDualSSRUnlocked(roster, candidate)
    )
  }

  // Whether a wheel can be taken from the shared pool. A wheel is one physical
  // item and is never worn by two characters at once.
  //
  // This used to make an exception for +12 SSRs, on the reading that stacking
  // to +12 yields a second wieldable copy. That misreads the rule. Stacking
  // MERGES copies into one stronger wheel, and what +12 actually unlocks is
  // Overlimit Causality — permission to wear two SSR wheels on ONE character
  // (`breaksOverlimit` above), not permission to hand the same wheel to a
  // teammate. The exception only fired in single-team mode, which is exactly
  // where the duplicate WoD kept surfacing.
  const isAvailable = (id: string): boolean => !usedWheelIds.has(id)

  const out: WheelAssignment[] = []

  // Assign from a set of BiS recommendations (owned only), honouring the
  // physical-item + Overlimit constraints.
  const assignFromRecs = (recs: { tier: WheelTier; wheelIds: string[] }[]): void => {
    for (const rec of recs) {
      if (out.length >= 2) break
      for (const wheelId of rec.wheelIds) {
        if (out.some(a => a.wheelId === wheelId)) continue
        const entry = getWheelEntry(roster, wheelId)
        if (!entry.owned) continue
        if (!isAvailable(wheelId)) continue
        if (breaksOverlimit(wheelId)) continue

        const assignment: WheelAssignment = {
          slot: (out.length + 1) as 1 | 2,
          wheelId,
          tier: rec.tier,
        }
        out.push(assignment)
        usedWheelIds.add(wheelId)
        break
      }
    }
  }

  const isSsrTier = (t: WheelTier): boolean => t === 'BIS_SSR' || t === 'ALT_SSR'

  // Pass 0.5 — Faded Legacy only: one ability-bearing R wheel on each support.
  //
  // In Arc 1 an R wheel keeps its full ability, and those abilities are run-
  // defining: Gluttony's multiplicative Max HP, the Costco trio's Black Sigil
  // flood and Cursed Relic access, Aged and Epiphany opening fights at full
  // Keyflare. In Arc 2 every one of them collapses to the same Dimension Image
  // Relic line, which is exactly why they were nerfed that way.
  //
  // This has to run BEFORE the BiS passes, not after. db/bis.json is parsed
  // from the Mythag Compendium's tables, which are written for Astral Reign —
  // on a full roster the BiS pass claims both slots with Arc-2 stat sticks and
  // an R wheel never gets considered at all. Cheri's handbook splits the same
  // advice into separate "Early Game" and "Astral Reign" columns for exactly
  // this reason.
  //
  // Capped at ONE slot deliberately. Taking both would strip supports that do
  // need a specific stat or effect to function (Faint's death resistance,
  // Tawil's Gateway of Truth), so the second slot still falls through to the
  // normal BiS cascade. All of these are Team Unique, and the shared used-wheel
  // pool spreads them across the lineup rather than stacking dead copies.
  if (preferRWheels) {
    for (const wheelId of ARC1_PRIORITY_R_WHEEL_IDS) {
      if (out.length >= 1) break
      if (!getWheelEntry(roster, wheelId).owned) continue
      if (!isAvailable(wheelId)) continue
      if (reservedForOther(wheelId)) continue
      out.push({
        slot: 1,
        wheelId,
        tier: 'GOOD',
        arcNote: COSTCO_WHEEL_IDS.has(wheelId)
          ? 'Faded Legacy: "Costco" R wheel. Black Sigil and Cursed Relic access beats raw stats on a support.'
          : 'Faded Legacy: R wheels keep their effects in this arc and beat stat wheels on supports.',
      })
      usedWheelIds.add(wheelId)
    }
  }

  // Pass 1 — owned BiS wheels of SSR/Mythic tier first.
  assignFromRecs(ranked.filter((r) => isSsrTier(r.tier)))

  // Pass 1.5 — when the unit's BiS SSR isn't owned, substitute the strongest
  // owned high-rarity wheel rather than dropping straight to a weak filler. A
  // player's idle +12 SSR is worth far more than a generic SR.
  // Rules for substitution candidates:
  //   • Must be owned and not already in use (usedWheelIds handles exclusivity).
  //   • Must FIT the unit's role (wheel-fit.ts): a pure damage wheel never
  //     substitutes onto a keyflare bot, and a pure economy/heal wheel never
  //     substitutes onto the carry. Within legal fits, better fits rank first —
  //     this is what routes Blade of the Titan to the DPS instead of Murphy.
  //   • Niche paid/event MYTHICs (School Day, Special Training, etc.) are
  //     excluded — they offer less value than most generic SR wheels and should
  //     only be assigned when they appear explicitly in a unit's BiS list.
  //   • Generic SSRs are preferred over signature SSRs.
  //   • Within each group, +12 wheels rank first, then star level.
  //   • A signature SSR belonging to a teammate is naturally blocked by
  //     usedWheelIds once that teammate has claimed it in their own Pass 0/1.
  //     We do NOT pre-emptively exclude unclaimed teammate signatures here —
  //     if a teammate hasn't taken their own SSR yet, it is fair game.
  if (out.length < 2) {
    const overrides = getWheelPurposeOverrides() as WheelPurposeOverrides
    const fitOf = (id: string) => wheelFitScore(wheels[id], role, overrides)
    const subs = Object.values(wheels)
      .filter((w) => isHighRarity(w.id))
      .filter((w) => !NICHE_MYTHIC_WHEEL_IDS.has(w.id))
      .filter((w) => getWheelEntry(roster, w.id).owned)
      .filter((w) => !usedWheelIds.has(w.id) && !out.some((a) => a.wheelId === w.id))
      .filter((w) => !reservedForOther(w.id)) // a teammate's owned BiS is spoken for
      .filter((w) => !breaksOverlimit(w.id))
      .filter((w) => fitOf(w.id) > 0) // never borrow an anti-fit wheel
      .sort((a, b) => {
        const fa = fitOf(a.id)
        const fb = fitOf(b.id)
        if (fa !== fb) return fb - fa // best role fit first
        const ga = a.ownerAwakenerId ? 1 : 0
        const gb = b.ownerAwakenerId ? 1 : 0
        if (ga !== gb) return ga - gb // generic before signature
        const ra = a.realm === awakener.realm ? 0 : 1
        const rb = b.realm === awakener.realm ? 0 : 1
        if (ra !== rb) return ra - rb // prefer the unit's realm
        const ea = getWheelEntry(roster, a.id)
        const eb = getWheelEntry(roster, b.id)
        if ((eb.stackLevel ?? 0) !== (ea.stackLevel ?? 0))
          return (eb.stackLevel ?? 0) - (ea.stackLevel ?? 0) // +12 first
        return (eb.starLevel ?? 0) - (ea.starLevel ?? 0)
      })
    for (const w of subs) {
      if (out.length >= 2) break
      // Re-check overlimit per iteration: the .filter() above was evaluated
      // against the pre-loop state, so once the first SSR lands in slot 1 the
      // second iteration must re-validate the Overlimit rule against it.
      if (breaksOverlimit(w.id)) continue
      out.push({ slot: (out.length + 1) as 1 | 2, wheelId: w.id, tier: 'GOOD' })
      usedWheelIds.add(w.id)
    }
  }

  // Pass 1b — owned BiS wheels of SR tier, after the strong-SSR substitute, so a
  // player's idle +12 SSR is preferred over a lower-rarity BiS wheel. Also picks
  // up owned signature SR wheels for this unit if they weren't superseded above.
  assignFromRecs(ranked.filter((r) => !isSsrTier(r.tier)))

  // Pass 1c — signature SR wheel for this unit, if not yet assigned and not
  // superseded by a better option in prior passes.
  if (out.length < 2) {
    for (const w of Object.values(wheels)) {
      if (out.length >= 2) break
      if (w.ownerAwakenerId !== awakener.id) continue
      if (w.rarity !== 'SR' && w.rarity !== 'R') continue
      const id = w.id
      if (out.some(a => a.wheelId === id)) continue
      if (!getWheelEntry(roster, id).owned) continue
      if (!isAvailable(id)) continue
      if (breaksOverlimit(id)) continue
      out.push({ slot: (out.length + 1) as 1 | 2, wheelId: id, tier: 'BIS_SR' })
      usedWheelIds.add(id)
    }
  }

  // Pass 2 — fill any remaining slot from an owned SR/R/N wheel. These are
  // strong, plentiful fillers and never trip the Overlimit rule. Honours the
  // shared used-pool so D-Tide stays unique; prefers role fit first (a healer
  // gets a heal/shield SR, not Elevated Focus's aliemus battery), then the
  // awakener's realm. If every fitting filler is taken, anti-fit wheels are
  // allowed as a last resort — a wrong wheel still beats an empty slot.
  if (out.length < 2) {
    const overrides = getWheelPurposeOverrides() as WheelPurposeOverrides
    const fitOf = (id: string) => wheelFitScore(wheels[id], role, overrides)
    const pool = Object.values(wheels)
      .filter((w) => {
        const r = w.rarity
        return r === 'SR' || r === 'R' || r === 'N'
      })
      .filter((w) => getWheelEntry(roster, w.id).owned)
      .filter((w) => !usedWheelIds.has(w.id) && !out.some((a) => a.wheelId === w.id))
      .filter((w) => !reservedForOther(w.id))
    const fitting = pool.filter((w) => fitOf(w.id) > 0)
    const fillers = (fitting.length ? fitting : pool).sort((a, b) => {
      const fa = fitOf(a.id)
      const fb = fitOf(b.id)
      if (fa !== fb) return fb - fa
      const ra = a.realm === awakener.realm ? 0 : 1
      const rb = b.realm === awakener.realm ? 0 : 1
      if (ra !== rb) return ra - rb
      // Faded Legacy flips the usual rarity order on a support: an R wheel's
      // ability is worth more than the extra stats on an SR.
      const rank: Record<string, number> = preferRWheels
        ? { R: 0, SR: 1, N: 2 }
        : { SR: 0, R: 1, N: 2 }
      return (rank[a.rarity] ?? 3) - (rank[b.rarity] ?? 3)
    })
    for (const w of fillers) {
      if (out.length >= 2) break
      out.push({ slot: (out.length + 1) as 1 | 2, wheelId: w.id, tier: 'GOOD' })
      usedWheelIds.add(w.id)
    }
  }

  // Pass 3 — recommend acquisition targets for any still-unfilled slot. Respects
  // the shared used-pool (so D-Tide never repeats a wheel) and the Overlimit rule.
  for (const rec of ranked) {
    if (out.length >= 2) break
    for (const target of rec.wheelIds) {
      if (out.some(a => a.wheelId === target)) continue
      if (usedWheelIds.has(target)) continue
      if (breaksOverlimit(target)) continue
      out.push({ slot: (out.length + 1) as 1 | 2, wheelId: target, tier: 'FALLBACK' })
      usedWheelIds.add(target)
      break
    }
  }

  return out
}

// ---------------------------------------------------------------------------
// Covenant recommendation
// ---------------------------------------------------------------------------

/** Ledger key for one physical copy. See recommendCovenant for why. */
function copyKey(covenantId: string, copyId: string): string {
  return `${covenantId}#${copyId}`
}

/**
 * True when the player holds the set but every copy is spoken for by someone
 * else. Worth distinguishing from not owning it at all: the fix is a duplicate
 * or an unbind, not a first acquisition.
 */
function allCopiesBound(
  roster: UserRoster,
  covenantId: string,
  awakenerId: string
): boolean {
  const entry = getCovenantEntry(roster, covenantId)
  const all = covenantCopies(entry)
  return all.length > 0 && copiesAvailableTo(entry, awakenerId).length === 0
}

// Pick the best owned recommended covenant (or the top recommendation as a
// target if none are owned), with completion info and priority substats.
/**
 * Whether a covenant's 6-piece bonus is Team Unique. A second copy of such a
 * set on the same team does nothing, so it may only be worn once per team.
 * Read from the set text rather than a hand list so new covenants are covered.
 * The Korean text (Info.kr) says "파티 유일" or "팀 유일"; the English text
 * sometimes wraps the keyword in braces ("{Team Unique}.").
 */
export function isTeamUniqueCovenant(covenantId: string): boolean {
  const cov = getCovenants()[covenantId]
  if (!cov) return false
  if (cov.setEffectsKo?.length) {
    return cov.setEffectsKo.some((e) => /^\s*(팀|파티)\s*(유일|고유)/.test(e.text ?? ''))
  }
  return !!cov.setEffects?.some((e) => /^\{?Team Unique\b/i.test(e.descriptionTemplate ?? ''))
}

export function recommendCovenant(
  awakener: EnrichedAwakener,
  roster: UserRoster,
  role?: string,
  usedCovenantIds: Set<string> = new Set(),
  /** Team Unique sets already worn on this team, keyed by set id → wearer's name. */
  teamUniqueHolders: Map<string, string> = new Map()
): CovenantRecommendation {
  const variant = primaryVariant(awakener)
  const ids = recommendedCovenantsFor(awakener, role)
  const prioritySubstats = substatPriorityFor(awakener, role)
  const covenantName = (id: string) => getCovenants()[id]?.name ?? id
  // The first Team Unique set this awakener would have worn but a teammate
  // already holds. Reported on whatever is picked instead.
  let blockedBy: { setId: string; holder: string } | undefined
  const blocked = (covenantId: string): boolean => {
    const holder = teamUniqueHolders.get(covenantId)
    if (!holder || !isTeamUniqueCovenant(covenantId)) return false
    blockedBy ??= { setId: covenantId, holder }
    return true
  }
  const fallbackNote = () =>
    blockedBy
      ? `${covenantName(blockedBy.setId)} is Team Unique and already worn by ${blockedBy.holder}, so this is the next set.`
      : undefined
  const claim = (covenantId: string) => {
    if (isTeamUniqueCovenant(covenantId)) teamUniqueHolders.set(covenantId, awakener.name)
  }

  // A covenant copy is a physical item: two characters can't wear the same one.
  // Before 2.6.0 that made the whole set unique, which is what `usedCovenantIds`
  // enforced. Duplicates are now the intended way to gear several characters in
  // one set, so the ledger tracks `setId#copyId` and a set with three copies
  // legitimately appears on three boards. Copies bound to somebody else are
  // filtered out upstream by rankCopiesFor.
  for (const covenantId of ids) {
    if (blocked(covenantId)) continue
    const entry = getCovenantEntry(roster, covenantId)
    const copy = rankCopiesFor(entry, awakener.id, prioritySubstats).find(
      (c) => !usedCovenantIds.has(copyKey(covenantId, c.id))
    )
    if (copy) {
      usedCovenantIds.add(copyKey(covenantId, copy.id))
      claim(covenantId)
      const prismatic = copy.boundTo === awakener.id
      return {
        covenantId,
        copyId: copy.id,
        prismatic,
        sixPieceAvailable: copy.sixPieceComplete,
        completionPercent: copy.completionPercent,
        prioritySubstats,
        note: prismatic
          ? 'Bound to this awakener (Prismatic, +50% main attribute).'
          : undefined,
        teamUniqueFallback: fallbackNote(),
      }
    }
  }

  // Nothing wearable is left. Name the best target and say why it is a target,
  // which is a different sentence depending on whether the player owns none,
  // owns copies that are all bound elsewhere, or owns one a teammate is
  // already wearing. Telling someone to "build toward" a set sitting in their
  // inventory is the failure mode worth avoiding here.
  for (const target of ids) {
    if (blocked(target)) continue
    if (usedCovenantIds.has(copyKey(target, 'target'))) continue
    usedCovenantIds.add(copyKey(target, 'target'))
    claim(target)
    const entry = getCovenantEntry(roster, target)
    const held = covenantCopies(entry).length
    let acquisitionNote = 'Not owned. Recommended set to build.'
    if (held && allCopiesBound(roster, target, awakener.id)) {
      acquisitionNote =
        'Owned, but every copy is bound to another awakener. Unbind one or build a duplicate.'
    } else if (held) {
      acquisitionNote =
        'Owned, but a teammate is wearing the only free copy. A second copy would let both use it.'
    }
    return {
      covenantId: target,
      sixPieceAvailable: false,
      prioritySubstats,
      acquisitionNote,
      teamUniqueFallback: fallbackNote(),
    }
  }

  return {
    covenantId: '',
    sixPieceAvailable: false,
    prioritySubstats,
    note: 'No covenant recommendation for this character.',
  }
}

// ---------------------------------------------------------------------------
// Posse recommendation (one posse per team)
// ---------------------------------------------------------------------------

// Rank the posses worth running on this team:
//   anchor      — a teammate's character-bonus posse that is unlocked
//   strong      — a handbook-recommended posse for a teammate, unlocked
//   situational — any unlocked posse matching a team realm
// Only unlocked posses are returned. `posses` (the DB) is optional; without it,
// situational realm picks are skipped.
export function recommendPosses(
  teamIds: string[],
  awakeners: Record<string, EnrichedAwakener>,
  roster: UserRoster,
  posses?: Record<string, EnrichedPosse>
): PosseRecommendation[] {
  const out: PosseRecommendation[] = []
  const seen = new Set<string>()
  // Candidates that only failed the unlocked check — surfaced as acquisition
  // hints when nothing in the roster is unlocked, instead of a silent
  // "Not equipped" that reads like the engine had no opinion.
  const locked: PosseRecommendation[] = []

  const addIfUnlocked = (
    posseId: string,
    priority: PosseRecommendation['priority'],
    reason: string,
    characterBonusActive?: string
  ) => {
    if (!posseId || seen.has(posseId)) return
    if (!getPosseEntry(roster, posseId).unlocked) {
      if (locked.length < 2 && !locked.some((p) => p.posseId === posseId)) {
        locked.push({
          posseId,
          priority: 'situational',
          reason: `${reason} (not unlocked in your collection)`,
          characterBonusActive,
        })
      }
      return
    }
    out.push({ posseId, priority, reason, characterBonusActive })
    seen.add(posseId)
  }

  // Lead DPS signature — the posse owned by the team's main carry comes first.
  // A teammate's character-bonus posse (often a support's) shouldn't override
  // the carry's own posse just because it happens to grant a character bonus;
  // that bonus is still offered below as a situational alternative.
  if (posses) {
    const ownerIndex: Record<string, EnrichedPosse> = {}
    for (const posse of Object.values(posses)) {
      if (posse.ownerAwakenerId) ownerIndex[posse.ownerAwakenerId] = posse
    }
    for (const id of teamIds) {
      if (!awakeners[id]?.annotation?.teamRoles?.includes('main_dps')) continue
      const owned = ownerIndex[id]
      if (!owned) continue
      addIfUnlocked(
        owned.id,
        'lead',
        `Signature posse for lead DPS ${awakeners[id].name}`,
        owned.hasCharacterBonus ? awakeners[id].name : undefined
      )
    }
  }

  // Anchors — character-bonus posses for units on the team.
  for (const id of teamIds) {
    const ann = awakeners[id]?.annotation
    if (ann?.anchorPosse) {
      addIfUnlocked(
        ann.anchorPosse,
        'anchor',
        `Character-bonus posse for ${awakeners[id].name}`,
        awakeners[id].name
      )
    }
  }

  // Strong — handbook-recommended posses for units on the team.
  for (const id of teamIds) {
    const ann = awakeners[id]?.annotation
    for (const posseId of ann?.recommendedPosses ?? []) {
      addIfUnlocked(posseId, 'strong', `Recommended for ${awakeners[id].name}`)
    }
  }

  // Situational — everything else the player has unlocked, ranked by what the
  // team can actually use.
  //
  // This used to gate on realm: a posse only appeared if its realm matched a
  // realm on the board. That quietly hid thirteen posses for good, because
  // FADED_LEGACY and OTHER are not realms any team can field — Encounter in
  // Pure White among them, which is the strongest draw engine in the game for a
  // discard team and could previously only surface when Corposant or Saya were
  // present, since theirs are the only two annotations naming it.
  //
  // Realm now acts as a tiebreak rather than a filter, and the primary sort is
  // mechanical overlap with the lineup (posse-fit.ts), so a discard team is
  // offered draw before shields instead of whatever came first in db key order.
  if (posses) {
    const teamRealms = new Set<string>()
    for (const id of teamIds) {
      const realm = awakeners[id]?.realm
      if (realm) teamRealms.add(realm)
    }
    const wants = teamWants(teamIds, awakeners)

    const candidates = Object.values(posses)
      .filter((posse) => !seen.has(posse.id))
      .map((posse) => ({
        posse,
        fit: posseFitScore(posse, wants),
        realmMatch: teamRealms.has(posse.realm) ? 1 : 0,
      }))
      .sort((a, b) => {
        if (a.fit !== b.fit) return b.fit - a.fit
        if (a.realmMatch !== b.realmMatch) return b.realmMatch - a.realmMatch
        return a.posse.id.localeCompare(b.posse.id)
      })

    for (const { posse, fit, realmMatch } of candidates) {
      const reason = fit > 0 ? posseFitReason(posse, wants) : null
      addIfUnlocked(
        posse.id,
        'situational',
        reason
          ? `Fits this team's ${reason}`
          : realmMatch
            ? `Realm-appropriate (${posse.realm})`
            : 'Generic option'
      )
    }
  }

  // Nothing unlocked matched — offer the best locked candidates as targets
  // rather than nothing at all.
  return out.length ? out : locked
}

// ---------------------------------------------------------------------------
// Skill / talent investment notes
// ---------------------------------------------------------------------------

function skillNoteFor(
  awakener: EnrichedAwakener,
  roster: UserRoster
): string | undefined {
  const ann = awakener.annotation
  const entry = getAwakenerEntry(roster, awakener.id)
  const low = (ann?.keySkillSlots ?? []).filter(s => (entry.skillLevels[s] ?? 1) < 4)
  return low.length ? `Level key skill(s): ${low.join(', ')} (currently below 4/6)` : undefined
}

function talentNoteFor(
  awakener: EnrichedAwakener,
  roster: UserRoster,
  arc: UserRoster['settings']['arcRuleset']
): string | undefined {
  const ann = awakener.annotation
  const entry = getAwakenerEntry(roster, awakener.id)
  const kt = ann?.keyTalents ?? []
  const msgs: string[] = []
  if (kt.includes('madness_omen') && entry.talentLevels.madnessOmen < 6) {
    msgs.push(`Madness Omen ${entry.talentLevels.madnessOmen}/12 (more starting Aliemus)`)
  }
  if (kt.includes('soulforge_aptitude') && arc === 'ASTRAL_REIGN' && entry.talentLevels.soulforgeAptitude < 3) {
    msgs.push(`Soulforge ${entry.talentLevels.soulforgeAptitude} (important in Astral Reign)`)
  }
  return msgs.length ? msgs.join('; ') : undefined
}

// ---------------------------------------------------------------------------
// Composition note
// ---------------------------------------------------------------------------

function compositionNote(
  candidate: CandidateTeam,
  awakeners: Record<string, EnrichedAwakener>
): string {
  const realmLabel = candidate.realmComposition.join(' + ') || 'mixed'
  // A unit's FIRST annotated role is its identity — a tank with a niche
  // main_dps build (Salvador) must not headline as a carry.
  const dps = candidate.awakenerIds.filter(
    (id) => awakeners[id]?.annotation?.teamRoles?.[0] === 'main_dps'
  )
  const dpsNames = dps.map(id => awakeners[id].name)
  const supportNames = candidate.awakenerIds
    .filter(id => !dps.includes(id))
    .map(id => awakeners[id].name)

  const lead = dpsNames.length
    ? `${realmLabel} team built around ${dpsNames.join(' & ')}`
    : `${realmLabel} support-oriented team`
  const support = supportNames.length ? `, supported by ${supportNames.join(', ')}` : ''
  return `${lead}${support}.`
}

// ---------------------------------------------------------------------------
// Assemblers
// ---------------------------------------------------------------------------

// Turn one CandidateTeam into a fully-geared TeamRecommendation. `usedWheelIds`
// can be shared across calls (D-Tide) so wheels are not double-assigned.
/**
 * First-claim map of owned BiS wheels. Before any wheel is handed out, every
 * unit (across the whole lineup for D-Tide) claims the owned wheels from its
 * own role-matched BiS variant. Substitution and filler passes then refuse
 * wheels claimed by someone else — without this, a support geared on an
 * earlier team could walk off with a later carry's own BiS wheel (Murphy
 * taking Mouchette's Blade of the Titan two boards ahead of her).
 */
export function reserveBisWheels(
  teams: CandidateTeam[],
  roster: UserRoster,
  awakeners: Record<string, EnrichedAwakener>
): Map<string, string> {
  const reserved = new Map<string, string>()
  for (const team of teams) {
    for (const id of team.awakenerIds) {
      const awakener = awakeners[id]
      if (!awakener) continue
      const role = awakener.annotation?.teamRoles?.[0] ?? 'flex'
      for (const rec of recommendedWheelsFor(awakener, role)) {
        // An Info.kr guide's substitute is a fallback, not a claim: reserving
        // it would keep a generic wheel (아쿠트의 봄) from teammates who need it.
        if (rec.substitute) continue
        for (const wheelId of rec.wheelIds) {
          if (!getWheelEntry(roster, wheelId).owned) continue
          if (!reserved.has(wheelId)) reserved.set(wheelId, id)
        }
      }
    }
  }
  return reserved
}

export function buildTeamRecommendation(
  candidate: CandidateTeam,
  rank: number,
  roster: UserRoster,
  awakeners: Record<string, EnrichedAwakener>,
  posses?: Record<string, EnrichedPosse>,
  usedWheelIds: Set<string> = new Set(),
  usedPosseIds?: Set<string>,
  reservedWheels?: Map<string, string>
): TeamRecommendation {
  const arc = roster.settings.arcRuleset
  const composition: CharacterAssignment[] = []
  const investmentWarnings: string[] = []
  // Covenants are per-team unique by copy — one physical set can't be worn by
  // two characters, but a player holding duplicates can field the set twice.
  const usedCovenantIds = new Set<string>()
  // A Team Unique set (Life Drain, April Tribute, …) only works once per team,
  // so even a player holding two copies gets it on one teammate; the next
  // teammate who wants it falls through to their next recommended set.
  const teamUniqueHolders = new Map<string, string>()

  // Gear the carry FIRST. Wheels are claimed from a shared pool, so whoever is
  // geared earlier gets first pick of idle SSRs — gearing in raw slot order let
  // a keyflare bot walk off with the team's best damage wheel before the DPS
  // was even considered. Output order still follows the candidate's slot order.
  const GEAR_ORDER = ['main_dps', 'sub_dps'] as const
  const gearRank = (id: string): number => {
    const primary = awakeners[id]?.annotation?.teamRoles?.[0]
    const i = GEAR_ORDER.indexOf(primary as (typeof GEAR_ORDER)[number])
    return i === -1 ? GEAR_ORDER.length : i
  }
  const gearOrder = [...candidate.awakenerIds].sort((a, b) => gearRank(a) - gearRank(b))

  // Within a single team the same first-claim rule applies between teammates.
  const reserved =
    reservedWheels ?? reserveBisWheels([candidate], roster, awakeners)

  // Covenants are claimed in their own order. Damage dealers go first, and among
  // the rest the stronger support wins a contested set: when Aigis and Thais both
  // lead with Life Drain, which is Team Unique, Thais (S support) keeps it and
  // Aigis (A) falls back to her second set. Wheels keep the gear order above.
  const tiers = getTierLists()
  const SUPPORT_RANK = ['S', 'A', 'B+', 'B', 'C+', 'C']
  const supportRank = (id: string): number => {
    const i = SUPPORT_RANK.indexOf(tiers[id]?.supportRank ?? '')
    return i === -1 ? SUPPORT_RANK.length : i
  }
  // Damage dealers claim before anyone else, so a DPS set like April Tribute
  // always lands on a DPS when one on the team wants it: main DPS, then sub DPS,
  // then any unit whose roles include a DPS role further down, then supports.
  const dpsRank = (id: string): number => {
    const roles = awakeners[id]?.annotation?.teamRoles ?? []
    if (roles[0] === 'main_dps') return 0
    if (roles[0] === 'sub_dps') return 1
    if (roles.includes('main_dps') || roles.includes('sub_dps')) return 2
    return 3
  }
  // A unit that claims one of the sets a teammate also wants goes ahead of that
  // teammate (Thais claims Life Drain over Aigis, who ranks the same).
  const wants = (id: string) => new Set(recommendedCovenantsFor(awakeners[id], awakeners[id]?.annotation?.teamRoles?.[0]))
  const claimRank = (id: string, other: string): number => {
    const claims = awakeners[id]?.annotation?.covenantClaims ?? []
    const otherWants = wants(other)
    return claims.some((c) => otherWants.has(c)) ? 0 : 1
  }
  const covenantOrder = [...gearOrder].sort(
    (a, b) =>
      dpsRank(a) - dpsRank(b) ||
      claimRank(a, b) - claimRank(b, a) ||
      supportRank(a) - supportRank(b)
  )
  const covenantById: Record<string, CovenantRecommendation> = {}
  for (const id of covenantOrder) {
    const awakener = awakeners[id]
    if (!awakener) continue
    const role = awakener.annotation?.teamRoles?.[0] ?? 'flex'
    covenantById[id] = recommendCovenant(awakener, roster, role, usedCovenantIds, teamUniqueHolders)
  }

  const assignmentById: Record<string, CharacterAssignment> = {}
  for (const id of gearOrder) {
    const awakener = awakeners[id]
    if (!awakener) continue
    const ann = awakener.annotation
    const role = ann?.teamRoles?.[0] ?? 'flex'
    const wheelAssignments = assignWheels(awakener, roster, usedWheelIds, role, reserved)
    const covenantRecommendation = covenantById[id]

    if (wheelAssignments.some(w => w.tier === 'FALLBACK')) {
      investmentWarnings.push(`${awakener.name} is missing recommended wheels.`)
    }
    if (!getAwakenerEntry(roster, id).owned) {
      investmentWarnings.push(`${awakener.name} is not owned.`)
    }

    assignmentById[id] = {
      awakenerId: id,
      roleInThisTeam: ann?.teamRoles?.[0] ?? 'flex',
      wheelAssignments,
      covenantRecommendation,
      skillNote: skillNoteFor(awakener, roster),
      talentNote: talentNoteFor(awakener, roster, arc),
    }
  }
  for (const id of candidate.awakenerIds) {
    if (assignmentById[id]) composition.push(assignmentById[id])
  }

  // Pick this team's posse. In D-Tide every posse is locked to a single team
  // for the whole season, so when a shared `usedPosseIds` set is threaded we
  // surface the best posse not already claimed and reserve it; without it
  // (normal single-team recommendations) the full ranked list stands.
  let posseRecommendations = recommendPosses(
    candidate.awakenerIds,
    awakeners,
    roster,
    posses
  )
  if (usedPosseIds) {
    const free = posseRecommendations.filter((p) => !usedPosseIds.has(p.posseId))
    const taken = posseRecommendations.filter((p) => usedPosseIds.has(p.posseId))
    posseRecommendations = [...free, ...taken]
    if (free[0]) usedPosseIds.add(free[0].posseId)
  }

  return {
    rank,
    composition,
    posseRecommendations,
    compositionNote: candidate.metaName
      ? `${candidate.metaName} — ${compositionNote(candidate, awakeners)}`
      : compositionNote(candidate, awakeners),
    coverageGaps: candidate.coverageGaps,
    realmNote: candidate.mixingNote,
    investmentWarnings,
    metaName: candidate.metaName,
    metaSource: candidate.metaSource,
    analysis: analyzeTeam(candidate.awakenerIds, awakeners),
    score: candidate.score,
    scoreBreakdown: candidate.scoreBreakdown,
    usage: candidate.usage,
  }
}

// Assemble a full D-Tide recommendation: rank the 5 teams and thread a single
// usedWheelIds set across all of them so no wheel is assigned twice.
export function buildDtideRecommendation(
  teams: CandidateTeam[],
  roster: UserRoster,
  awakeners: Record<string, EnrichedAwakener>,
  posses?: Record<string, EnrichedPosse>
): TeamRecommendation[] {
  const usedWheelIds = new Set<string>()
  // D-Tide fields all five teams at once, so every wheel must be unique across
  // the lineup, and likewise
  // every posse is locked to one team for the season, so no team may reuse a
  // posse another already runs.
  const usedPosseIds = new Set<string>()
  // Lineup-wide first claim: every unit's owned BiS wheels are reserved
  // before board 1 is geared, so board order can no longer decide who gets
  // their own wheels.
  const reserved = reserveBisWheels(teams, roster, awakeners)
  return teams.map((team, i) =>
    buildTeamRecommendation(
      team, i + 1, roster, awakeners, posses, usedWheelIds, usedPosseIds, reserved
    )
  )
}