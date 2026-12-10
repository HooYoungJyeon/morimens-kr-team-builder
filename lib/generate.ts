/** Generation orchestration.
The single entry point that turns a roster into ranked, fully-geared team
recommendations. It wires the deterministic pipeline end to end: select members
(generateCandidateTeams / solveDtide) → gear them and pick posses (assign.ts).

This is intentionally AI-free. The algorithm makes every decision; any AI layer
added later only narrates the result this returns. Kept as a plain function (no
Next.js dependency) so it is unit-testable and reusable by a route handler or a
server action. **/

import type { UserRoster, TeamRecommendation, CandidateTeam, EnrichedAwakener } from './types'
import { getAwakeners, getPosses, getMetaTeams } from './db'
import {
  generateCandidateTeams,
  buildCandidateTeam,
  getRealmsInTeam,
  type FilterOptions,
} from './filter'
import { buildTeamRecommendation, buildDtideRecommendation } from './assign'
import { getRosterSummary, getAwakenerEntry } from './roster'
import { scoreViability, meetsFloor } from './viability'
import { getUsageStats } from './usage'

/** How many of the most-cleared real parties are offered as known-good comps. */
const USAGE_META_LIMIT = 60

export type GenerateMode = 'single' | 'dtide'

export interface GenerateRequest {
  roster: UserRoster
  // 'single' returns the top-ranked alternative team(s); 'dtide' returns a
  // 5-team lineup with no unit or wheel reused across teams.
  mode?: GenerateMode
  // Single-mode tuning (pinned units, preferred realm, min tier, max results).
  options?: FilterOptions
}

export interface GenerateResult {
  mode: GenerateMode
  teams: TeamRecommendation[]
  meta: {
    ownedAwakeners: number
    ownedWheels: number
    ownedCovenants: number
    unlockedPosses: number
    teamsReturned: number
    generatedAt: string
    warnings: string[]
  }
}

const teamKey = (ids: string[]): string => [...ids].sort().join('|')

/**
 * Curated meta compositions that the player can actually field: every member
 * owned, all pinned units present, and (if set) matching the preferred realm.
 * These are returned ahead of searched teams — a known-good comp beats a
 * heuristic one. A small score bump keeps them on top when merged.
 */
function metaCandidates(
  roster: UserRoster,
  awakeners: Record<string, EnrichedAwakener>,
  options: FilterOptions
): CandidateTeam[] {
  const pins = options.pinnedIds ?? []
  const out: CandidateTeam[] = []
  // Curated comps first, then the most-cleared real parties (국민콤보) when the
  // player has clear statistics on. Same readiness gates apply to both.
  const sources: { name: string; ids: string[]; source?: string }[] = getMetaTeams().teams.map((t) => ({
    name: t.name,
    ids: t.awakenerIds ?? [],
  }))
  if (roster.settings.useUsageStats !== false) {
    const stats = getUsageStats()
    const curated = new Set(sources.map((s) => teamKey(s.ids)))
    stats?.parties
      .filter((p) => p.high > 0)
      .slice(0, USAGE_META_LIMIT)
      .forEach((p, i) => {
        if (curated.has(p.key)) return
        sources.push({ name: `실전 상위 조합 #${i + 1}`, ids: p.ids, source: 'usage' })
      })
  }
  for (const t of sources) {
    const ids = t.ids
    if (ids.length !== 4) continue
    if (!ids.every((id) => awakeners[id] && getAwakenerEntry(roster, id).owned)) continue
    // A curated comp only counts as "known good" when the player has actually
    // built it: every member must meet their comfort floor and score at least
    // Underinvested. Without this gate an owned-but-E0 Tawil (floor E2) rode
    // his meta comps to the top of the list ahead of properly built teams.
    const arc = roster.settings.arcRuleset
    const allReady = ids.every((id) => {
      const entry = getAwakenerEntry(roster, id)
      const floor = awakeners[id].annotation?.viabilityFloor ?? 'E0'
      if (!meetsFloor(entry.enlightenSlot, floor)) return false
      return scoreViability(id, entry, awakeners[id], roster, arc).tier >= 2
    })
    if (!allReady) continue
    if (pins.length && !pins.every((p) => ids.includes(p))) continue
    if (options.preferredRealm) {
      const realms = getRealmsInTeam(ids, awakeners)
      if (!realms.includes(options.preferredRealm)) continue
    }
    const cand = buildCandidateTeam(ids, awakeners, roster)
    cand.metaName = t.name
    if (t.source) cand.metaSource = t.source
    // A curated comp is known-good, but that edge should track how built the
    // team actually is. We scale the bonus by the team's average viability, so a
    // fully-invested meta comp still leads while an owned-but-unleveled one (a
    // barely-built Tawil, say) no longer leapfrogs a well-invested engine team.
    const avgViab =
      ids.reduce((s, id) => {
        const v = scoreViability(id, getAwakenerEntry(roster, id), awakeners[id], roster, arc)
        return s + Math.max(0, Math.min(1, v.score))
      }, 0) / ids.length
    cand.score = Math.round((cand.score + 0.6 * avgViab) * 100) / 100
    out.push(cand)
  }
  out.sort((a, b) => b.score - a.score)
  return out
}

