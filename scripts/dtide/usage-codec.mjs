/**
 * Helpers shared by the D-Tide build script and its tests.
 *
 * decodeUsage() expands Info.kr's dictionary-encoded per-character snapshot
 * (schemaVersion 2) into plain rows. It is adapted from decodeCompactUsage in
 * Morimens.Info.kr's js/character-usage-model.mjs
 * (https://github.com/Morimenz-kr/Morimens.Info.kr), without the validation
 * the receiving server already did.
 *
 * Because of that, this file is distributed under Morimens.Info.kr's code
 * license, the PolyForm Noncommercial License 1.0.0, not this repository's
 * MIT license: https://polyformproject.org/licenses/noncommercial/1.0.0
 *
 * Required Notice: Copyright 2026 Morimenz-kr and Morimens.Info.kr contributors.
 */

export function decodeUsage(input) {
  if (input?.schemaVersion === 1) return input
  if (input?.schemaVersion !== 2) throw new Error(`Unsupported usage schema ${input?.schemaVersion}`)
  const { characters, wheels, sets, attributes } = input
  const stat = ([a, value]) => ({ id: attributes[a][0], label: attributes[a][1], unit: attributes[a][2], value })
  const members = input.members.map(([c, enlightenment, borrowed, w, cov]) => ({
    characterId: characters[c],
    enlightenment,
    borrowed,
    wheels: w === null ? null : w.map(([i, level]) => ({ id: wheels[i], level })),
    covenant:
      cov === null
        ? null
        : {
            completion: cov[0],
            parts: cov[1].map(([s, main, subs], i) => ({ slot: i + 1, setId: sets[s], main: stat(main), subs: subs.map(stat) })),
          },
  }))
  const rows = input.rows.map(([wave, difficulty, count, team]) => ({
    wave,
    difficulty,
    count,
    members: team.map((i) => members[i]).sort((a, b) => a.characterId.localeCompare(b.characterId)),
  }))
  return {
    schemaVersion: 1,
    characterId: input.characterId,
    period: input.period,
    collectedAt: input.collectedAt,
    coverage: input.coverage,
    source: input.source,
    rows,
  }
}

/** Sorted, '|'-joined member IDs: the key for one party. */
export const teamKey = (ids) => [...ids].sort().join('|')

/** FNV-1a, 32-bit. lib/dtide.ts has the same function for the browser. */
export function fnv1a(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

export const SHARDS = 16
export const shardOf = (key) => fnv1a(key) % SHARDS

/** Equipped wheels as one key: '' when none are equipped, null when unknown. */
export function wheelKey(member) {
  if (member.wheels === null) return null
  return member.wheels.map((w) => w.id).sort().join('|')
}

/** Covenant sets as one key, e.g. 'covenant_April:4|covenant_vampire:2'. */
export function covenantKey(member) {
  if (!member.covenant) return null
  const counts = {}
  for (const p of member.covenant.parts) counts[p.setId] = (counts[p.setId] || 0) + 1
  return Object.entries(counts)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([id, n]) => `${id}:${n}`)
    .join('|')
}

/** D-Tide grades are '1'..'7'; anything else (older modes) is skipped. */
export function gradeOf(difficulty) {
  const g = Number(difficulty)
  return Number.isInteger(g) && g >= 1 && g <= 7 ? g : null
}
