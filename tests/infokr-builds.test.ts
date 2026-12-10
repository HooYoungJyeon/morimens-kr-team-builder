import { describe, it, expect } from 'vitest'
import { assignWheels, pickInfoKrVariant } from '@/lib/assign'
import { getAwakeners } from '@/lib/db'
import { buildFromSettings } from '../scripts/build-db.mjs'
import { fullRoster } from './helpers'

/* ---------------------------------------------------------------------------
   Info.kr's recommended settings (hand-curated from Korean community guides)
   rank wheels ahead of the Mythag BiS tables. Checked against season-75 D-Tide
   clears before switching: see docs/kr/character-db.md.
--------------------------------------------------------------------------- */

const awk = getAwakeners()
const byKo = (ko: string) => Object.values(awk).find((a) => a.nameKo === ko)!

describe('Info.kr settings in the build shape', () => {
  const settings = [
    {
      settingName: '범용',
      myeongryun_ssr: { main_id: 'ssr_a', substitutes: ['ssr_b'] },
      myeongryun_sr: { main_id: 'ssr_c', substitutes: ['sr_d', 'sr_e'] },
      covenant: { main_id: 'cov_a', substitutes: [] },
    },
  ]
  const id = (x: string) => `w-${x}`
  const b = buildFromSettings('a-1', settings, id, (x: string) => `c-${x}`, (w: string) => w.startsWith('w-ssr'))!

  it('tiers each wheel by its own rarity, not by the guide slot', () => {
    // ssr_c sits in the guide's SR slot but is an SSR wheel.
    expect(b.builds[0].recommendedWheels).toEqual([
      { wheelIds: ['w-ssr_a'], tier: 'BIS_SSR' },
      { wheelIds: ['w-ssr_b'], tier: 'ALT_SSR', substitute: true },
      { wheelIds: ['w-ssr_c'], tier: 'BIS_SSR' },
      { wheelIds: ['w-sr_d', 'w-sr_e'], tier: 'GOOD', substitute: true },
    ])
    expect(b.builds[0].recommendedCovenantIds).toEqual(['c-cov_a'])
  })
})

describe('Info.kr-first wheel picks', () => {
  it("puts the guide's main wheel ahead of the BiS one", () => {
    // Pickman: Info.kr names 사실주의 역설 (worn in 41% of his season-75 clears);
    // the Sub DPS BiS row names another SSR first.
    const pickman = byKo('픽맨')
    const out = assignWheels(pickman, fullRoster(), new Set(), 'sub_dps')
    expect(out[0].wheelId).toBe('wheel-0012')
  })

  it("leaves another character's signature wheel out of the Info.kr picks", () => {
    // Miriam's guide names Murphy's 어둠 속의 안식 and Winkle's 끝나지 않는 계산;
    // her clears wear her own 신앙의 힘 (36%), which is also BiS.
    const miriam = byKo('미리암')
    const out = assignWheels(miriam, fullRoster(), new Set(), 'aliemus_battery')
    expect(out[0].wheelId).toBe('wheel-0056')
    expect(out.map((w) => w.wheelId)).not.toContain('wheel-0131')
  })

  it('picks the Info.kr setting that fits the role', () => {
    const murphy = byKo('탄망 · 머피')
    expect(pickInfoKrVariant(murphy, 'main_dps')?.label).toBe('딜러')
    expect(pickInfoKrVariant(murphy, 'keyflare_support')?.label).toBe('서포터')
  })
})