export function generateTeams(req: GenerateRequest): GenerateResult {
  const mode: GenerateMode = req.mode ?? 'single'
  const awakeners = getAwakeners()
  const posses = getPosses()
  const summary = getRosterSummary(req.roster)
  const warnings: string[] = []

  if (summary.ownedAwakeners < 4) {
    warnings.push(
      `Only ${summary.ownedAwakeners} awakeners owned. A team needs at least 4.`
    )
  }

  let teams: TeamRecommendation[] = []

  if (mode === 'dtide') {
    const options = req.options ?? {}
    const excludeKeys = new Set(options.excludeTeamKeys ?? [])

    // Per-board pins: dtidePins[i] locks those units to board i. Sanitize to
    // owned, known units, and drop repeats (a unit can only fight once per
    // D-Tide, so a second board pinning it loses the pin with a warning).
    const rawPins = (options.dtidePins ?? []).slice(0, 5)
    const pinnedByBoard: string[][] = Array.from({ length: 5 }, () => [])
    const pinnedAnywhere = new Set<string>()
    rawPins.forEach((ids, i) => {
      for (const id of ids ?? []) {
        if (!awakeners[id] || !getAwakenerEntry(req.roster, id).owned) continue
        if (pinnedAnywhere.has(id)) {
          warnings.push(
            `${awakeners[id].name} is pinned to more than one D-Tide board, so only the first keeps them.`
          )
          continue
        }
        pinnedAnywhere.add(id)
        pinnedByBoard[i].push(id)
      }
    })
    const hasBoardPins = pinnedByBoard.some((p) => p.length > 0)

    // Shared candidate pool for the unpinned boards: meta comps (investment-
    // scaled) merged with engine-built teams, ranked by score. Board pins are
    // excluded from this pool so a pinned unit can't be poached by another team.
    const poolOptions: FilterOptions = {
      ...options,
      pinnedIds: undefined,
      excludeIds: [...(options.excludeIds ?? []), ...pinnedAnywhere],
    }

    const usedIds = new Set<string>(pinnedAnywhere)
    const seen = new Set<string>(excludeKeys)
    const picked: (CandidateTeam | null)[] = Array(5).fill(null)

    // Pass A — solve the pinned boards first (most constrained first), each
    // built around its own pins and excluding every other board's pins.
    const boardOrder = [0, 1, 2, 3, 4].sort(
      (a, b) => pinnedByBoard[b].length - pinnedByBoard[a].length
    )
    for (const bi of boardOrder) {
      const pins = pinnedByBoard[bi]
      if (!pins.length) continue
      const candidates = generateCandidateTeams(req.roster, awakeners, {
        ...options,
        pinnedIds: pins,
        excludeIds: [
          ...(options.excludeIds ?? []),
          ...[...usedIds].filter((id) => !pins.includes(id)),
        ],
        maxResults: 12,
      })
      const best = candidates.find((c) => !seen.has(teamKey(c.awakenerIds)))
      if (!best) {
        warnings.push(
          `Team ${bi + 1}: no valid team fits the pinned characters. Fill this board by hand.`
        )
        continue
      }
      seen.add(teamKey(best.awakenerIds))
      best.awakenerIds.forEach((id) => usedIds.add(id))
      picked[bi] = best
    }

    // Pass B — fill the remaining boards greedily from the ranked pool,
    // best-invested first. If the strict pool (tier 2, full role coverage)
    // runs dry before all five boards are filled, relax in two steps so a
    // newer account that can clear the waves isn't refused a full lineup:
    // first admit underinvested-but-owned units, then drop the DPS+sustain
    // requirement entirely (gaps still show on the card).
    const relaxSteps: { opts: Partial<FilterOptions>; note?: string }[] = [
      { opts: {} },
      {
        opts: { minViabilityTier: 1 },
        note: 'Not enough built characters. Later teams include underleveled units.',
      },
      {
        opts: { minViabilityTier: 1, relaxCoverage: true },
        note: 'Not enough characters. Later teams may have no DPS or sustain. Check each team\'s gaps.',
      },
    ]

    for (const step of relaxSteps) {
      if (!picked.some((p) => p === null)) break
      let filledThisStep = false
      for (let bi = 0; bi < 5; bi++) {
        if (picked[bi]) continue
        // The pool must exclude every unit already fielded — ranking a global
        // pool and skipping overlaps starves once used units dominate the top
        // slice, since candidate lists are score-sorted and capped.
        const excludeIds = [...(poolOptions.excludeIds ?? []), ...usedIds]
        const metaCands = (options.offMeta || step.opts.relaxCoverage
          ? []
          : metaCandidates(req.roster, awakeners, poolOptions)
        ).filter((c) => !c.awakenerIds.some((id) => usedIds.has(id)))
        const searchCands = generateCandidateTeams(req.roster, awakeners, {
          ...poolOptions,
          ...step.opts,
          excludeIds,
          // Deep enough that the tier-aware band can reach comps built around
          // less-invested notables — at 12 an owned Castor+Pollux pair never
          // even entered the per-board pool.
          maxResults: 24,
        })
        const ranked = [...metaCands, ...searchCands].sort((a, b) => b.score - a.score)
        const eligible = ranked.filter((c) => !seen.has(teamKey(c.awakenerIds)))
        // Same band logic as single mode: among near-equal candidates, prefer
        // the team fielding the strongest character not yet on any board. Pure
        // greedy was benching an owned A-tier pair (Castor+Pollux) for the
        // whole lineup while a stretch comp took the last board.
        const TIER_W: Record<string, number> = { S: 2, A: 1.5, B: 1, C: 0.75 }
        const tierW = (id: string) =>
          TIER_W[awakeners[id]?.annotation?.tier ?? ''] ?? 1
        // A comp that fields BOTH halves of a keyPairing beats a near-equal
        // comp that consumes one half and strands the other on the bench —
        // splitting Castor away from Pollux on board 1 left Pollux unfieldable
        // for the whole lineup. Pairs are weighted by the investment of their
        // weaker half, so an E2+E2 duo outranks the same anchor's E0 pairing.
        const ENL_RANK: Record<string, number> = {
          E0: 0, E1: 1, E2: 2, E3: 3, OE: 4, OverExalt: 4, AA: 5, AbsoluteAxiom: 5,
        }
        const intactPairs = (c: CandidateTeam): number => {
          let weight = 0
          for (const id of c.awakenerIds) {
            for (const p of awakeners[id]?.annotation?.keyPairings ?? []) {
              if (!c.awakenerIds.includes(p.partnerId)) continue
              const ra = ENL_RANK[getAwakenerEntry(req.roster, id).enlightenSlot] ?? 0
              const rb = ENL_RANK[getAwakenerEntry(req.roster, p.partnerId).enlightenSlot] ?? 0
              weight += 1 + Math.min(ra, rb)
            }
          }
          return weight
        }
        let best: CandidateTeam | undefined
        if (eligible.length) {
          const topScore = eligible[0].score
          let bestPairs = -1
          let bestTop = -1
          for (const c of eligible) {
            if (c.score < topScore - 0.15) break // ranked desc — past the band
            const pairs = intactPairs(c)
            const top = Math.max(...c.awakenerIds.map(tierW))
            if (pairs > bestPairs || (pairs === bestPairs && top > bestTop)) {
              best = c
              bestPairs = pairs
              bestTop = top
            }
          }
        }
        if (!best) break
        seen.add(teamKey(best.awakenerIds))
        best.awakenerIds.forEach((id) => usedIds.add(id))
        picked[bi] = best
        filledThisStep = true
      }
      if (filledThisStep && step.note) warnings.push(step.note)
    }

    // Repair pass — greedy can strand the last board by consuming units a
    // better partition needed (e.g. two Chaos splashes on one team, leaving
    // four leftovers spanning three realms). If a board is still empty, un-pick
    // the most recently filled unpinned board and search that small combined
    // pool for TWO disjoint valid teams. Bounded: one level of backtracking,
    // pool is at most 8-12 units, and the result is deterministic.
    if (picked.some((p) => p === null)) {
      const emptyIdx = picked.findIndex((p) => p === null)
      // Last unpinned board, searched from the back.
      let donorIdx = -1
      for (let bi = 4; bi >= 0; bi--) {
        if (picked[bi] && pinnedByBoard[bi].length === 0) {
          donorIdx = bi
          break
        }
      }
      if (emptyIdx !== -1 && donorIdx !== -1) {
        const donor = picked[donorIdx]!
        donor.awakenerIds.forEach((id) => usedIds.delete(id))
        const pairPool = generateCandidateTeams(req.roster, awakeners, {
          ...poolOptions,
          minViabilityTier: 1,
          relaxCoverage: true,
          excludeIds: [...(poolOptions.excludeIds ?? []), ...usedIds],
          maxResults: 40,
        })
        let repaired = false
        outer: for (const c1 of pairPool) {
          if (seen.has(teamKey(c1.awakenerIds)) && teamKey(c1.awakenerIds) !== teamKey(donor.awakenerIds)) continue
          const c1Set = new Set(c1.awakenerIds)
          for (const c2 of pairPool) {
            if (c2 === c1) continue
            if (c2.awakenerIds.some((id) => c1Set.has(id))) continue
            picked[donorIdx] = c1
            picked[emptyIdx] = c2
            seen.add(teamKey(c1.awakenerIds))
            seen.add(teamKey(c2.awakenerIds))
            c1.awakenerIds.forEach((id) => usedIds.add(id))
            c2.awakenerIds.forEach((id) => usedIds.add(id))
            repaired = true
            break outer
          }
        }
        if (!repaired) {
          // Put the donor back — the greedy result stands.
          donor.awakenerIds.forEach((id) => usedIds.add(id))
        }
      }
    }

    const finalTeams = picked.filter((p): p is CandidateTeam => !!p)
    // Warn on CONTENT, not code path: tier bonuses can admit below-floor
    // units through the strict pass, so keying the warning off the
    // relaxation steps alone stopped firing even when stretch units were
    // fielded.
    const stretchNames = [
      ...new Set(
        finalTeams
          .flatMap((t) => t.awakenerIds)
          .filter((id) => {
            const floor = awakeners[id]?.annotation?.viabilityFloor ?? 'E0'
            return !meetsFloor(getAwakenerEntry(req.roster, id).enlightenSlot, floor)
          })
          .map((id) => awakeners[id].name)
      ),
    ]
    if (stretchNames.length) {
      warnings.push(
        `Below minimum investment: ${stretchNames.join(', ')}.`
      )
    }
    if (finalTeams.length) {
      if (finalTeams.length < 5) {
        warnings.push(
          `Only ${finalTeams.length}/5 D-Tide teams could be formed from the owned roster.`
        )
      }
      // Preserve board order for pinned boards: teams are emitted in picked
      // order so the client maps team i to board i. Unfillable boards are
      // skipped; the client leaves those boards untouched.
      teams = buildDtideRecommendation(finalTeams, req.roster, awakeners, posses)
      if (hasBoardPins) {
        // Re-tag ranks with their true board numbers so the UI maps correctly.
        let ti = 0
        for (let bi = 0; bi < 5; bi++) {
          if (!picked[bi]) continue
          teams[ti].rank = bi + 1
          ti++
        }
      }
    } else {
      warnings.push('Could not assemble a D-Tide lineup from the owned roster.')
    }
  } else {
    const options = req.options ?? {}
    const maxResults = options.maxResults ?? 6
    const excludeKeys = new Set(options.excludeTeamKeys ?? [])
    const metaCands = options.offMeta
      ? [] // curated comps skipped entirely in off-meta mode
      : metaCandidates(req.roster, awakeners, options)
    // Pull a generous slice so the novelty-preferring reserve below can reach
    // synergy-dense comps that tie-break just under the top cluster. A unit like
    // Saya, whose ideal poison comp scores a hundredth below the densest Ultra
    // teams, otherwise sits outside a shallow slice and never gets considered
    // despite being a distinct, guide-sanctioned team worth showing.
    const searchCands = generateCandidateTeams(req.roster, awakeners, {
      ...options,
      // A deep bench, not a display list: only six teams are shown, and the
      // rest are what "Generate" rotates through. Thirty candidates could not
      // cover a full roster four units at a time, so late presses recycled the
      // same faces.
      maxResults: Math.max(options.maxResults ?? 0, 80),
    })

    // In off-meta mode the engine may still rebuild a curated composition from
    // scratch (it is, after all, a good team) — drop those exact comps too so
    // the mode actually shows something different.
    const metaKeys = options.offMeta
      ? new Set(
          getMetaTeams().teams
            .filter((t) => (t.awakenerIds ?? []).length === 4)
            .map((t) => teamKey(t.awakenerIds))
        )
      : new Set<string>()

    // Built first, meta second. Pool every candidate — curated and engine-built
    // alike — and rank by score, which is dominated by how invested the team's
    // units are; curated comps carry only a small, investment-scaled bonus. So a
    // well-built engine team outranks an underbuilt meta comp, and a carry's
    // curated teams surface only when the player has actually built them.
    //
    // Among teams within a small score band of the best remaining one, we prefer
    // the one introducing units not yet on screen. This is a tiebreak, not an
    // override: a clearly better-built team always wins, but a cluster of nearly
    // identical scores (a full E0 roster, say) gets variety instead of six
    // near-duplicate comps, so niche carries like Vortice still appear.
    const NOVELTY_BAND = 0.15
    const ranked = [...metaCands, ...searchCands]
      .filter((c) => !metaKeys.has(teamKey(c.awakenerIds)))
      .sort((a, b) => b.score - a.score)

    const pickFrom = (skipKeys: Set<string>): CandidateTeam[] => {
      const seen = new Set<string>(skipKeys)
      const usedUnits = new Set<string>()
      const appearances = new Map<string, number>()
      // No unit may headline more than 2 of the returned teams (pins exempt).
      // Curated bonuses can push near-duplicate comps into separate novelty
      // bands — without this cap one well-connected character (Castor, say)
      // occupied half the batch while distinct carries never surfaced.
      const MAX_APPEARANCES = 2
      const pinnedSet = new Set(options.pinnedIds ?? [])
      const overexposed = (c: CandidateTeam): boolean =>
        c.awakenerIds.some(
          (id) => !pinnedSet.has(id) && (appearances.get(id) ?? 0) >= MAX_APPEARANCES
        )
      const out: CandidateTeam[] = []
      while (out.length < maxResults) {
        let remaining = ranked.filter(
          (c) => !seen.has(teamKey(c.awakenerIds)) && !overexposed(c)
        )
        if (!remaining.length) {
          // Every candidate is either shown or overexposed — allow repeats
          // rather than returning fewer teams than asked.
          remaining = ranked.filter((c) => !seen.has(teamKey(c.awakenerIds)))
        }
        if (!remaining.length) break
        const topScore = remaining[0].score
        // Within the band, prefer the comp introducing the strongest not-yet-
        // shown character, then the most fresh faces. Counting faces alone let
        // batches of fresh B-tier units perpetually outbid a single unseen
        // S-tier carry — Vortice could stay invisible for many rotations while
        // weaker units cycled through.
        const TIER_W: Record<string, number> = { S: 2, A: 1.5, B: 1, C: 0.75 }
        const tierW = (id: string) =>
          TIER_W[awakeners[id]?.annotation?.tier ?? ''] ?? 1
        let best = remaining[0]
        let bestTop = -1
        let bestNovel = -1
        for (const c of remaining) {
          if (c.score < topScore - NOVELTY_BAND) break // ranked desc — past the band
          const unseen = c.awakenerIds.filter((id) => !usedUnits.has(id))
          const top = unseen.length ? Math.max(...unseen.map(tierW)) : 0
          if (top > bestTop || (top === bestTop && unseen.length > bestNovel)) {
            best = c
            bestTop = top
            bestNovel = unseen.length
          }
        }
        seen.add(teamKey(best.awakenerIds))
        best.awakenerIds.forEach((id) => {
          usedUnits.add(id)
          appearances.set(id, (appearances.get(id) ?? 0) + 1)
        })
        out.push(best)
      }
      return out
    }

    // First try honouring the rotation (skip compositions already shown this
    // session). If that exhausts every distinct team, start the cycle over so
    // "Generate" never comes back empty-handed.
    let picked = pickFrom(excludeKeys)
    if (!picked.length && excludeKeys.size) {
      picked = pickFrom(new Set())
      if (picked.length) {
        warnings.push('All teams shown. Starting from the first again.')
      }
    }

    if (picked.length) {
      // Each team gets its own wheel pool. These are alternatives to choose
      // between, not a lineup fielded at once, so there is nothing to
      // deconflict: sharing one set across them meant team 6 was geared out of
      // whatever the first five left behind, which is a worse suggestion for no
      // reason. Only D-Tide fields several teams simultaneously and therefore
      // needs them disjoint — see the sequential threading in that branch.
      //
      // (Wheel uniqueness *within* a team is enforced inside assignWheels, and
      // that is the constraint the game actually imposes.)
      teams = picked.map((candidate, i) =>
        buildTeamRecommendation(candidate, i + 1, req.roster, awakeners, posses, new Set())
      )
    } else {
      warnings.push(
        'No valid team could be formed. Try lowering the minimum tier, ' +
          'unpinning units, or widening the realm filter.'
      )
    }
  }

  return {
    mode,
    teams,
    meta: {
      ...summary,
      teamsReturned: teams.length,
      generatedAt: new Date().toISOString(),
      warnings,
    },
  }
}

/** Stable identity for a composition, used by the client to rotate results. */
export function compositionKey(awakenerIds: string[]): string {
  return teamKey(awakenerIds)
}
