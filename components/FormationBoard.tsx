"use client";

import { useEffect, useMemo, useState } from "react";
import { useRosterStore } from "@/lib/store";
import Hint from "./Hint";
import TeamScore from "./TeamScore";
import type { Realm, EnlightenSlot, ScoreComponent } from "@/lib/types";
import { RealmSigil, REALM_COLOR, REALM_RANK } from "./realm";
import { toTotal, plusCount, ENLIGHTEN_MILESTONES } from "@/lib/enlighten";
import { wheelTooltip, covenantTooltip, posseEffectText } from "@/lib/catalog-client";
import { KeywordText } from "@/lib/template";

/* ---------------------------------------------------------------------------
   Formation board — the in-game Lineup screen, but editable.

   Four deploy slots the player fills by hand; "Generate" simply fills the same
   template. Each occupied slot mirrors the game card (portrait, level, enlighten
   diamonds, skill + talent rows, two wheel slots) and adds a role + "what they
   bring" line. A posse bar sits beneath the four slots.
--------------------------------------------------------------------------- */

export interface SlotPlan {
  role?: string;
  blurb?: string;
  wheelIds?: string[]; // up to two equipped wheels
  covenantId?: string;
  /** Why the covenant is a fallback (a Team Unique set a teammate already wears). */
  covenantNote?: string;
}

export interface GearOptions {
  wheels: { id: string; name: string; rarity?: string; realm?: string; mainstat?: string }[];
  covenants: { id: string; name: string; effect?: string }[];
  posses: { id: string; name: string; realm?: string; effect?: string }[];
}

export interface PosseInfo {
  name: string;
  realm?: string;
  effect?: string;
}

type DrawerKind = "character" | "wheels" | "covenants" | "posses";

interface DrawerItem {
  id: string;
  name: string;
  realm?: string;
  rarity?: string;
  subtitle?: string;
  tooltip?: string;
}

const DRAWER_ASSET: Record<DrawerKind, string> = {
  character: "portraits",
  wheels: "wheels",
  covenants: "covenants",
  posses: "posses",
};

const WHEEL_RARITIES = ["MYTHIC", "SSR", "SR", "R", "N"];

/**
 * A right-hand side panel for selecting a character, wheel, covenant, or posse.
 * Has search, realm/rarity filters, and a roomy image grid — replaces the old
 * cramped popovers.
 */
