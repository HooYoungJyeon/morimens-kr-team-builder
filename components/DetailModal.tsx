"use client";

import type { ExternalLinks } from "@/lib/external-links";
import { useEffect, useState, type ChangeEvent, type MouseEvent, type ReactNode } from "react";
import { useRosterStore } from "@/lib/store";
import { covenantCopies, canBindCovenants, COVENANT_BINDING_LEVEL, rankCopiesFor } from "@/lib/roster";
import { SUBSTAT_LABEL, substatFit, hasRecordedSubstats, type SubstatKey } from "@/lib/substats";
import { BIS_TIER_LABEL } from "@/lib/bis-client";
import type { EnlightenSlot, SkillSlot, Realm, DescriptionArg, SkeySkillUpgrade, CovenantEntry } from "@/lib/types";
import { RealmSigil, REALM_COLOR } from "./realm";
import { ScaledText, maxScalingIndex, applySkillUpgrades, type StatResolver } from "@/lib/template";
import { resolvePrimaryStat, gnosticBonusLevels, wheelMainStat } from "@/lib/stats";
import {
  ENLIGHTEN_MILESTONES,
  ENLIGHTEN_MAX,
  ENLIGHTEN_MIN,
  toTotal,
  fromTotal,
  isSlotUnlocked,
  plusCount,
  trackLabel,
  copiesForSlot,
} from "@/lib/enlighten";

/* ---------------------------------------------------------------------------
   Detail modal — open up and customize / view any entity.

   The grid only knows names; the rich, scaling effect text is fetched on open
   from /api/detail. Everything the player can invest in (enlighten track,
   character + skill + talent levels, wheel star/stack, covenant pieces) is
   edited here, and every description re-renders at the chosen investment level.
--------------------------------------------------------------------------- */

export type DetailTarget =
  | {
      kind: "awakener";
      id: string;
      name: string;
      realm: Realm;
      rarity: string;
      isDivineRealm?: boolean;
      isLemurian?: boolean;
    }
  | { kind: "wheel"; id: string; name: string; realm: string; rarity: string }
  | { kind: "covenant"; id: string; name: string }
  | { kind: "posse"; id: string; name: string; realm: string; hasCharacterBonus?: boolean };

const SKILLS: { slot: SkillSlot; label: string }[] = [
  { slot: "Strike", label: "Strike" },
  { slot: "Defense", label: "Defense" },
  { slot: "Skill1", label: "Skill 1" },
  { slot: "Skill2", label: "Skill 2" },
  { slot: "Rouse", label: "Rouse" },
  { slot: "Exalt", label: "Exalt" },
];
const SKILL_LABEL: Record<string, string> = Object.fromEntries(
  SKILLS.map((s) => [s.slot, s.label])
);

// The eight covenant substat categories (mirrors the in-game Attributes panel).
const COVENANT_SUBSTATS: { key: string; label: string; suffix?: string }[] = [
  { key: "CRIT_RATE", label: "Crit Rate", suffix: "%" },
  { key: "CRIT_DMG", label: "Crit DMG", suffix: "%" },
  { key: "DMG_AMP", label: "DMG Amplification", suffix: "%" },
  { key: "DEATH_RESISTANCE", label: "Death Resistance", suffix: "%" },
  { key: "REALM_MASTERY", label: "Realm Mastery" },
  { key: "SIGIL_YIELD", label: "Sigil Yield", suffix: "%" },
  { key: "ALIEMUS_REGEN", label: "Aliemus Regen Lv" },
  { key: "KEYFLARE_REGEN", label: "Keyflare Regen Lv" },
];

const ASSET_DIR: Record<DetailTarget["kind"], string> = {
  awakener: "portraits",
  wheel: "wheels",
  covenant: "covenants",
  posse: "posses",
};

const MAINSTAT_LABEL: Record<string, string> = {
  CRIT_RATE: "Crit Rate",
  CRIT_DMG: "Crit DMG",
  DMG_AMP: "DMG Amplification",
  ALIEMUS_REGEN: "Aliemus Regen",
  KEYFLARE_REGEN: "Keyflare Regen",
  REALM_MASTERY: "Realm Mastery",
  DEATH_RESISTANCE: "Death Resistance",
  SIGIL_YIELD: "Sigil Yield",
};

/* ---- detail payload shapes (mirrors /api/detail) ------------------------- */

interface EffectBlock {
  id?: string;
  name?: string;
  slot?: string;
  cost?: number | null;
  descriptionTemplate: string;
  descriptionArgs: Record<string, DescriptionArg>;
  upgrades?: SkeySkillUpgrade[];
}
interface BisVariant {
  variant: string;
  wheels: { tier: string; wheelId: string; wheelName: string }[];
  covenants: { covenantId: string; covenantName: string }[];
  preferredStats: string[];
  /** Ordered covenant substat keys for this variant. */
  substats?: string[];
}
interface AwakenerDetail {
  kind: "awakener";
  type?: string;
  faction?: string;
  annotationNotes?: string | null;
  teamRoles?: string[];
  enlightens: (EffectBlock & { slot: EnlightenSlot })[];
  skills: (EffectBlock & { slot: SkillSlot })[];
  talents: (EffectBlock & { family: string; maxLevel: number; defaultMaxed: boolean })[];
  primaryScalingBase?: number | null;
  statScaling?: { CON: number; ATK: number; DEF: number } | null;
  baseStatsLv1?: { CON: number; ATK: number; DEF: number } | null;
  viabilityFloor?: EnlightenSlot;
  enlightenBreakpoints?: EnlightenSlot[];
  tier?: string | null;
  bisVariants?: BisVariant[];
}
interface WheelDetail {
  kind: "wheel";
  mainstatKey: string;
  ownerAwakenerName?: string | null;
  isMythic: boolean;
  isNWheel: boolean;
  hasCombatEffect: boolean;
  descriptionTemplate: string;
  descriptionArgs: Record<string, DescriptionArg>;
  lore?: string | null;
  bisFor?: { awakenerId: string; awakenerName: string; variant: string; tier: string }[];
  starFloor?: number | null;
  starFloorNote?: string | null;
}
interface CovenantDetail {
  kind: "covenant";
  substatWants?: { awakenerId: string; awakenerName: string; variant: string; substats: string[] }[];
  bindTargets?: { id: string; name: string }[];
  acquisitionSource?: string | null;
  lore?: string | null;
  setEffects: { set: number; descriptionTemplate: string; descriptionArgs: Record<string, DescriptionArg> }[];
}
interface PosseDetail {
  kind: "posse";
  acquisitionSource?: string | null;
  lore?: string | null;
  hasCharacterBonus: boolean;
  characterBonusFor?: string | null;
  descriptionTemplate: string;
  descriptionArgs: Record<string, DescriptionArg>;
}
type Detail = (AwakenerDetail | WheelDetail | CovenantDetail | PosseDetail) & { links?: ExternalLinks };

