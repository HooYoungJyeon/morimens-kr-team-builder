import { describe, it, expect } from 'vitest'
import { getAwakeners } from '@/lib/db'

// The detail modal labels Over-Exalt as firing at twice the Exalt's Aliemus
// cost. That only holds if every unit with an Over-Exalt has a numeric Exalt
// cost to read; otherwise the label would fall back to 200.
describe('Over-Exalt Aliemus cost', () => {
  const awk = Object.values(getAwakeners())

  it('every unit with an Over-Exalt has a numeric Exalt cost', () => {
    const missing = awk
      .filter((a) => a.skills.some((s) => s.slot === 'OverExalt'))
      .filter((a) => {
        const cost = Number(a.skills.find((s) => s.slot === 'Exalt')?.cost)
        return !Number.isFinite(cost) || cost <= 0
      })
      .map((a) => a.name)
    expect(missing).toEqual([])
  })

  it('150-base units read 300 for Over-Exalt, not 200', () => {
    const godking = awk.find((a) => a.name === 'Tulu: Godking')!
    const exalt = Number(godking.skills.find((s) => s.slot === 'Exalt')?.cost)
    expect(exalt * 2).toBe(300)
  })
})