function ItemDrawer({
  title,
  kind,
  items,
  currentId,
  allowNone,
  onSelect,
  onClose,
}: {
  title: string;
  kind: DrawerKind;
  items: DrawerItem[];
  currentId?: string;
  allowNone?: boolean;
  onSelect: (id: string | null) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [realm, setRealm] = useState<string | null>(null);
  const [rarity, setRarity] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  const realms = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) if (it.realm && it.realm !== "NEUTRAL") set.add(it.realm);
    return [...set].sort((a, b) => (REALM_RANK[a as Realm] ?? 9) - (REALM_RANK[b as Realm] ?? 9));
  }, [items]);
  const hasRarity = kind === "wheels" && items.some((it) => it.rarity);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    const realmRank = (r?: string) => REALM_RANK[r as Realm] ?? 9;
    const rarityRank = (r?: string) => {
      const i = WHEEL_RARITIES.indexOf(r ?? "");
      return i < 0 ? 9 : i;
    };
    return items
      .filter((it) => (term ? it.name.toLowerCase().includes(term) : true))
      .filter((it) => (realm ? it.realm === realm : true))
      .filter((it) => (rarity ? it.rarity === rarity : true))
      .sort((a, b) => {
        // Wheels: rarity -> realm -> name. Characters/posses: realm -> name.
        // Covenants: name. (Mirrors the inventory ordering.)
        if (kind === "wheels") {
          const r = rarityRank(a.rarity) - rarityRank(b.rarity);
          if (r) return r;
          const e = realmRank(a.realm) - realmRank(b.realm);
          if (e) return e;
        } else if (kind === "character" || kind === "posses") {
          const e = realmRank(a.realm) - realmRank(b.realm);
          if (e) return e;
        }
        return a.name.localeCompare(b.name);
      });
  }, [items, q, realm, rarity, kind]);

  const isIcon = kind === "covenants" || kind === "posses";
  // Wheels show the whole card (contain); awakener portraits fill to the face
  // (cover); covenant/posse emblems sit large and centred (contain).
  const imgFit =
    kind === "wheels"
      ? "object-contain p-1"
      : kind === "character"
        ? "object-cover object-top"
        : "object-contain p-2";
  const imgHeight = isIcon ? 128 : kind === "wheels" ? 168 : 150;
  const cols = isIcon ? "grid-cols-2" : "grid-cols-3";

  return (
    <div className="fixed inset-0 z-[60]" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-[var(--gold)]/30 bg-[var(--panel)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[var(--border)] p-3">
          <span className="font-title text-sm uppercase tracking-wider text-[var(--gold-bright)]">
            {title}
          </span>
          <button
            onClick={onClose}
            className="ml-auto flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border)] text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            ✕
          </button>
        </div>

        <div className="space-y-2 border-b border-[var(--border)] p-3">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search…"
            className="w-full rounded border border-[var(--border)] bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--text)] placeholder-[var(--text-dim)] focus:border-[var(--gold)] focus:outline-none"
          />
          {(realms.length > 1 || hasRarity) && (
            <div className="flex flex-wrap gap-1.5">
              {hasRarity &&
                WHEEL_RARITIES.filter((r) => items.some((it) => it.rarity === r)).map((r) => (
                  <FilterChip
                    key={r}
                    active={rarity === r}
                    onClick={() => setRarity(rarity === r ? null : r)}
                    label={r}
                  />
                ))}
              {realms.map((r) => (
                <FilterChip
                  key={r}
                  active={realm === r}
                  onClick={() => setRealm(realm === r ? null : r)}
                  label={r[0] + r.slice(1).toLowerCase()}
                />
              ))}
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className={`grid gap-2 ${cols}`}>
            {allowNone && (
              <button
                onClick={() => onSelect(null)}
                style={{ height: imgHeight }}
                className="flex items-center justify-center rounded-lg border border-dashed border-[var(--border-bright)] text-sm text-[var(--text-dim)] hover:border-[var(--gold)]"
              >
                — None —
              </button>
            )}
            {list.map((it) => (
              <button
                key={it.id}
                onClick={() => onSelect(it.id)}
                onMouseEnter={() => it.tooltip && setHover(it.tooltip)}
                onMouseLeave={() => setHover(null)}
                className={`group flex flex-col overflow-hidden rounded-lg border text-left transition ${
                  it.id === currentId
                    ? "border-[var(--gold)] ring-1 ring-[var(--gold)]/50"
                    : "border-[var(--border)] hover:border-[var(--gold)]"
                }`}
              >
                <div
                  style={{ height: imgHeight }}
                  className="relative w-full shrink-0 bg-[var(--bg-2)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/assets/${DRAWER_ASSET[kind]}/${it.id}.webp`}
                    alt={it.name}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.visibility = "hidden";
                    }}
                    className={`h-full w-full ${imgFit}`}
                  />
                  {it.realm && it.realm !== "NEUTRAL" && (
                    <div className="absolute left-1 top-1">
                      <RealmSigil realm={it.realm as Realm} size={14} />
                    </div>
                  )}
                </div>
                <div className="p-1.5">
                  <div className="truncate text-[14px] font-medium text-[var(--text)]">
                    {it.name}
                  </div>
                  {it.subtitle && (
                    <div
                      className={`mt-0.5 text-[12.5px] leading-snug text-[var(--text-muted)]${
                        kind === "wheels" ? " line-clamp-2" : ""
                      }`}
                    >
                      {it.subtitle}
                    </div>
                  )}
                </div>
              </button>
            ))}
            {list.length === 0 && (
              <p className="col-span-full py-8 text-center text-sm text-[var(--text-dim)]">
                Nothing matches.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* hover popup — pinned in one place (centred over the panel), not cursor-following */}
      {hover && (
        <div
          className="pointer-events-none fixed top-1/2 z-[70] w-72 -translate-y-1/2 whitespace-pre-line rounded-lg border border-[var(--gold)]/40 bg-[var(--panel-2)] p-3 text-[13px] leading-snug text-[var(--text)] shadow-2xl"
          style={{ right: "5rem" }}
        >
          <KeywordText text={hover} />
        </div>
      )}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-2.5 py-0.5 text-[12.5px] transition ${
        active
          ? "border-[var(--gold)] text-[var(--gold-bright)]"
          : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-bright)]"
      }`}
    >
      {label}
    </button>
  );
}

/** Star diamonds (0–3) plus the stack/breakpoint number, the way the game shows a wheel. */
function WheelPips({ stars, stack }: { stars: number; stack: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 leading-none">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="text-[10px]"
          style={{ color: i < stars ? "var(--gold-bright)" : "var(--border-bright)" }}
        >
          ◆
        </span>
      ))}
      {stack > 0 && (
        <span className="ml-0.5 text-[10px] font-semibold text-[var(--text-muted)]">{stack}</span>
      )}
    </span>
  );
}

/** A framed wheel thumbnail with star/stack pips underneath. */
function WheelThumb({
  id,
  name,
  stars,
  stack,
}: {
  id?: string;
  name?: string;
  stars: number;
  stack: number;
}) {
  if (!id) {
    return (
      <div className="flex aspect-[3/4] items-center justify-center rounded border border-dashed border-[var(--border-bright)] text-base text-[var(--text-dim)]">
        ＋
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded border border-[var(--border)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/assets/wheels/${id}.webp`}
        alt={name ?? "wheel"}
        loading="lazy"
        className="aspect-[3/4] w-full object-cover"
      />
      <div className="flex items-center justify-center bg-black/40 py-0.5">
        <WheelPips stars={stars} stack={stack} />
      </div>
    </div>
  );
}