/* ---- UI atoms ------------------------------------------------------------ */

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2.5"
    >
      <span className="text-sm text-[var(--text)]">{label}</span>
      <span
        className={`relative h-5 w-9 rounded-full transition ${
          checked ? "bg-[var(--gold)]" : "bg-[var(--panel-2)]"
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
            checked ? "left-[18px]" : "left-0.5"
          }`}
        />
      </span>
    </button>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  suffix,
  onChange,
  locked,
  lockedHint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (v: number) => void;
  locked?: boolean;
  lockedHint?: string;
}) {
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  if (locked) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2 opacity-90">
        <div className="flex items-center justify-between">
          <span className="text-sm text-[var(--text)]">{label}</span>
          <span className="tabular-nums text-xs text-[var(--text-dim)]">
            {value}
            {suffix ?? ""} / {max}
            {suffix ?? ""}
          </span>
        </div>
        {lockedHint && (
          <div className="mt-1 text-[11px] leading-tight text-[var(--text-dim)]">
            {lockedHint}
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-sm text-[var(--text)]">{label}</span>
        <span className="tabular-nums text-xs text-[var(--text-dim)]">
          {value}
          {suffix ?? ""} / {max}
          {suffix ?? ""}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(clamp(value - 1))}
          className="h-7 w-7 shrink-0 rounded border border-[var(--border)] bg-[var(--panel)] text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          −
        </button>
        <input
          type="range"
          min={min}
          max={max}
          value={value}
          onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(clamp(Number(e.target.value)))}
          className="flex-1 accent-[var(--gold)]"
        />
        <button
          onClick={() => onChange(clamp(value + 1))}
          className="h-7 w-7 shrink-0 rounded border border-[var(--border)] bg-[var(--panel)] text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          +
        </button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h4 className="font-title mb-2 text-[12.5px] uppercase tracking-wider text-[var(--text-dim)]">
        {title}
      </h4>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

/* Enlighten track.

   Two things were being asked of one colour here. The milestone labels used
   gold for "you have reached this" while gold elsewhere in the app means
   "recommended", and nothing on the track said which nodes were actually worth
   paying for — that lived only on the roster grid card. So the track now
   separates the two questions: gold answers "where am I", teal answers "what
   should I buy", and the two never share a shape.

   The named nodes also sit at 1/2/3/4/8/16 copies, which crushes E0–E3 into the
   left fifth of a proportional track. The evenly-spaced chip row above fixes
   that and doubles as a tap target on mobile; the slider underneath stays
   proportional because the thumb has to sit at the true copy count. */
function EnlightenTrack({
  total,
  onChange,
  breakpoints = [],
  floor = "E0",
}: {
  total: number;
  onChange: (total: number) => void;
  breakpoints?: EnlightenSlot[];
  floor?: EnlightenSlot;
}) {
  // The slider spans 1..16 (E0..+12). Position 1 is the owned base, so the
  // track is laid out across (MIN..MAX) rather than 0..MAX.
  const span = ENLIGHTEN_MAX - ENLIGHTEN_MIN;
  const pct = (t: number) => ((t - ENLIGHTEN_MIN) / span) * 100;
  const plus = plusCount(total);
  const current = fromTotal(total).slot;
  // A viability floor of E0 is not a recommendation, it is just "owning her is
  // enough", so it would be noise as a marker.
  const wanted = new Set<EnlightenSlot>([
    ...breakpoints,
    ...(floor && floor !== "E0" ? [floor] : []),
  ]);
  const nextTarget = ENLIGHTEN_MILESTONES.find(
    (m) => wanted.has(m.slot) && total < m.copies
  );

  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 pb-3 pt-2">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-sm text-[var(--text)]">Enlightenment</span>
        <span className="tabular-nums text-sm font-semibold text-[var(--gold-bright)]">
          {trackLabel(total)}
          <span className="ml-1.5 text-[12px] font-normal text-[var(--text-dim)]">
            {total} {total === 1 ? "copy" : "copies"}
          </span>
        </span>
      </div>

      {/* Evenly-spaced named nodes. Tapping one jumps the track to it. */}
      <div className="mb-2 grid grid-cols-6 gap-1">
        {ENLIGHTEN_MILESTONES.map((m) => {
          const reached = total >= m.copies;
          const isCurrent = m.slot === current;
          const rec = wanted.has(m.slot);
          return (
            <button
              key={m.slot}
              type="button"
              onClick={() => onChange(m.copies)}
              title={rec ? `${m.full} — recommended breakpoint` : m.full}
              aria-label={rec ? `${m.full}, recommended breakpoint` : m.full}
              aria-pressed={isCurrent}
              className={`relative rounded-md border py-1 text-[12px] font-semibold transition ${
                isCurrent
                  ? "border-[var(--gold)] bg-[var(--gold)] text-[#141a24]"
                  : reached
                    ? "border-[var(--gold)]/45 text-[var(--gold-bright)] hover:border-[var(--gold)]"
                    : "border-[var(--border)] text-[var(--text-dim)] hover:border-[var(--border-bright)]"
              }`}
            >
              {m.label}
              {rec && (
                <span
                  aria-hidden
                  className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-[var(--realm-aequor)] ring-2 ring-[var(--bg-2)]"
                />
              )}
            </button>
          );
        })}
      </div>

      <input
        type="range"
        min={ENLIGHTEN_MIN}
        max={ENLIGHTEN_MAX}
        value={total}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--gold)]"
        aria-label="Copies owned"
      />

      {/* Proportional ticks. Recommended nodes get the teal caret so the slider
          and the chip row tell the same story. */}
      <div className="relative mt-0.5 h-2">
        {ENLIGHTEN_MILESTONES.map((m) => (
          <span
            key={m.slot}
            className={`absolute h-2 w-px -translate-x-1/2 ${
              wanted.has(m.slot)
                ? "bg-[var(--realm-aequor)]"
                : total >= m.copies
                  ? "bg-[var(--gold)]"
                  : "bg-[var(--border-bright)]"
            }`}
            style={{ left: `${pct(m.copies)}%` }}
          />
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[var(--text-dim)]">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[var(--gold)]" />
          where you are
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[var(--realm-aequor)]" />
          worth investing to
        </span>
      </div>

      {nextTarget ? (
        <p className="mt-1.5 text-[12px] text-[var(--realm-aequor)]">
          Next breakpoint: {nextTarget.full} — {nextTarget.copies - total} more{" "}
          {nextTarget.copies - total === 1 ? "copy" : "copies"}.
        </p>
      ) : wanted.size > 0 ? (
        <p className="mt-1.5 text-[12px] text-[var(--text-dim)]">
          Every recorded breakpoint is reached.
        </p>
      ) : (
        <p className="mt-1.5 text-[12px] text-[var(--text-dim)]">
          No breakpoints recorded for this character.
        </p>
      )}

      {plus > 0 && (
        <p className="mt-1.5 text-[12px] text-[var(--text-dim)]">
          {plus >= 4 && plus < 12 && "Over-Exalt active. "}
          {plus >= 12 && "Absolute Axiom active. "}
          {plus} dupe{plus === 1 ? "" : "s"} past Enlighten III.
        </p>
      )}
    </div>
  );
}

/* Small teal pill marking a recommended enlighten node. */
function RecommendedPill({ label = "recommended" }: { label?: string }) {
  return (
    <span className="rounded bg-[var(--realm-aequor)]/15 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--realm-aequor)]">
      {label}
    </span>
  );
}

/* Recommended gear for a character, read straight off db/bis.json.

   This existed only inside generated team cards, so a player opening a
   character to decide what to farm had no way to see it. Owned state comes from
   the roster so the list reads as "you have this / you don't" rather than an
   abstract wishlist. */
/**
 * Which owned characters this copy suits, from the substats recorded on it.
 * One line per character (their best-fitting variant), top three shown.
 */
function CopyFitList({
  totals,
  wants,
}: {
  totals?: Record<string, number>;
  wants: { awakenerId: string; awakenerName: string; variant: string; substats: string[] }[];
}) {
  if (!wants.length) return null;
  if (!hasRecordedSubstats(totals)) {
    return (
      <p className="text-[12px] text-[var(--text-dim)]">
        Record this set&apos;s substats to see which of your characters it fits best.
      </p>
    );
  }
  const best = new Map<string, { name: string; score: number; matched: SubstatKey[] }>();
  for (const w of wants) {
    const fit = substatFit(totals, w.substats);
    const prev = best.get(w.awakenerId);
    if (fit.score > 0 && (!prev || fit.score > prev.score)) {
      best.set(w.awakenerId, { name: w.awakenerName, ...fit });
    }
  }
  const ranked = [...best.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, 3);
  return (
    <div className="space-y-1 border-t border-[var(--border)] pt-2 text-[12.5px]">
      <span className="text-[11px] uppercase tracking-wider text-[var(--text-dim)]">Best fit</span>
      {ranked.length === 0 ? (
        <p className="text-[var(--text-dim)]">
          None of your characters who use this set want these substats.
        </p>
      ) : (
        ranked.map((r) => (
          <div key={r.name} className="flex items-baseline gap-2">
            <span className="text-[var(--text)]">{r.name}</span>
            <span className="truncate text-[var(--text-dim)]">
              {r.matched.map((k) => SUBSTAT_LABEL[k]).join(" · ")}
            </span>
          </div>
        ))
      )}
    </div>
  );
}

/** Numbered substat chips in priority order, or "Any" when nothing is wanted. */
function SubstatPriorityRow({ substats }: { substats: string[] }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[12px]">
      <span className="w-[74px] shrink-0 text-[11px] uppercase tracking-wider text-[var(--text-dim)]">
        Substats
      </span>
      {substats.length === 0 ? (
        <span className="text-[var(--text-dim)]">Any</span>
      ) : (
        substats.map((k, i) => (
          <span
            key={k}
            className="rounded-full border border-[var(--border)] bg-[var(--panel)] px-2 py-0.5 text-[var(--text-muted)]"
          >
            <span className="tabular-nums text-[var(--gold)]">{i + 1}</span>{" "}
            {SUBSTAT_LABEL[k as SubstatKey] ?? k}
          </span>
        ))
      )}
    </div>
  );
}

