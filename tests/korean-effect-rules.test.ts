import { describe, it, expect } from 'vitest'
import { deriveWheelPurposes } from '@/lib/wheel-fit'
import { isTeamUniqueCovenant } from '@/lib/assign'
import { getWheels } from '@/lib/db'

/* ---------------------------------------------------------------------------
   Effect rules read the Korean text from Morimens.Info.kr first, because it is
   refreshed daily while the English text is a frozen snapshot. English is the
   fallback for a record with no Korean text.
--------------------------------------------------------------------------- */

const base = { id: 'wheel-test', mainstatKey: 'ATK' as const }

describe('Korean wheel effect rules', () => {
  it('does not read Exalt ("광기 폭발") as Aliemus gain', () => {
    const p = deriveWheelPurposes({
      ...base,
      descriptionKo: '팀 유일: 장비자가 광기 폭발을 사용한 후, 장비자의 방어력 25%만큼의 방어막을 획득한다.',
    })
    expect(p.has('shield')).toBe(true)
    expect(p.has('aliemus')).toBe(false)
  })

  it('reads Aliemus gain, card draw and heals from Korean wording', () => {
    const p = deriveWheelPurposes({
      ...base,
      descriptionKo: '턴 종료 시 장비자는 5 광기를 얻는다. 명령 카드를 1장 뽑는다. 잃은 HP의 5%를 회복한다.',
    })
    expect([...p].sort()).toEqual(['aliemus', 'card_economy', 'heal'])
  })

  it('does not count shuffling a card into the draw pile as card economy', () => {
    const p = deriveWheelPurposes({
      ...base,
      descriptionKo: "탐색 시작 시, '은열쇠 새벽빛' 1장을 드로우 덱에 섞는다.",
    })
    expect(p.has('card_economy')).toBe(false)
  })

  it('falls back to the English text when there is no Korean text', () => {
    const p = deriveWheelPurposes({ ...base, descriptionTemplate: 'Gain 20 Aliemus at the end of the turn.' })
    expect(p.has('aliemus')).toBe(true)
  })

  it('has Korean text for every committed wheel', () => {
    for (const w of Object.values(getWheels())) expect((w as { descriptionKo?: string }).descriptionKo).toBeTruthy()
  })
})

describe('Korean Team Unique covenants', () => {
  it('reads "파티 유일" and "팀 유일" from the 6-piece text', () => {
    // Lunawright, Doom Recurring, Mare Cogitans: their English text wraps the
    // keyword in braces ("{Team Unique}."), which the English rule missed.
    for (const id of ['covenant-0022', 'covenant-0023', 'covenant-0024']) {
      expect(isTeamUniqueCovenant(id)).toBe(true)
    }
    expect(isTeamUniqueCovenant('covenant-0013')).toBe(true)
    expect(isTeamUniqueCovenant('covenant-0006')).toBe(false)
  })
})