interface AwkLite {
  id: string;
  name: string;
  realm: Realm;
  rarity: string;
  type?: string;
  roles?: string[];
}

const ROLE_LABEL: Record<string, string> = {
  main_dps: "Main DPS",
  sub_dps: "Sub DPS",
  embryo_gen: "Embryo generator",
  aliemus_battery: "Aliemus battery",
  vuln_applier: "Vulnerable applier",
  weak_applier: "Weakness applier",
  shielder: "Shielder",
  healer: "Healer",
  death_resist: "Death-resist support",
  str_support: "STR support",
  keyflare_support: "Keyflare support",
  card_cycler: "Card cycler",
  tentacle_enabler: "Tentacle enabler",
  leap_support: "Leap support",
  annihilation_support: "Annihilation support",
  ultra_space_manager: "Ultra-space manager",
  sacrifice_engine: "Sacrifice engine",
  birth_ritual_stacker: "Birth Ritual stacker",
  corrosion_applier: "Corrosion applier",
  strike_enabler: "Strike enabler",
  relic_gen: "Relic generator",
  poison_stacker: "Poison stacker",
};

function humanRole(r: string): string {
  return ROLE_LABEL[r] ?? r.replace(/_/g, " ");
}

/* Enlighten diamonds — E1..AA filled by milestone, then a +N badge. */
function Diamonds({ slot, copies }: { slot: EnlightenSlot; copies: number }) {
  const total = toTotal(slot, copies);
  const plus = plusCount(total);
  const named = ENLIGHTEN_MILESTONES.filter((m) => m.slot !== "E0");
  return (
    <span className="inline-flex items-center gap-0.5">
      {named.map((m) => (
        <span
          key={m.slot}
          className="text-[12.5px] leading-none"
          style={{ color: total >= m.copies ? "var(--gold-bright)" : "var(--border-bright)" }}
          title={m.full}
        >
          ◆
        </span>
      ))}
      {plus > 0 && (
        <span className="ml-0.5 text-[12.5px] font-semibold text-[var(--gold-bright)]">+{plus}</span>
      )}
    </span>
  );
}

function StatLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5 leading-tight">
      <span className="w-7 shrink-0 text-[11px] uppercase tracking-wider text-[var(--text-dim)]">
        {label}
      </span>
      <span className="tabular-nums text-[13px] text-[var(--text)]">{children}</span>
    </div>
  );
}