/**
 * Owned state for a covenant line, naming which duplicate to equip when the
 * player has more than one: the same ranking the team builder uses.
 */
function bestCopyLabel(entry: CovenantEntry | undefined, awakenerId: string, substats: string[]): string {
  if (!entry?.owned) return "not owned";
  const copies = covenantCopies(entry);
  if (copies.length < 2) return "owned";
  const best = rankCopiesFor(entry, awakenerId, substats)[0];
  if (!best) return "owned · all bound";
  return `owned · use Set ${copies.findIndex((c) => c.id === best.id) + 1}`;
}

function BisPanel({
  variants,
  wheels,
  covenants,
  awakenerId,
}: {
  variants: BisVariant[];
  wheels: Record<string, { owned: boolean; starLevel: number; stackLevel: number }>;
  covenants: Record<string, CovenantEntry>;
  awakenerId: string;
}) {
  if (!variants.length) {
    return (
      <p className="rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2 text-[13px] text-[var(--text-dim)]">
        No wheel or covenant recommendations recorded for this character yet.
      </p>
    );
  }

  return (
    <>
      {variants.map((v) => (
        <div
          key={v.variant}
          className="rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2.5"
        >
          <div className="mb-2 flex items-baseline gap-2">
            <span className="font-title text-[12px] uppercase tracking-wider text-[var(--gold-bright)]">
              {v.variant}
            </span>
          </div>

          <SubstatPriorityRow substats={v.substats ?? []} />

          <div className="space-y-1">
            {v.wheels.map((w) => {
              const e = wheels[w.wheelId];
              const owned = !!e?.owned;
              return (
                <div key={`${w.tier}-${w.wheelId}`} className="flex items-center gap-2 text-[13px]">
                  <span className="w-[74px] shrink-0 text-[11px] uppercase tracking-wider text-[var(--realm-aequor)]">
                    {BIS_TIER_LABEL[w.tier] ?? w.tier}
                  </span>
                  <span className={owned ? "text-[var(--text)]" : "text-[var(--text-dim)]"}>
                    {w.wheelName}
                  </span>
                  <span className="ml-auto shrink-0 tabular-nums text-[12px] text-[var(--text-dim)]">
                    {owned ? `${e.starLevel}★ +${e.stackLevel}` : "not owned"}
                  </span>
                </div>
              );
            })}
          </div>

          {v.covenants.length > 0 && (
            <div className="mt-2 border-t border-[var(--border)] pt-2">
              {v.covenants.map((c) => (
                <div key={c.covenantId} className="flex items-center gap-2 text-[13px]">
                  <span className="w-[74px] shrink-0 text-[11px] uppercase tracking-wider text-[var(--text-dim)]">
                    Covenant
                  </span>
                  <span
                    className={
                      covenants[c.covenantId]?.owned
                        ? "text-[var(--text)]"
                        : "text-[var(--text-dim)]"
                    }
                  >
                    {c.covenantName}
                  </span>
                  <span className="ml-auto shrink-0 text-[12px] text-[var(--text-dim)]">
                    {bestCopyLabel(covenants[c.covenantId], awakenerId, v.substats ?? [])}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </>
  );
}

/* Scaling skill card — name, cost, level stepper, live-scaled description. */
function SkillCard({
  block,
  level,
  onLevel,
  resolveStat,
}: {
  block: EffectBlock & { slot: SkillSlot };
  level: number;
  onLevel: (v: number) => void;
  resolveStat?: StatResolver;
}) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-2)] p-2.5">
      <div className="mb-1 flex items-center gap-2">
        <span className="font-title rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-[12px] uppercase tracking-wider text-[var(--text-dim)]">
          {SKILL_LABEL[block.slot] ?? block.slot}
        </span>
        <span className="font-display truncate text-sm font-semibold text-[var(--text)]">
          {block.name}
        </span>
        {typeof block.cost === "number" && block.cost > 0 && (
          <span className="ml-auto shrink-0 rounded bg-[var(--panel)] px-1.5 py-0.5 text-[12px] text-[var(--gold-bright)]">
            Cost {block.cost}
          </span>
        )}
      </div>
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[12px] uppercase tracking-wider text-[var(--text-dim)]">Lv</span>
        <input
          type="range"
          min={1}
          max={6}
          value={level}
          onChange={(e: ChangeEvent<HTMLInputElement>) => onLevel(Number(e.target.value))}
          className="flex-1 accent-[var(--gold)]"
        />
        <span className="tabular-nums text-xs text-[var(--text-muted)]">{level}/6</span>
      </div>
      <ScaledText
        template={block.descriptionTemplate}
        args={block.descriptionArgs}
        index={level - 1}
        resolveStat={resolveStat}
        className="text-[13.5px] leading-relaxed text-[var(--text-muted)]"
      />
    </div>
  );
}

/* ---- main ---------------------------------------------------------------- */

export default function DetailModal({
  target,
  onClose,
}: {
  target: DetailTarget;
  onClose: () => void;
}) {
  const roster = useRosterStore((s) => s.roster);
  const setAwakenerOwned = useRosterStore((s) => s.setAwakenerOwned);
  const setEnlightenLevel = useRosterStore((s) => s.setEnlightenLevel);
  const setCharacterLevel = useRosterStore((s) => s.setCharacterLevel);
  const setSkillLevel = useRosterStore((s) => s.setSkillLevel);
  const setTalentLevel = useRosterStore((s) => s.setTalentLevel);
  const setWheelOwned = useRosterStore((s) => s.setWheelOwned);
  const setWheelStarLevel = useRosterStore((s) => s.setWheelStarLevel);
  const setWheelStackLevel = useRosterStore((s) => s.setWheelStackLevel);
  const setCovenantOwned = useRosterStore((s) => s.setCovenantOwned);
  const setCovenantThreePiece = useRosterStore((s) => s.setCovenantThreePiece);
  const setCovenantSixPiece = useRosterStore((s) => s.setCovenantSixPiece);
  const setCovenantCompletion = useRosterStore((s) => s.setCovenantCompletion);
  const setCovenantSubstat = useRosterStore((s) => s.setCovenantSubstat);
  const addCovenantCopy = useRosterStore((s) => s.addCovenantCopy);
  const removeCovenantCopy = useRosterStore((s) => s.removeCovenantCopy);
  const updateCovenantCopy = useRosterStore((s) => s.updateCovenantCopy);
  const bindCovenantCopy = useRosterStore((s) => s.bindCovenantCopy);
  const setPosseUnlocked = useRosterStore((s) => s.setPosseUnlocked);

  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);

  // Esc to close; lock body scroll while open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // Fetch full effect data on open.
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setDetail(null);
    fetch(`/api/detail?kind=${target.kind}&id=${encodeURIComponent(target.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d && !d.error) setDetail(d as Detail);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [target.kind, target.id]);

  const realm = "realm" in target ? target.realm : undefined;
  const rarity = "rarity" in target ? target.rarity : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div
        className="relative z-10 max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--gold)]/40 bg-[var(--panel)] shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
        onClick={(e: MouseEvent<HTMLDivElement>) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start gap-4 border-b border-[var(--border)] bg-[var(--panel)] p-4">
          <div className="relative h-28 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-2)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/assets/${ASSET_DIR[target.kind]}/${target.id}.webp`}
              alt={target.name}
              className="h-full w-full object-cover object-top"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              {realm && realm !== "NEUTRAL" && <RealmSigil realm={realm} size={18} />}
              <span className="font-title text-[12px] uppercase tracking-wider text-[var(--text-dim)]">
                {target.kind}
                {detail && detail.kind === "awakener" && detail.type
                  ? ` · ${detail.type.toLowerCase()}`
                  : ""}
              </span>
            </div>
            <h3 className="font-display mt-1 text-2xl font-semibold leading-tight text-[var(--text)]">
              {target.name}
            </h3>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {rarity && (
                <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[12px] uppercase tracking-wide text-[var(--text-muted)]">
                  {rarity}
                </span>
              )}
              {realm && realm !== "NEUTRAL" && (
                <span
                  className="rounded px-1.5 py-0.5 text-[12px] uppercase tracking-wide"
                  style={{ color: REALM_COLOR[realm] ?? "var(--text-dim)" }}
                >
                  {realm}
                </span>
              )}
              {target.kind === "awakener" && target.isDivineRealm && (
                <span className="rounded px-1.5 py-0.5 text-[12px] uppercase tracking-wide text-[var(--silver)]">
                  Divine
                </span>
              )}
              {target.kind === "awakener" && target.isLemurian && (
                <span className="rounded px-1.5 py-0.5 text-[12px] uppercase tracking-wide text-[var(--silver)]">
                  Lemurian
                </span>
              )}
              {detail &&
                detail.kind === "awakener" &&
                (detail.teamRoles ?? []).slice(0, 3).map((r) => (
                  <span
                    key={r}
                    className="rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-[12px] text-[var(--text-muted)]"
                  >
                    {r.replace(/_/g, " ")}
                  </span>
                ))}
            </div>
            {(detail?.links?.handbook || detail?.links?.skeydb) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {detail.links.handbook && (
                  <a
                    href={detail.links.handbook}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-md border border-[var(--gold)]/50 px-2 py-0.5 text-[12px] font-semibold text-[var(--gold-bright)] transition hover:bg-[var(--gold)]/10"
                  >
                    Handbook guide ↗
                  </a>
                )}
                {detail.links.skeydb && (
                  <a
                    href={detail.links.skeydb}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-md border border-[var(--border)] px-2 py-0.5 text-[12px] font-semibold text-[var(--text-muted)] transition hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
                  >
                    View on SKeyDB ↗
                  </a>
                )}
              </div>
            )}
          </div>
          <button
            onClick={onClose}
            className="shrink-0 rounded-full border border-[var(--border)] px-2.5 py-1 text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 p-4">
          {loading && (
            <p className="py-6 text-center text-sm text-[var(--text-dim)]">
              Consulting the archives…
            </p>
          )}

          {/* ---- AWAKENER ---- */}
          {target.kind === "awakener" &&
            (() => {
              const e = roster.awakeners[target.id];
              const owned = !!e?.owned;
              const slot = e?.enlightenSlot ?? "E0";
              const copies = e?.enlightenCopies ?? 0;
              const total = toTotal(slot, copies);
              const d = detail && detail.kind === "awakener" ? detail : null;
              const passives = d?.talents.filter((t) => t.family === "passive") ?? [];
              // Resolve ATK/DEF/CON at the character's current level so skill cards
              // can show real numbers instead of percentages. Gnostic Potential
              // ("+N Levels of Base Attributes") raises the effective level — for
              // defaultMaxed units it's always maxed, matching the live game.
              const charLevel = e?.characterLevel ?? 1;
              const gnosticTalent = d?.talents.find(
                (t) => t.family === "gnostic_potential"
              );
              const gnosticLevel = gnosticTalent
                ? gnosticTalent.defaultMaxed
                  ? gnosticTalent.maxLevel ?? 0
                  : e?.talentLevels?.gnosticPotential ?? 0
                : 0;
              const gnosticBonus = gnosticBonusLevels(
                gnosticTalent?.descriptionArgs?.Arg1 as
                  | { kind?: string; base?: string | number; gainPerLevel?: string | number }
                  | undefined,
                gnosticLevel
              );
              const resolveStat: StatResolver | undefined =
                d?.statScaling && d.primaryScalingBase != null
                  ? (statKey) => {
                      const k = statKey.toUpperCase();
                      if (k !== "ATK" && k !== "DEF" && k !== "CON") return null;
                      return resolvePrimaryStat(
                        d.primaryScalingBase as number,
                        (d.statScaling as { CON: number; ATK: number; DEF: number })[
                          k as "CON" | "ATK" | "DEF"
                        ],
                        charLevel,
                        gnosticBonus
                      );
                    }
                  : undefined;
              return (
                <>
                  <Toggle label="Owned" checked={owned} onChange={(v) => setAwakenerOwned(target.id, v)} />

                  <Section title="Enlighten">
                    <EnlightenTrack
                      total={total}
                      breakpoints={d?.enlightenBreakpoints ?? []}
                      floor={d?.viabilityFloor ?? "E0"}
                      onChange={(t) => {
                        const next = fromTotal(t);
                        setEnlightenLevel(target.id, next.slot, next.copies);
                      }}
                    />
                    {d &&
                      d.enlightens.map((node) => {
                        const lit = isSlotUnlocked(node.slot, total);
                        const isBreakpoint =
                          (d.enlightenBreakpoints ?? []).includes(node.slot) ||
                          (d.viabilityFloor && d.viabilityFloor !== "E0"
                            ? d.viabilityFloor === node.slot
                            : false);
                        return (
                          <div
                            key={node.id ?? node.slot}
                            className={`rounded-lg border px-3 py-2 transition ${
                              lit
                                ? "border-[var(--gold)]/40 bg-[var(--bg-2)]"
                                : isBreakpoint
                                  ? "border-[var(--realm-aequor)]/40 bg-transparent opacity-80"
                                  : "border-[var(--border)] bg-transparent opacity-50"
                            }`}
                          >
                            <div className="mb-0.5 flex items-center gap-2">
                              <span className="font-title rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-[12px] uppercase tracking-wider text-[var(--text-dim)]">
                                {node.slot}
                              </span>
                              <span className="font-display text-sm font-semibold text-[var(--text)]">
                                {node.name}
                              </span>
                              {isBreakpoint && <RecommendedPill />}
                              {!lit && (
                                <span className="ml-auto text-[12px] text-[var(--text-dim)]">
                                  locked
                                </span>
                              )}
                            </div>
                            <ScaledText
                              template={node.descriptionTemplate}
                              args={node.descriptionArgs}
                              index={0}
                              className="text-[13.5px] leading-relaxed text-[var(--text-muted)]"
                            />
                          </div>
                        );
                      })}
                  </Section>

                  <Section title="Level">
                    <Stepper
                      label="Character level"
                      value={e?.characterLevel ?? 1}
                      min={1}
                      max={90}
                      onChange={(v) => setCharacterLevel(target.id, v)}
                    />
                  </Section>

                  <Section title="Skills">
                    {d && d.skills.length > 0
                      ? d.skills
                          .filter((sk) => sk.slot !== "OverExalt")
                          .map((sk) => {
                            const up = applySkillUpgrades(
                              sk.descriptionTemplate,
                              sk.descriptionArgs,
                              sk.upgrades,
                              total
                            );
                            return (
                              <SkillCard
                                key={sk.id ?? sk.slot}
                                block={{
                                  ...sk,
                                  descriptionTemplate: up.template ?? sk.descriptionTemplate,
                                  descriptionArgs: up.args ?? sk.descriptionArgs,
                                }}
                                level={e?.skillLevels?.[sk.slot] ?? 1}
                                onLevel={(v) => setSkillLevel(target.id, sk.slot, v)}
                                resolveStat={resolveStat}
                              />
                            );
                          })
                      : SKILLS.map(({ slot: sk, label }) => (
                          <Stepper
                            key={sk}
                            label={label}
                            value={e?.skillLevels?.[sk] ?? 1}
                            min={1}
                            max={6}
                            onChange={(v) => setSkillLevel(target.id, sk, v)}
                          />
                        ))}
                    {(() => {
                      const oe = d?.skills.find((sk) => sk.slot === "OverExalt");
                      if (!oe) return null;
                      // Over-Exalt is a single effect layered on Exalt and costs double
                      // the Exalt's Aliemus (100 → 200, 150 → 300, 200 → 400). It has no
                      // level of its own — it follows the Exalt level and is unlocked by
                      // the Over-Exalt enlighten milestone (+4 / 8 copies).
                      const exaltLevel = e?.skillLevels?.Exalt ?? 1;
                      const exaltCost = Number(
                        d?.skills.find((sk) => sk.slot === "Exalt")?.cost ?? 100
                      );
                      const oeCost = (Number.isFinite(exaltCost) && exaltCost > 0 ? exaltCost : 100) * 2;
                      const unlocked = total >= 8;
                      const oeUp = applySkillUpgrades(
                        oe.descriptionTemplate,
                        oe.descriptionArgs,
                        oe.upgrades,
                        total
                      );
                      return (
                        <div
                          className={`rounded-lg border p-2.5 ${
                            unlocked
                              ? "border-[var(--gold)]/40 bg-[var(--bg-2)]"
                              : "border-[var(--border)] bg-transparent opacity-70"
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-2">
                            <span className="font-title rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-[12px] uppercase tracking-wider text-[var(--gold-bright)]">
                              Over-Exalt
                            </span>
                            <span className="text-[12px] text-[var(--text-dim)]">
                              follows Exalt Lv{exaltLevel} · fires at {oeCost} Aliemus
                            </span>
                            {!unlocked && (
                              <span className="ml-auto text-[12px] text-[var(--text-dim)]">
                                unlocks at OE (+4)
                              </span>
                            )}
                          </div>
                          <ScaledText
                            template={oeUp.template ?? oe.descriptionTemplate}
                            args={oeUp.args ?? oe.descriptionArgs}
                            index={exaltLevel - 1}
                            resolveStat={resolveStat}
                            className="text-[13.5px] leading-relaxed text-[var(--text-muted)]"
                          />
                        </div>
                      );
                    })()}
                  </Section>

                  {passives.length > 0 && (
                    <Section title="Passive">
                      {passives.map((p) => (
                        <div
                          key={p.id ?? p.name}
                          className="rounded-lg border border-[var(--silver)]/30 bg-[var(--bg-2)] px-3 py-2"
                        >
                          <div className="mb-0.5 flex items-center gap-2">
                            <span className="font-display text-sm font-semibold text-[var(--text)]">
                              {p.name}
                            </span>
                            <span className="ml-auto text-[12px] uppercase tracking-wider text-[var(--silver)]">
                              always active
                            </span>
                          </div>
                          <ScaledText
                            template={p.descriptionTemplate}
                            args={p.descriptionArgs}
                            index={0}
                            className="text-[13.5px] leading-relaxed text-[var(--text-muted)]"
                          />
                        </div>
                      ))}
                    </Section>
                  )}

                  <Section title="Talents">
                    {(() => {
                      const fam = (name: string) =>
                        d?.talents.find((t) => t.family === name) ?? null;
                      const rows: {
                        key: "madnessOmen" | "soulforgeAptitude" | "gnosticPotential";
                        family: string;
                        label: string;
                        max: number;
                        value: number;
                        locked?: boolean;
                        lockedHint?: string;
                      }[] = [
                        {
                          key: "madnessOmen",
                          family: "madness_omen",
                          label: "Madness Omen",
                          max: fam("madness_omen")?.maxLevel ?? 12,
                          value: e?.talentLevels?.madnessOmen ?? 0,
                        },
                        {
                          key: "soulforgeAptitude",
                          family: "soulforge_aptitude",
                          label: "Soulforge Aptitude",
                          max: fam("soulforge_aptitude")?.maxLevel ?? 10,
                          value: e?.talentLevels?.soulforgeAptitude ?? 0,
                        },
                        {
                          key: "gnosticPotential",
                          family: "gnostic_potential",
                          label: "Gnostic Potential",
                          max: fam("gnostic_potential")?.maxLevel ?? 5,
                          // Permanent/limited units come with it maxed; only
                          // welfare units level it manually.
                          value: fam("gnostic_potential")?.defaultMaxed
                            ? fam("gnostic_potential")?.maxLevel ?? 5
                            : e?.talentLevels?.gnosticPotential ?? 0,
                          locked: !!fam("gnostic_potential")?.defaultMaxed,
                          lockedHint: "Fully unlocked on acquisition",
                        },
                      ];
                      return rows.map((row) => {
                        const t = fam(row.family);
                        const active = row.value >= 1;
                        return (
                          <div key={row.key} className="space-y-1">
                            <Stepper
                              label={row.label}
                              value={row.value}
                              min={0}
                              max={row.max}
                              onChange={(v) => setTalentLevel(target.id, row.key, v)}
                              locked={row.locked}
                              lockedHint={row.lockedHint}
                            />
                            {t && active && (
                              <div className="px-1">
                                <ScaledText
                                  template={t.descriptionTemplate}
                                  args={t.descriptionArgs}
                                  index={row.value - 1}
                                  className="text-[13px] leading-relaxed text-[var(--text-dim)]"
                                />
                              </div>
                            )}
                            {t && !active && (
                              <p className="px-1 text-[12.5px] italic text-[var(--text-dim)]">
                                Not unlocked — raise to Lv 1 to activate.
                              </p>
                            )}
                          </div>
                        );
                      });
                    })()}
                  </Section>

                  <Section title="Recommended gear">
                    <BisPanel
                      variants={d?.bisVariants ?? []}
                      wheels={roster.wheels}
                      covenants={roster.covenants}
                      awakenerId={target.id}
                    />
                  </Section>

                  {d?.annotationNotes && (
                    <Section title="Notes">
                      <p className="rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                        {d.annotationNotes}
                      </p>
                    </Section>
                  )}
                </>
              );
            })()}

          {/* ---- WHEEL ---- */}
          {target.kind === "wheel" &&
            (() => {
              const e = roster.wheels[target.id];
              const owned = !!e?.owned;
              const star = e?.starLevel ?? 0;
              const stack = e?.stackLevel ?? 0;
              const d = detail && detail.kind === "wheel" ? detail : null;
              const arc = roster.settings.arcRuleset;
              return (
                <>
                  <Toggle label="Owned" checked={owned} onChange={(v) => setWheelOwned(target.id, v)} />

                  {d && (
                    <div className="rounded-lg border border-[var(--gold)]/30 bg-[var(--bg-2)] px-3 py-2.5">
                      <div className="flex items-baseline justify-between">
                        <span className="text-[12px] uppercase tracking-wider text-[var(--text-dim)]">
                          Main Stat
                        </span>
                        <span className="tabular-nums text-xs text-[var(--text-dim)]">
                          {stack > 0 ? `+${stack}` : "3★ base"}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-base font-semibold text-[var(--text)]">
                          {MAINSTAT_LABEL[d.mainstatKey] ?? d.mainstatKey}
                        </span>
                        {(() => {
                          const ms = wheelMainStat(rarity ?? "SSR", d.mainstatKey, stack);
                          return ms ? (
                            <span className="font-display tabular-nums text-lg font-bold text-[var(--gold-bright)]">
                              {ms.display}
                            </span>
                          ) : null;
                        })()}
                      </div>
                      <p className="mt-0.5 text-[12.5px] text-[var(--text-dim)]">
                        Grows with each +X stack past 3★ (up to +12).
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        {d.ownerAwakenerName && (
                          <span className="text-[var(--text-dim)]">
                            Affinity:{" "}
                            <span className="text-[var(--gold-bright)]">{d.ownerAwakenerName}</span>
                          </span>
                        )}
                        {d.isMythic && <span className="text-[var(--realm-ultra)]">Mythic</span>}
                      </div>
                    </div>
                  )}

                  {d && ((d.bisFor?.length ?? 0) > 0 || d.starFloor != null) && (
                    <Section title="Who wants this">
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2.5">
                        {d.starFloor != null && (
                          <p className="mb-2 border-b border-[var(--border)] pb-2 text-[13px] text-[var(--text-muted)]">
                            Useful from{" "}
                            <span className="font-semibold text-[var(--gold-bright)]">
                              {d.starFloor}★
                            </span>
                            {d.starFloorNote ? ` — ${d.starFloorNote}` : "."}
                          </p>
                        )}
                        {(d.bisFor ?? []).length > 0 ? (
                          <div className="space-y-1">
                            {(d.bisFor ?? []).map((b) => (
                              <div
                                key={`${b.awakenerId}-${b.variant}-${b.tier}`}
                                className="flex items-center gap-2 text-[13px]"
                              >
                                <span className="w-[74px] shrink-0 text-[11px] uppercase tracking-wider text-[var(--realm-aequor)]">
                                  {BIS_TIER_LABEL[b.tier] ?? b.tier}
                                </span>
                                <span className="text-[var(--text)]">{b.awakenerName}</span>
                                <span className="ml-auto shrink-0 text-[12px] text-[var(--text-dim)]">
                                  {b.variant.toLowerCase()}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[13px] text-[var(--text-dim)]">
                            Not listed as a recommendation for any character yet.
                          </p>
                        )}
                      </div>
                    </Section>
                  )}

                  <Section title="Ascension">
                    <div className="mb-2.5 flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2">
                      <span className="text-[12px] uppercase tracking-wider text-[var(--text-dim)]">
                        Current
                      </span>
                      <span className="flex items-center gap-1.5 font-display text-base font-semibold text-[var(--gold-bright)]">
                        <span className="tabular-nums">{star}★</span>
                        <span className="text-[var(--text-dim)]">·</span>
                        <span className="tabular-nums">+{stack}</span>
                        {stack >= 12 && (
                          <span className="ml-1 rounded bg-[var(--realm-aequor)]/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--realm-aequor)]">
                            MAX
                          </span>
                        )}
                      </span>
                    </div>
                    <Stepper
                      label="Star level (sub-properties)"
                      value={star}
                      min={0}
                      max={3}
                      suffix="★"
                      onChange={(v) => setWheelStarLevel(target.id, v)}
                    />
                    <Stepper
                      label="Stack level (main stat, +1 to +12)"
                      value={stack}
                      min={0}
                      max={12}
                      onChange={(v) => setWheelStackLevel(target.id, v)}
                    />
                    <p className="text-[12.5px] text-[var(--text-dim)]">
                      Two separate tracks: ★ is raised with duplicate wheels (sub-stats),
                      +X is raised with Sediment (main stat). A wheel can be 3★ without
                      being +12, or +12 without being 3★.
                    </p>
                    {stack >= 12 && (
                      <p className="text-[12.5px] text-[var(--realm-aequor)]">
                        Stack +12 unlocks the dual-SSR exception — a second SSR/Mythic wheel may be
                        equipped alongside this one.
                      </p>
                    )}
                  </Section>

                  {d && d.descriptionTemplate ? (
                    <Section title={`Effect at ${star}★`}>
                      <div className="rounded-lg border border-[var(--gold)]/30 bg-[var(--bg-2)] px-3 py-2.5">
                        <ScaledText
                          template={d.descriptionTemplate}
                          args={d.descriptionArgs}
                          index={star}
                          className="text-[13.5px] leading-relaxed text-[var(--text-muted)]"
                        />
                      </div>
                      {maxScalingIndex(d.descriptionArgs) > 0 && (
                        <p className="text-[12.5px] text-[var(--text-dim)]">
                          Values shown at {star}★; raise the star level to scale sub-properties.
                        </p>
                      )}
                      {rarity === "R" && arc === "ASTRAL_REIGN" && (
                        <p className="text-[12.5px] text-[var(--realm-caro)]">
                          Astral Reign: Common (R) secondary effects are disabled — only the main
                          stat applies.
                        </p>
                      )}
                    </Section>
                  ) : (
                    d && (
                      <p className="rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2 text-[13px] text-[var(--text-dim)]">
                        This wheel has no combat effect — it contributes its main stat only.
                      </p>
                    )
                  )}
                </>
              );
            })()}

          {/* ---- COVENANT ---- */}
          {target.kind === "covenant" &&
            (() => {
              const e = roster.covenants[target.id];
              const d = detail && detail.kind === "covenant" ? detail : null;
              const copies = covenantCopies(e ?? { owned: false, threePieceComplete: false, sixPieceComplete: false, completionPercent: 0 });
              const canBind = canBindCovenants(roster);
              const owned = !!e?.owned;
              // Bind targets are the awakeners the player actually has. A set
              // bound to someone unowned would be dead weight the engine still
              // has to route around.
              const bindable = (d?.bindTargets ?? []).filter(
                (t) => roster.awakeners[t.id]?.owned
              );
              const nameOf = (id?: string) =>
                d?.bindTargets?.find((t) => t.id === id)?.name ?? id ?? "";
              const three = copies.some((c) => c.threePieceComplete);
              const six = copies.some((c) => c.sixPieceComplete);
              return (
                <>
                  <Toggle label="Owned" checked={owned} onChange={(v) => setCovenantOwned(target.id, v)} />

                  {owned && (
                    <Section title={copies.length > 1 ? `Sets owned (${copies.length})` : "Set"}>
                      <p className="text-[12.5px] text-[var(--text-dim)]">
                        Each duplicate rolls its own pieces and substats, so they are tracked
                        separately. Binding a set to an Awakener makes it Prismatic — its main
                        attribute gains 50% and no other Awakener can equip it.
                      </p>

                      {copies.map((copy, i) => (
                        <div
                          key={copy.id}
                          className={`space-y-2 rounded-lg border px-3 py-2.5 ${
                            copy.boundTo
                              ? "border-[var(--gold)]/45 bg-[var(--bg-2)]"
                              : "border-[var(--border)] bg-[var(--bg-2)]"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-[var(--text)]">
                              Set {i + 1}
                            </span>
                            {copy.boundTo && (
                              <span className="rounded-full border border-[var(--gold)]/50 px-2 py-0.5 text-[11px] text-[var(--gold)]">
                                Prismatic · {nameOf(copy.boundTo)}
                              </span>
                            )}
                            {copies.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeCovenantCopy(target.id, copy.id)}
                                className="ml-auto rounded border border-[var(--border)] px-2 py-0.5 text-[12px] text-[var(--text-dim)] hover:text-[var(--text)]"
                              >
                                Remove
                              </button>
                            )}
                          </div>

                          <Toggle
                            label="3-piece set active"
                            checked={copy.threePieceComplete}
                            onChange={(v) =>
                              updateCovenantCopy(target.id, copy.id, { threePieceComplete: v })
                            }
                          />
                          <Toggle
                            label="6-piece set complete"
                            checked={copy.sixPieceComplete}
                            onChange={(v) =>
                              updateCovenantCopy(target.id, copy.id, { sixPieceComplete: v })
                            }
                          />

                          <div className="flex items-center gap-2">
                            <span className="text-sm text-[var(--text)]">Completion %</span>
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.1"
                              min={0}
                              max={100}
                              value={copy.completionPercent}
                              onChange={(ev) => {
                                const raw = parseFloat(ev.target.value);
                                const v = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
                                updateCovenantCopy(target.id, copy.id, { completionPercent: v });
                              }}
                              className="ml-auto w-24 rounded border border-[var(--border)] bg-[var(--panel)] px-2 py-1 text-right text-sm tabular-nums text-[var(--text)] focus:border-[var(--gold)] focus:outline-none"
                            />
                            <span className="text-sm text-[var(--text-dim)]">%</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-sm text-[var(--text)]">Bound to</span>
                            <select
                              value={copy.boundTo ?? ""}
                              disabled={!canBind}
                              onChange={(ev) =>
                                bindCovenantCopy(target.id, copy.id, ev.target.value || undefined)
                              }
                              className="ml-auto w-44 rounded border border-[var(--border)] bg-[var(--panel)] px-2 py-1 text-sm text-[var(--text)] focus:border-[var(--gold)] focus:outline-none disabled:opacity-50"
                            >
                              <option value="">Unbound</option>
                              {bindable.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            {COVENANT_SUBSTATS.map((sub) => {
                              const val = copy.substatTotals?.[sub.key] ?? 0;
                              return (
                                <label
                                  key={sub.key}
                                  className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--panel)] px-2.5 py-1.5"
                                >
                                  <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--text-muted)]">
                                    {sub.label}
                                  </span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    step="0.1"
                                    min={0}
                                    value={val || ""}
                                    placeholder="0"
                                    onChange={(ev: ChangeEvent<HTMLInputElement>) => {
                                      const raw = parseFloat(ev.target.value);
                                      updateCovenantCopy(target.id, copy.id, {
                                        substatTotals: {
                                          ...(copy.substatTotals ?? {}),
                                          [sub.key]: Number.isFinite(raw) ? Math.max(0, raw) : 0,
                                        },
                                      });
                                    }}
                                    className="w-16 rounded border border-[var(--border)] bg-[var(--bg-2)] px-1.5 py-1 text-right text-[13px] tabular-nums text-[var(--text)] focus:border-[var(--gold)] focus:outline-none"
                                  />
                                  {sub.suffix && (
                                    <span className="text-[12.5px] text-[var(--text-dim)]">
                                      {sub.suffix}
                                    </span>
                                  )}
                                </label>
                              );
                            })}
                          </div>

                          {!copy.boundTo && (
                            <CopyFitList
                              totals={copy.substatTotals}
                              wants={(d?.substatWants ?? []).filter(
                                (w) => roster.awakeners[w.awakenerId]?.owned
                              )}
                            />
                          )}
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => addCovenantCopy(target.id)}
                        className="w-full rounded-lg border border-dashed border-[var(--border)] px-3 py-2 text-sm text-[var(--text-muted)] hover:border-[var(--gold)]/50 hover:text-[var(--text)]"
                      >
                        + Add duplicate set
                      </button>

                      {!canBind && (
                        <p className="text-[12.5px] text-[var(--text-dim)]">
                          Binding unlocks at Investigation Level {COVENANT_BINDING_LEVEL}. Set your
                          Keeper level in Roster settings to enable it.
                        </p>
                      )}
                      <p className="text-[12.5px] text-[var(--text-dim)]">
                        Well-rolled priority substats at lower completion can beat scattered
                        substats at higher completion.
                      </p>
                    </Section>
                  )}

                  {d && (
                    <Section title="Set Effects">
                      {d.setEffects
                        .sort((a, b) => a.set - b.set)
                        .map((se) => {
                          const active = se.set === 3 ? three || six : six;
                          return (
                            <div
                              key={se.set}
                              className={`rounded-lg border px-3 py-2 transition ${
                                active
                                  ? "border-[var(--gold)]/40 bg-[var(--bg-2)]"
                                  : "border-[var(--border)] opacity-60"
                              }`}
                            >
                              <div className="mb-0.5 flex items-center gap-2">
                                <span className="font-title rounded bg-[var(--panel-2)] px-1.5 py-0.5 text-[12px] uppercase tracking-wider text-[var(--text-dim)]">
                                  {se.set}-piece
                                </span>
                                {active && (
                                  <span className="text-[12px] text-[var(--gold-bright)]">active</span>
                                )}
                              </div>
                              <ScaledText
                                template={se.descriptionTemplate}
                                args={se.descriptionArgs}
                                index={0}
                                className="text-[13.5px] leading-relaxed text-[var(--text-muted)]"
                              />
                            </div>
                          );
                        })}
                      {d.acquisitionSource && (
                        <p className="text-[12.5px] text-[var(--text-dim)]">
                          Source: {d.acquisitionSource}
                        </p>
                      )}
                    </Section>
                  )}
                </>
              );
            })()}

          {/* ---- POSSE ---- */}
          {target.kind === "posse" &&
            (() => {
              const e = roster.posses[target.id];
              const d = detail && detail.kind === "posse" ? detail : null;
              return (
                <>
                  <Toggle
                    label="Unlocked"
                    checked={!!e?.unlocked}
                    onChange={(v) => setPosseUnlocked(target.id, v)}
                  />
                  {d && d.descriptionTemplate && (
                    <Section title="Effect">
                      <div className="rounded-lg border border-[var(--gold)]/30 bg-[var(--bg-2)] px-3 py-2.5">
                        <ScaledText
                          template={d.descriptionTemplate}
                          args={d.descriptionArgs}
                          index={0}
                          className="text-[13.5px] leading-relaxed text-[var(--text-muted)]"
                        />
                      </div>
                    </Section>
                  )}
                  {d && (d.hasCharacterBonus || d.acquisitionSource) && (
                    <Section title="Details">
                      {d.hasCharacterBonus && (
                        <p className="rounded-lg border border-[var(--gold)]/30 bg-[var(--bg-2)] px-3 py-2 text-[13px] text-[var(--gold-bright)]">
                          Grants a personal bonus to its affiliated awakener.
                        </p>
                      )}
                      {d.acquisitionSource && (
                        <p className="text-[12.5px] text-[var(--text-dim)]">
                          Source: {d.acquisitionSource}
                        </p>
                      )}
                    </Section>
                  )}
                </>
              );
            })()}
        </div>
      </div>
    </div>
  );
}