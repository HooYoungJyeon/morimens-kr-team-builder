import { fromTotal } from './enlighten'
import { DEFAULT_AWAKENER_ENTRY, STARTER_AWAKENER_IDS } from './roster'
import type { UserRoster } from './types'

/* ---------------------------------------------------------------------------
   Import a SKeyDB collection file.

   SKeyDB's Collection page has a "Save to File" button that downloads the
   player's collection as JSON:

     { version: 2, updatedAt, payload: {
         ownedAwakeners: { "awakener-0001": 3, … },   // dupes past the first copy
         awakenerLevels: { "awakener-0001": 60, … },  // character level 1–90
         ownedWheels:    { "wheel-0001": 0, … },      // dupes past the first copy
         ownedPosses:    { "posse-0001": 0, … },
         displayUnowned: boolean } }

   A key that is present means owned, and its number is the dupe count from 0
   to 15: 0 is E0, 1–3 are E1–E3, 4–15 are +1 to +12. A missing key means not
   owned. SKeyDB writes its public ids, which are the same ids this app uses,
   so nothing has to be matched by name.

   The file only knows ownership, dupes, levels and posses. Skill and talent
   levels, covenants and keeper level stay as they are in the app.
--------------------------------------------------------------------------- */

export const SKEYDB_COLLECTION_VERSION = 2

export interface SkeydbCollection {
  ownedAwakeners: Record<string, number>
  awakenerLevels: Record<string, number>
  ownedWheels: Record<string, number>
  ownedPosses: Record<string, number>
}

export type ParseSkeydbResult =
  | { ok: true; collection: SkeydbCollection }
  | { ok: false; error: 'invalid_json' | 'not_skeydb' | 'unsupported_version' }

export interface SkeydbImportSummary {
  awakeners: number
  wheels: number
  posses: number
  /** Ids in the file this app does not know yet (content newer than our data). */
  unknownIds: string[]
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)

function numberMap(v: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!isRecord(v)) return out
  for (const [k, n] of Object.entries(v)) {
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0) out[k] = Math.floor(n)
    else if (n === true) out[k] = 0
  }
  return out
}

/** Reads the text of a SKeyDB "Save to File" download. */
export function parseSkeydbCollection(raw: string): ParseSkeydbResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'invalid_json' }
  }
  if (!isRecord(parsed) || !isRecord(parsed.payload)) return { ok: false, error: 'not_skeydb' }
  const p = parsed.payload
  if (!isRecord(p.ownedAwakeners) && !isRecord(p.ownedWheels)) return { ok: false, error: 'not_skeydb' }
  if (parsed.version !== SKEYDB_COLLECTION_VERSION) return { ok: false, error: 'unsupported_version' }
  return {
    ok: true,
    collection: {
      ownedAwakeners: numberMap(p.ownedAwakeners),
      awakenerLevels: numberMap(p.awakenerLevels),
      ownedWheels: numberMap(p.ownedWheels),
      ownedPosses: numberMap(p.ownedPosses),
    },
  }
}

/**
 * Applies a SKeyDB collection to a roster. Ownership of every awakener, wheel
 * and posse this app knows follows the file; dupe levels and character levels
 * come from it too. Free starters stay owned even if the file leaves them out,
 * since every account has them.
 */
export function applySkeydbCollection(
  roster: UserRoster,
  collection: SkeydbCollection,
  known: { awakenerIds: string[]; wheelIds: string[]; posseIds: string[] }
): { roster: UserRoster; summary: SkeydbImportSummary } {
  const knownAwakeners = new Set(known.awakenerIds)
  const knownWheels = new Set(known.wheelIds)
  const knownPosses = new Set(known.posseIds)
  const unknownIds = [
    ...Object.keys(collection.ownedAwakeners).filter((id) => !knownAwakeners.has(id)),
    ...Object.keys(collection.ownedWheels).filter((id) => !knownWheels.has(id)),
    ...Object.keys(collection.ownedPosses).filter((id) => !knownPosses.has(id)),
  ].sort()

  const awakeners = { ...roster.awakeners }
  let awakenerCount = 0
  for (const id of known.awakenerIds) {
    const dupes = collection.ownedAwakeners[id]
    const current = awakeners[id] ?? { ...DEFAULT_AWAKENER_ENTRY }
    if (dupes === undefined) {
      if ((STARTER_AWAKENER_IDS as readonly string[]).includes(id)) continue
      if (awakeners[id]) awakeners[id] = { ...current, owned: false }
      continue
    }
    const { slot, copies } = fromTotal(Math.min(dupes, 15) + 1)
    const level = collection.awakenerLevels[id]
    awakeners[id] = {
      ...current,
      owned: true,
      enlightenSlot: slot,
      enlightenCopies: copies,
      characterLevel: level ? Math.max(1, Math.min(90, level)) : current.characterLevel,
    }
    awakenerCount++
  }

  const wheels = { ...roster.wheels }
  let wheelCount = 0
  for (const id of known.wheelIds) {
    const dupes = collection.ownedWheels[id]
    if (dupes === undefined) {
      if (wheels[id]) wheels[id] = { ...wheels[id], owned: false }
      continue
    }
    const d = Math.min(dupes, 15)
    wheels[id] = { owned: true, starLevel: Math.min(d, 3), stackLevel: Math.max(0, d - 3) }
    wheelCount++
  }

  const posses = { ...roster.posses }
  let posseCount = 0
  for (const id of known.posseIds) {
    const owned = collection.ownedPosses[id] !== undefined
    if (owned) posseCount++
    if (owned || posses[id]) posses[id] = { ...posses[id], unlocked: owned }
  }

  return {
    roster: { ...roster, awakeners, wheels, posses, lastUpdated: new Date().toISOString() },
    summary: { awakeners: awakenerCount, wheels: wheelCount, posses: posseCount, unknownIds },
  }
}