/* A single deploy slot — empty placeholder or a filled lineup card. */
function Slot({
  awk,
  plan,
  onClick,
  onClear,
  editable,
  onEditWheel,
  onEditCovenant,
  wheelMeta,
  covenantMeta,
  pinned,
  onTogglePin,
}: {
  awk: AwkLite | null;
  plan?: SlotPlan;
  onClick: () => void;
  onClear: () => void;
  editable?: boolean;
  onEditWheel?: (wheelIndex: number) => void;
  onEditCovenant?: () => void;
  wheelMeta?: Record<string, { name: string }>;
  covenantMeta?: Record<string, { name: string }>;
  /** Generate keeps this slot instead of refilling it. */
  pinned?: boolean;
  onTogglePin?: () => void;
}) {
  const roster = useRosterStore((s) => s.roster);

  if (!awk) {
    return (
      <button
        onClick={onClick}
        className="group flex min-h-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-bright)] bg-[var(--bg-2)]/40 text-[var(--text-dim)] transition hover:border-[var(--gold)] hover:text-[var(--text-muted)]"
      >
        <span className="text-3xl leading-none">＋</span>
        <span className="mt-2 text-xs tracking-wide">Tap to Deploy</span>
      </button>
    );
  }

  const e = roster.awakeners[awk.id];
  const level = e?.characterLevel ?? 1;
  const slot = (e?.enlightenSlot as EnlightenSlot) ?? "E0";
  const copies = e?.enlightenCopies ?? 0;
  const sk = e?.skillLevels;
  const skillRow = sk
    ? [sk.Strike, sk.Defense, sk.Skill1, sk.Skill2, sk.Rouse, sk.Exalt].join("/")
    : "—";
  const tal = e?.talentLevels;
  const talRow = tal
    ? `${tal.madnessOmen}/${tal.soulforgeAptitude}/${tal.gnosticPotential}`
    : "—";
  const role =
    plan?.role ?? (awk.roles && awk.roles.length ? humanRole(awk.roles[0]) : undefined);
  const blurb =
    plan?.blurb ??
    (awk.roles && awk.roles.length
      ? awk.roles.slice(0, 3).map(humanRole).join(" · ")
      : undefined);
  // Two wheel slots and a covenant, resolved to ids for visual display.
  const wheelIds: (string | undefined)[] = [plan?.wheelIds?.[0], plan?.wheelIds?.[1]];
  const covenantId = plan?.covenantId;
  const wheelName = (id?: string) => (id ? wheelMeta?.[id]?.name ?? "Wheel" : undefined);
  const covenantName = covenantId ? covenantMeta?.[covenantId]?.name : undefined;
  const wheelStars = (id?: string) => (id ? roster.wheels[id]?.starLevel ?? 0 : 0);
  const wheelStack = (id?: string) => (id ? roster.wheels[id]?.stackLevel ?? 0 : 0);

  return (
    <div className="flex flex-col rounded-lg border border-[var(--border)] border-b-2 border-b-[var(--gold)] bg-[var(--panel)]">
      {/* portrait — taller, name + realm overlaid */}
      <div className="relative aspect-[3/4] shrink-0 overflow-hidden rounded-t-lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/assets/portraits/${awk.id}.webp`}
          alt={awk.name}
          loading="lazy"
          className="h-full w-full object-cover object-top"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30" />
        {onTogglePin && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin();
              }}
              title={
                pinned
                  ? "Pinned — Generate will keep this character. Click to unpin."
                  : "Pin this character so Generate builds around them"
              }
              aria-pressed={!!pinned}
              className={`absolute left-1.5 top-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-full border text-[11px] leading-none transition ${
                pinned
                  ? "border-[var(--gold)] bg-[var(--gold)] text-[#1b150a]"
                  : "border-[var(--border-bright)] bg-[var(--bg-2)]/80 text-[var(--text-dim)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
              }`}
            >
              {/* Pin glyph. Filled when active so the state reads at a glance
                  even on a small phone slot, where a subtle outline would not. */}
              <svg viewBox="0 0 16 16" className="h-3 w-3" fill="currentColor" aria-hidden>
                <path d="M9.6 1.2a1 1 0 0 1 1.4 0l3.8 3.8a1 1 0 0 1-.5 1.7l-1.9.4-3 3 .3 2.2a1 1 0 0 1-1.7.9L5.4 11 2.7 13.7a.7.7 0 1 1-1-1L4.5 10 2.3 7.8a1 1 0 0 1 .9-1.7l2.2.3 3-3 .4-1.9a1 1 0 0 1 .8-.3z" />
              </svg>
            </button>
          )}
          <button
          onClick={onClear}
          title="Remove from lineup"
          className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-sm text-white/85 backdrop-blur-sm transition hover:bg-[var(--realm-caro)]/80 hover:text-white"
        >
          ✕
        </button>
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 p-1.5">
          <RealmSigil realm={awk.realm} size={15} />
          <span className="font-display truncate text-sm font-semibold text-white">
            {awk.name}
          </span>
        </div>
      </div>

      {/* solid info panel — readable */}
      <div className="flex flex-1 flex-col gap-1 p-2">
        {role && (
          <div className="self-start rounded bg-[var(--gold)]/90 px-1.5 py-0.5 text-[12px] font-semibold uppercase tracking-wider text-[#1b150a]">
            {role}
          </div>
        )}
        <div className="flex gap-2">
          {/* stats column */}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <StatLine label="Lv">{level} / 90</StatLine>
            <div className="flex items-center gap-1.5 leading-tight">
              <span className="w-7 shrink-0 text-[11px] uppercase tracking-wider text-[var(--text-dim)]">
                Enl
              </span>
              <Diamonds slot={slot} copies={copies} />
            </div>
            <StatLine label="Skl">{skillRow}</StatLine>
            <StatLine label="Tal">{talRow}</StatLine>
          </div>
          {/* covenant on the right */}
          <div className="flex w-16 shrink-0 flex-col items-center gap-0.5 border-l border-[var(--border)] pl-2">
            {editable ? (
              <button onClick={onEditCovenant} title="Change covenant">
                <CovIcon id={covenantId} />
              </button>
            ) : (
              <CovIcon id={covenantId} />
            )}
            <span className="w-full truncate text-center text-[11px] leading-tight text-[var(--text-muted)]">
              {covenantName ?? (editable ? "Set" : "—")}
            </span>
            {plan?.covenantNote && (
              <span
                className="cursor-help rounded border border-[var(--border)] px-1 text-[9px] leading-tight text-[var(--text-muted)]"
                title={plan.covenantNote}
                aria-label={plan.covenantNote}
              >
                2nd pick
              </span>
            )}
          </div>
        </div>

        {/* two wheel thumbnails */}
        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          {[0, 1].map((wi) => {
            const id = wheelIds[wi];
            const thumb = (
              <WheelThumb
                id={id}
                name={wheelName(id)}
                stars={wheelStars(id)}
                stack={wheelStack(id)}
              />
            );
            return (
              <div key={wi} className="min-w-0">
                {editable ? (
                  <button
                    onClick={() => onEditWheel?.(wi)}
                    title="Change wheel"
                    className="block w-full"
                  >
                    {thumb}
                  </button>
                ) : (
                  thumb
                )}
                <div className="mt-0.5 truncate text-center text-[11px] leading-tight text-[var(--text-dim)]">
                  {wheelName(id) ?? "—"}
                </div>
              </div>
            );
          })}
        </div>

        {blurb && (
          <p className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-[var(--text-muted)]">
            {blurb}
          </p>
        )}
      </div>
    </div>
  );
}

/** Small framed covenant icon (or an empty placeholder). */
function CovIcon({ id }: { id?: string }) {
  if (!id) {
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dashed border-[var(--border-bright)] text-xs text-[var(--text-dim)]">
        ◇
      </div>
    );
  }
  return (
    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-[var(--gold)]/40">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/assets/covenants/${id}.webp`}
        alt="covenant"
        loading="lazy"
        className="h-full w-full object-cover"
      />
    </div>
  );
}

type PickerState =
  | { kind: "character"; slotIndex: number }
  | { kind: "wheels"; slotIndex: number; wheelIndex: number }
  | { kind: "covenants"; slotIndex: number }
  | { kind: "posse" };

export default function FormationBoard({
  title,
  awakeners,
  slots,
  plans,
  posseId,
  onChangeSlots,
  gear,
  onChangeSlotGear,
  onChangePosse,
  onClearAll,
  onImport,
  wheelMeta,
  covenantMeta,
  posseMeta,
  pinnedSlots,
  onTogglePin,
}: {
  title?: string;
  awakeners: AwkLite[];
  slots: (string | null)[]; // length 4
  plans?: Record<string, SlotPlan>;
  posseId?: string;
  onChangeSlots: (next: (string | null)[]) => void;
  gear?: GearOptions;
  onChangeSlotGear?: (slotIndex: number, patch: { wheelIds?: string[]; covenantId?: string; covenantNote?: string }) => void;
  onChangePosse?: (id: string | undefined) => void;
  onClearAll?: () => void;
  onImport?: (lineup: {
    slots: (string | null)[];
    plans: Record<string, SlotPlan>;
    posseId?: string;
  }) => void;
  wheelMeta?: Record<string, { name: string }>;
  covenantMeta?: Record<string, { name: string }>;
  posseMeta?: Record<string, PosseInfo>;
  /** Which slots Generate must keep. Undefined hides the pin affordance. */
  pinnedSlots?: boolean[];
  onTogglePin?: (slotIndex: number) => void;
}) {
  const roster = useRosterStore((s) => s.roster);

  // Ad-hoc scoring of the current board. Debounced because the board changes on
  // every slot edit and each call re-runs the real scorer server-side; 250ms is
  // below the threshold where it reads as lag but well above a drag-and-drop
  // burst. Stale responses are discarded rather than allowed to overwrite a
  // newer one, since the requests can return out of order.
  const filledIds = useMemo(() => slots.filter((x): x is string => !!x), [slots]);
  const [scored, setScored] = useState<{
    score: number;
    scoreBreakdown?: ScoreComponent[];
    coverageGaps?: string[];
    memberCount: number;
  } | null>(null);
  const [scoring, setScoring] = useState(false);

  useEffect(() => {
    if (filledIds.length === 0) {
      setScored(null);
      return;
    }
    let cancelled = false;
    setScoring(true);
    const t = setTimeout(() => {
      fetch("/api/score-team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awakenerIds: filledIds, roster }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!cancelled && data && typeof data.score === "number") setScored(data);
        })
        .catch(() => {
          // A failed score is not worth surfacing — the board still works.
        })
        .finally(() => {
          if (!cancelled) setScoring(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [filledIds, roster]);
  const editable = !!gear && !!onChangeSlotGear;
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [exportState, setExportState] = useState<
    { loading: boolean; code?: string; error?: string } | null
  >(null);
  const [copied, setCopied] = useState(false);
  const [importBox, setImportBox] = useState<{
    text: string;
    loading: boolean;
    error?: string;
    loadedWarnings?: number;
  } | null>(null);

  async function exportToMorimens() {
    setExportState({ loading: true });
    setCopied(false);
    try {
      const payload = {
        slots: slots.map((awakenerId) => {
          const plan = awakenerId && plans ? plans[awakenerId] : undefined;
          return {
            awakenerId: awakenerId ?? null,
            wheelIds: [plan?.wheelIds?.[0] ?? null, plan?.wheelIds?.[1] ?? null],
            covenantId: plan?.covenantId ?? null,
          };
        }),
        posseId: posseId ?? null,
      };
      const res = await fetch("/api/export-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setExportState({ loading: false, error: data.error ?? "Could not build the code." });
      } else {
        setExportState({ loading: false, code: data.code });
      }
    } catch {
      setExportState({ loading: false, error: "Network error — please try again." });
    }
  }

  async function importFromCode() {
    if (!importBox) return;
    setImportBox({ ...importBox, loading: true, error: undefined });
    try {
      const res = await fetch("/api/import-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: importBox.text }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportBox((b) =>
          b ? { ...b, loading: false, error: data.error ?? "Could not read that code." } : b
        );
        return;
      }
      const decodedSlots = (data.slots ?? []) as {
        awakenerId?: string;
        wheelIds: [string | null, string | null];
        covenantId?: string;
      }[];
      const newSlots: (string | null)[] = [0, 1, 2, 3].map(
        (i) => decodedSlots[i]?.awakenerId ?? null
      );
      const newPlans: Record<string, SlotPlan> = {};
      for (const s of decodedSlots) {
        if (s.awakenerId) {
          newPlans[s.awakenerId] = {
            wheelIds: [s.wheelIds?.[0], s.wheelIds?.[1]].filter((x): x is string => !!x),
            covenantId: s.covenantId,
          };
        }
      }
      onImport?.({ slots: newSlots, plans: newPlans, posseId: data.posseId ?? undefined });
      const warnings = Array.isArray(data.warnings) ? data.warnings.length : 0;
      if (warnings > 0) {
        setImportBox((b) => (b ? { ...b, loading: false, loadedWarnings: warnings } : b));
      } else {
        setImportBox(null);
      }
    } catch {
      setImportBox((b) =>
        b ? { ...b, loading: false, error: "Network error — please try again." } : b
      );
    }
  }

  const byId = useMemo(() => {
    const m: Record<string, AwkLite> = {};
    for (const a of awakeners) m[a.id] = a;
    return m;
  }, [awakeners]);

  // Only owned awakeners are deployable.
  const ownedAwakeners = useMemo(
    () => awakeners.filter((a) => roster.awakeners[a.id]?.owned),
    [awakeners, roster]
  );

  const realms = slots
    .filter(Boolean)
    .map((id) => byId[id as string]?.realm)
    .filter(Boolean) as Realm[];
  const distinctRealms = Array.from(new Set(realms));
  const nonChaos = distinctRealms.filter((r) => r !== "CHAOS");
  const realmWarning = nonChaos.length > 2;

  const posse = posseId ? posseMeta?.[posseId] : undefined;

  // Build the drawer's item list + commit handler for the active picker.
  function drawerProps(): React.ComponentProps<typeof ItemDrawer> | null {
    if (!picker) return null;
    if (picker.kind === "character") {
      const taken = new Set(slots.filter((s): s is string => !!s));
      return {
        kind: "character",
        title: "Deploy Awakener",
        items: ownedAwakeners
          .filter((a) => !taken.has(a.id))
          .map((a) => ({ id: a.id, name: a.name, realm: a.realm, rarity: a.rarity })),
        currentId: slots[picker.slotIndex] ?? undefined,
        onSelect: (id) => {
          const next = [...slots];
          next[picker.slotIndex] = id;
          onChangeSlots(next);
          setPicker(null);
        },
        onClose: () => setPicker(null),
      };
    }
    if (picker.kind === "wheels" && gear) {
      const sid = slots[picker.slotIndex];
      const cur = sid && plans ? plans[sid]?.wheelIds ?? [] : [];
      return {
        kind: "wheels",
        title: `Wheel ${picker.wheelIndex + 1}`,
        allowNone: true,
        items: gear.wheels.map((w) => ({
          id: w.id,
          name: w.name,
          realm: w.realm,
          rarity: w.rarity,
          tooltip: wheelTooltip(w.id, roster.wheels[w.id]?.stackLevel ?? 0, roster.keeperLevel),
        })),
        currentId: cur[picker.wheelIndex],
        onSelect: (id) => {
          const next: (string | undefined)[] = [cur[0], cur[1]];
          next[picker.wheelIndex] = id ?? undefined;
          onChangeSlotGear?.(picker.slotIndex, {
            wheelIds: next.filter((x): x is string => !!x),
          });
          setPicker(null);
        },
        onClose: () => setPicker(null),
      };
    }
    if (picker.kind === "covenants" && gear) {
      const sid = slots[picker.slotIndex];
      return {
        kind: "covenants",
        title: "Covenant",
        allowNone: true,
        items: gear.covenants.map((c) => ({
          id: c.id,
          name: c.name,
          tooltip: covenantTooltip(c.id),
        })),
        currentId: sid && plans ? plans[sid]?.covenantId : undefined,
        onSelect: (id) => {
          // A hand-picked covenant is no longer the engine's fallback.
          onChangeSlotGear?.(picker.slotIndex, { covenantId: id ?? undefined, covenantNote: undefined });
          setPicker(null);
        },
        onClose: () => setPicker(null),
      };
    }
    if (picker.kind === "posse" && gear) {
      return {
        kind: "posses",
        title: "Posse",
        allowNone: true,
        items: gear.posses.map((p) => ({
          id: p.id,
          name: p.name,
          realm: p.realm,
          tooltip: posseEffectText(p.id, roster.keeperLevel),
        })),
        currentId: posseId,
        onSelect: (id) => {
          onChangePosse?.(id ?? undefined);
          setPicker(null);
        },
        onClose: () => setPicker(null),
      };
    }
    return null;
  }
  const dp = drawerProps();

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--panel)]/60 p-3 sm:p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-title text-sm uppercase tracking-wider text-[var(--gold-bright)]">
          {title ?? "Formation"}
        </h3>
        <div className="flex items-center gap-2">
          {distinctRealms.length > 0 && (
            <div className="flex items-center gap-1.5">
              {distinctRealms.map((r) => (
                <span
                  key={r}
                  className="flex items-center gap-1 rounded-full border border-[var(--border)] px-2 py-0.5 text-[12px]"
                  style={{ color: REALM_COLOR[r] }}
                >
                  <RealmSigil realm={r} size={11} />
                </span>
              ))}
            </div>
          )}
          {onImport && (
            <button
              onClick={() => setImportBox({ text: "", loading: false })}
              className="rounded-md border border-[var(--border)] px-2.5 py-1 text-[12px] uppercase tracking-wider text-[var(--text-dim)] transition hover:border-[var(--realm-aequor)] hover:text-[var(--realm-aequor)]"
            >
              Import code
            </button>
          )}
          {onImport && (
            <Hint label="What is an import code?">
              Paste a <span className="font-mono">@@…@@</span> lineup code copied from the
              game&apos;s Lineup screen, or shared by someone else, and this board fills in
              — characters, wheels, covenants and posse together.
            </Hint>
          )}
          {slots.some(Boolean) && (
            <button
              onClick={exportToMorimens}
              className="rounded-md border border-[var(--border)] px-2.5 py-1 text-[12px] uppercase tracking-wider text-[var(--text-dim)] transition hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
            >
              Export to Morimens
            </button>
          )}
          {slots.some(Boolean) && (
            <Hint label="What does exporting do?">
              Copies this team as a <span className="font-mono">@@…@@</span> code. Paste it
              into the game&apos;s Lineup screen to set the whole team up at once, or send
              it to someone else to share the build.
            </Hint>
          )}
          {onClearAll && slots.some(Boolean) && (
            <button
              onClick={onClearAll}
              className="rounded-md border border-[var(--border)] px-2.5 py-1 text-[12px] uppercase tracking-wider text-[var(--text-dim)] transition hover:border-[var(--realm-caro)] hover:text-[var(--realm-caro)]"
            >
              Clear all
            </button>
          )}
        </div>
      </div>

      {/* Live score for whatever is on the board right now. The manual board is
          already the "plug in your own team" surface — it just never told you
          what the engine made of it. Same endpoint, same scorer the generator
          ranks by, so the number here and on a generated card mean the same
          thing. */}
      {filledIds.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="font-title text-[11px] uppercase tracking-wider text-[var(--text-dim)]">
            This lineup
          </span>
          {scoring && !scored && (
            <span className="text-[11px] text-[var(--text-dim)]">scoring…</span>
          )}
          {scored && (
            <TeamScore
              score={scored.score}
              breakdown={scored.scoreBreakdown}
              memberCount={scored.memberCount}
            />
          )}
          {scored?.coverageGaps?.length ? (
            <span className="text-[11px] text-[var(--text-dim)]">
              {scored.coverageGaps[0]}
            </span>
          ) : null}
        </div>
      )}

      {onTogglePin && (
        <p className="mb-2 flex items-center gap-1.5 text-[11px] text-[var(--text-dim)]">
          Deploy someone by hand and they&apos;re pinned — Generate keeps pinned slots and
          only fills the rest.
          <Hint label="How does pinning work?">
            A pinned character stays put when you Generate, and the engine builds the rest
            of the team around them. Use it to lock in a carry you want to play, or to keep
            a result you like while rerolling the others. Click the pin badge on a slot to
            toggle it.
          </Hint>
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => {
          const id = slots[i] ?? null;
          const awk = id ? byId[id] ?? null : null;
          return (
            <Slot
              key={i}
              awk={awk}
              plan={id && plans ? plans[id] : undefined}
              onClick={() => setPicker({ kind: "character", slotIndex: i })}
              onClear={() => {
                const next = [...slots];
                next[i] = null;
                onChangeSlots(next);
              }}
              editable={!!awk && editable}
              onEditWheel={(wheelIndex) => setPicker({ kind: "wheels", slotIndex: i, wheelIndex })}
              onEditCovenant={() => setPicker({ kind: "covenants", slotIndex: i })}
              wheelMeta={wheelMeta}
              covenantMeta={covenantMeta}
              pinned={pinnedSlots?.[i]}
              onTogglePin={onTogglePin ? () => onTogglePin(i) : undefined}
            />
          );
        })}
      </div>

      {/* posse bar — prominent, with its icon */}
      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[var(--border)] pt-3">
        <PosseBar
          posseId={posseId}
          info={posse}
          editable={editable}
          onEdit={() => setPicker({ kind: "posse" })}
        />
        {realmWarning && (
          <span className="ml-auto text-xs text-[var(--realm-caro)]">
            Realm conflict — at most two non-Chaos realms per team.
          </span>
        )}
      </div>

      {dp && <ItemDrawer {...dp} />}

      {exportState && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setExportState(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[var(--gold)]/40 bg-[var(--panel-2)] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 font-title text-sm uppercase tracking-wider text-[var(--gold-bright)]">
              Export to Morimens
            </div>
            {exportState.loading ? (
              <p className="text-sm text-[var(--text-muted)]">Building code…</p>
            ) : exportState.error ? (
              <p className="text-sm text-[var(--realm-caro)]">{exportState.error}</p>
            ) : (
              <>
                <p className="mb-2 text-[12.5px] leading-snug text-[var(--text-muted)]">
                  Paste this into Morimens&apos; lineup import. It carries the units,
                  their wheels and covenants, and the posse — not investment levels.
                </p>
                <textarea
                  readOnly
                  value={exportState.code}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-20 w-full resize-none rounded-md border border-[var(--border)] bg-[var(--bg-2)] p-2 font-mono text-[12px] text-[var(--text)]"
                />
                <div className="mt-2 flex justify-end gap-2">
                  <button
                    onClick={() => {
                      if (exportState.code) {
                        navigator.clipboard?.writeText(exportState.code);
                        setCopied(true);
                      }
                    }}
                    className="rounded-md border border-[var(--gold)]/50 px-3 py-1 text-[12px] uppercase tracking-wider text-[var(--gold-bright)] transition hover:bg-[var(--gold)]/10"
                  >
                    {copied ? "Copied!" : "Copy"}
                  </button>
                  <button
                    onClick={() => setExportState(null)}
                    className="rounded-md border border-[var(--border)] px-3 py-1 text-[12px] uppercase tracking-wider text-[var(--text-dim)] transition hover:text-[var(--text)]"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {importBox && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setImportBox(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[var(--realm-aequor)]/40 bg-[var(--panel-2)] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 font-title text-sm uppercase tracking-wider text-[var(--realm-aequor)]">
              Import a lineup
            </div>
            {importBox.loadedWarnings ? (
              <>
                <p className="text-sm text-[var(--text-muted)]">
                  Lineup loaded. {importBox.loadedWarnings} item
                  {importBox.loadedWarnings === 1 ? "" : "s"} in the code couldn&apos;t be
                  matched and were left empty.
                </p>
                <div className="mt-2 flex justify-end">
                  <button
                    onClick={() => setImportBox(null)}
                    className="rounded-md border border-[var(--border)] px-3 py-1 text-[12px] uppercase tracking-wider text-[var(--text-dim)] transition hover:text-[var(--text)]"
                  >
                    Close
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mb-2 text-[12.5px] leading-snug text-[var(--text-muted)]">
                  Paste a Morimens lineup code (the whole copied block is fine — the
                  <span className="font-mono"> @@…@@ </span> part is read automatically).
                </p>
                <textarea
                  value={importBox.text}
                  onChange={(e) =>
                    setImportBox((b) => (b ? { ...b, text: e.target.value, error: undefined } : b))
                  }
                  placeholder="@@…@@"
                  autoFocus
                  className="h-24 w-full resize-none rounded-md border border-[var(--border)] bg-[var(--bg-2)] p-2 font-mono text-[12px] text-[var(--text)]"
                />
                {importBox.error && (
                  <p className="mt-1 text-[12px] text-[var(--realm-caro)]">{importBox.error}</p>
                )}
                <div className="mt-2 flex justify-end gap-2">
                  <button
                    onClick={importFromCode}
                    disabled={importBox.loading || !importBox.text.trim()}
                    className="rounded-md border border-[var(--realm-aequor)]/50 px-3 py-1 text-[12px] uppercase tracking-wider text-[var(--realm-aequor)] transition hover:bg-[var(--realm-aequor)]/10 disabled:opacity-40"
                  >
                    {importBox.loading ? "Loading…" : "Load lineup"}
                  </button>
                  <button
                    onClick={() => setImportBox(null)}
                    className="rounded-md border border-[var(--border)] px-3 py-1 text-[12px] uppercase tracking-wider text-[var(--text-dim)] transition hover:text-[var(--text)]"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** The team's equipped posse, shown big with its icon and effect. */
function PosseBar({
  posseId,
  info,
  editable,
  onEdit,
}: {
  posseId?: string;
  info?: PosseInfo;
  editable?: boolean;
  onEdit: () => void;
}) {
  const inner = (
    <>
      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[var(--gold)]/40 bg-[var(--bg-2)]">
        {posseId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/assets/posses/${posseId}.webp`}
            alt={info?.name ?? "posse"}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-lg text-[var(--gold)]">
            ❀
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 text-left">
        <div className="font-title text-[12px] uppercase tracking-wider text-[var(--text-dim)]">
          Posse
        </div>
        <div className="truncate text-sm font-medium text-[var(--text)]">
          {info?.name ?? (editable ? "Tap to equip a posse" : "Not equipped")}
        </div>
        {info?.effect && (
          <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--text-muted)]">
            {info.effect}
          </p>
        )}
      </div>
    </>
  );
  if (!editable) {
    return <div className="flex min-w-0 flex-1 items-center gap-3">{inner}</div>;
  }
  return (
    <button
      onClick={onEdit}
      title="Change posse"
      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-transparent p-1 text-left transition hover:border-[var(--border-bright)]"
    >
      {inner}
    </button>
  );
}