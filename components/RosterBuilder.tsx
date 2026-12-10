"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import MetaPanel from "@/components/MetaPanel";
import { useRosterStore } from "@/lib/store";
import type { Realm, EnlightenSlot, CharacterAssignment, UserRoster } from "@/lib/types";
import type { GenerateResult } from "@/lib/generate";
import { RealmSigil, REALMS, REALM_RANK, RARITY_RANK } from "./realm";
import DetailModal, { type DetailTarget } from "./DetailModal";
import FormationBoard, {
  type SlotPlan,
  type GearOptions,
  type PosseInfo,
} from "./FormationBoard";
import { keeperHpMultiplier } from "@/lib/stats";
import { recommendGearFor } from "@/lib/bis-client";
import {
  wheelMainstatText,
  wheelEffectText,
  covenantCategoryText,
  posseEffectText,
  signatureWheelIds,
} from "@/lib/catalog-client";
import { KeywordText } from "@/lib/template";
import TeamFormation from "./TeamFormation";
import Hint from "./Hint";
import CurrencyInventory from "./CurrencyInventory";
import type { AcquisitionItem } from "@/lib/acquisition";
import QuickStart from "./QuickStart";
import { parseSkeydbCollection, applySkeydbCollection } from "@/lib/skeydb-import";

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
const humanRole = (r: string) => ROLE_LABEL[r] ?? r.replace(/_/g, " ");

/* ---------------------------------------------------------------------------
   Catalog projection (sent from the server page)
--------------------------------------------------------------------------- */

export interface Catalog {
  awakeners: {
    id: string;
    name: string;
    realm: Realm;
    rarity: string;
    type?: string;
    roles?: string[];
    isDivineRealm: boolean;
    isLemurian: boolean;
    viabilityFloor?: EnlightenSlot;
    enlightenBreakpoints?: EnlightenSlot[];
  }[];
  wheels: { id: string; name: string; realm: string; rarity: string; mainstatKey?: string; effect?: string }[];
  covenants: { id: string; name: string; mainstat?: string; effect?: string; effect3?: string }[];
  posses: { id: string; name: string; realm: string; hasCharacterBonus: boolean; effect?: string }[];
  /** Acquisition items, for the Selectors mini-inventory. */
  acquisitionItems?: AcquisitionItem[];
}

const ENLIGHTEN: EnlightenSlot[] = ["E0", "E1", "E2", "E3", "OE", "AA"];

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
/* ---------------------------------------------------------------------------
   Small UI atoms
--------------------------------------------------------------------------- */

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--bg-2)] p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            onClick={() => onChange(o.value)}
            className={`rounded px-3 py-1.5 text-sm transition-colors ${
              active
                ? "bg-[var(--panel-2)] text-[var(--text)] shadow-sm"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Select<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
      <span className="uppercase tracking-wider text-[var(--text-dim)]">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="rounded border border-[var(--border)] bg-[var(--panel)] px-2 py-1.5 text-sm text-[var(--text)] focus:border-[var(--gold)] focus:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function DetailButton({ onClick }: { onClick: (e: React.MouseEvent) => void }) {
  return (
    <button
      onClick={onClick}
      title="View details"
      className="flex h-5 w-5 items-center justify-center rounded-full bg-black/55 text-[12.5px] leading-none text-[var(--silver)] backdrop-blur-sm transition hover:bg-black/80 hover:text-white"
    >
      ⋯
    </button>
  );
}

/* ---------------------------------------------------------------------------
   Awakener card
--------------------------------------------------------------------------- */

function AwakenerCard({
  item,
  owned,
  enlighten,
  onToggle,
  onEnlighten,
  onDetails,
}: {
  item: Catalog["awakeners"][number];
  owned: boolean;
  enlighten: EnlightenSlot;
  onToggle: () => void;
  onEnlighten: (slot: EnlightenSlot) => void;
  onDetails: () => void;
}) {
  const floor = item.viabilityFloor ?? "E0";
  const recommended = new Set<EnlightenSlot>([
    floor,
    ...(item.enlightenBreakpoints ?? []),
  ]);
  return (
    <div
      onClick={onToggle}
      className={`awk-card group relative cursor-pointer overflow-hidden rounded-lg border bg-[var(--panel)] ${
        owned
          ? "border-[var(--gold)] shadow-[0_0_0_1px_rgba(198,163,82,0.25)]"
          : "border-[var(--border)] hover:border-[var(--border-bright)]"
      }`}
    >
      <div className="relative aspect-[3/4] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/assets/portraits/${item.id}.webp`}
          alt={item.name}
          loading="lazy"
          className={`h-full w-full object-cover object-top transition ${
            owned ? "" : "opacity-45 grayscale group-hover:opacity-70"
          }`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/30" />

        {/* realm sigil */}
        <div className="absolute left-1.5 top-1.5 rounded bg-black/45 p-1 backdrop-blur-sm">
          <RealmSigil realm={item.realm} size={16} />
        </div>

        {/* top-right cluster: owned tick + details */}
        <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
          {owned && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--gold)] text-[12.5px] font-bold text-[#1b150a]">
              ✓
            </span>
          )}
          <DetailButton
            onClick={(e) => {
              e.stopPropagation();
              onDetails();
            }}
          />
        </div>

        {/* divine / lemurian tag */}
        {(item.isDivineRealm || item.isLemurian) && (
          <div className="absolute bottom-9 left-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[11px] uppercase tracking-wider text-[var(--silver)] backdrop-blur-sm">
            {item.isDivineRealm ? "Divine" : "Lemurian"}
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 px-2 pb-1.5">
          <div className="font-display truncate text-[15px] font-semibold leading-tight text-white">
            {item.name}
          </div>
        </div>
      </div>

      {/* Enlighten ladder — only when owned.
          Each rung is a button rather than a dropdown so the recommended stops
          are visible without opening anything: the comfort floor and every
          recorded breakpoint are outlined, the current level is filled, and a
          rung below the floor reads as a warning. That is the same data the
          Meta tab ranks on, shown where the player actually sets it. */}
      {owned && (
        <div
          className="flex items-center gap-1 border-t border-[var(--border)] bg-[var(--bg-2)] px-2 py-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-[11px] uppercase tracking-wider text-[var(--text-dim)]">
            Enl.
          </span>
          <div className="ml-auto flex items-center gap-0.5">
            {ENLIGHTEN.map((slot) => {
              const isCurrent = slot === enlighten;
              const isRecommended = recommended.has(slot);
              const isFloor = slot === floor;
              const belowFloor = ENLIGHTEN.indexOf(enlighten) < ENLIGHTEN.indexOf(floor);
              return (
                <button
                  key={slot}
                  onClick={() => onEnlighten(slot)}
                  title={
                    isFloor
                      ? `${slot}: minimum to field`
                      : isRecommended
                        ? `${slot}: recommended stopping point`
                        : slot
                  }
                  className={`rounded px-1 py-0.5 text-[10px] font-semibold leading-none transition ${
                    isCurrent
                      ? belowFloor
                        ? "bg-[var(--realm-caro)] text-black"
                        : "bg-[var(--gold)] text-[#1b150a]"
                      : isRecommended
                        ? "border border-[var(--gold)]/60 text-[var(--gold-bright)] hover:bg-[var(--gold)]/15"
                        : "border border-transparent text-[var(--text-dim)] hover:text-[var(--text-muted)]"
                  }`}
                >
                  {slot}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Generic owned-toggle tile (wheels / covenants / posses)
--------------------------------------------------------------------------- */

function GearTile({
  id,
  name,
  category,
  realm,
  owned,
  mainstat,
  effect,
  badge,
  badgeColor,
  onToggle,
  onDetails,
}: {
  id: string;
  name: string;
  category: "wheels" | "covenants" | "posses";
  realm?: string;
  owned: boolean;
  mainstat?: string;
  effect?: string;
  badge?: string;
  badgeColor?: string;
  onToggle: () => void;
  onDetails?: () => void;
}) {
  const isWheel = category === "wheels";
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onToggle();
      }}
      title={name}
      className={`relative flex cursor-pointer flex-col items-center rounded-lg border p-2 text-center transition ${
        owned
          ? "border-[var(--gold)] bg-[var(--panel-2)]"
          : "border-[var(--border)] bg-[var(--panel)] hover:border-[var(--border-bright)]"
      }`}
    >
      {/* owned tick + details, top corners */}
      <div className="absolute right-1 top-1 z-10 flex items-center gap-0.5">
        {owned && (
          <span className="rounded bg-black/45 px-1 text-[12.5px] text-[var(--gold)]">✓</span>
        )}
        {onDetails && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDetails();
            }}
            title="View details"
            className="flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-sm text-white/80 backdrop-blur-sm hover:bg-black/70 hover:text-white"
          >
            ⋯
          </button>
        )}
      </div>

      {/* image on top — fills the tile width */}
      <div
        className={`relative w-full overflow-hidden rounded bg-[var(--bg-2)] ${
          isWheel ? "aspect-[3/4]" : "aspect-square"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/assets/${category}/${id}.webp`}
          alt={name}
          loading="lazy"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.visibility = "hidden";
          }}
          className={`h-full w-full ${isWheel ? "object-contain p-0.5" : "object-contain p-2"} ${owned ? "" : "opacity-50 grayscale"}`}
        />
        {realm && realm !== "NEUTRAL" && (
          <div className="absolute left-1 top-1">
            <RealmSigil realm={realm} size={13} />
          </div>
        )}
      </div>

      {/* name + mainstat + badge + effect below */}
      <div className="mt-1.5 w-full">
        <div className="font-display truncate text-sm font-semibold leading-tight text-[var(--text)]">
          {name}
        </div>
        {mainstat && (
          <div className="mt-0.5 text-[13.5px] font-medium text-[var(--realm-aequor)]">{mainstat}</div>
        )}
        {badge && (
          <div className="mt-0.5 text-[12.5px] font-medium" style={{ color: badgeColor }}>
            {badge}
          </div>
        )}
        {effect && (
          <p className="mt-1 line-clamp-3 text-[13px] leading-snug text-[var(--text-muted)]">
            <KeywordText text={effect} />
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Results
--------------------------------------------------------------------------- */


/* ---------------------------------------------------------------------------
   Main
--------------------------------------------------------------------------- */

type Tab = "awakeners" | "wheels" | "covenants" | "posses";
type AwakenerSort = "realm" | "name" | "rarity" | "owned";
type WheelSort = "rarity" | "realm" | "name";
type WheelRarity = "ALL" | "MYTHIC" | "SSR" | "SR" | "R" | "N";

const WHEEL_RARITY_GROUPS: { key: Exclude<WheelRarity, "ALL">; label: string }[] = [
  { key: "MYTHIC", label: "Mythic" },
  { key: "SSR", label: "SSR" },
  { key: "SR", label: "SR" },
  { key: "R", label: "R" },
  { key: "N", label: "N" },
];

/* Own all / own none control shared by every roster tab. */
function OwnControl({
  count,
  total,
  onAll,
  onNone,
}: {
  count: number;
  total: number;
  onAll: () => void;
  onNone: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-[var(--text-dim)]">
        <span className="text-[var(--text-muted)]">{count}</span> / {total}
      </span>
      <button
        onClick={onAll}
        className="rounded border border-[var(--border)] px-2 py-1 text-xs text-[var(--text-muted)] transition hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
      >
        Own all
      </button>
      <button
        onClick={onNone}
        className="rounded border border-[var(--border)] px-2 py-1 text-xs text-[var(--text-muted)] transition hover:border-[var(--realm-caro)] hover:text-[var(--realm-caro)]"
      >
        Own none
      </button>
    </div>
  );
}

export default function RosterBuilder({ catalog }: { catalog: Catalog }) {
  const roster = useRosterStore((s) => s.roster);
  const hydrate = useRosterStore((s) => s.hydrate);
  const importRoster = useRosterStore((s) => s.importRoster);
  const setAwakenerOwned = useRosterStore((s) => s.setAwakenerOwned);
  const setEnlightenLevel = useRosterStore((s) => s.setEnlightenLevel);
  const setWheelOwned = useRosterStore((s) => s.setWheelOwned);
  const setCovenantOwned = useRosterStore((s) => s.setCovenantOwned);
  const setPosseUnlocked = useRosterStore((s) => s.setPosseUnlocked);
  const setArcRuleset = useRosterStore((s) => s.setArcRuleset);
  const setUseUsageStats = useRosterStore((s) => s.setUseUsageStats);
  const setKeeperLevel = useRosterStore((s) => s.setKeeperLevel);
  const setAllAwakenersOwned = useRosterStore((s) => s.setAllAwakenersOwned);
  const setAllWheelsOwned = useRosterStore((s) => s.setAllWheelsOwned);
  const setAllCovenantsOwned = useRosterStore((s) => s.setAllCovenantsOwned);
  const setAllPossesUnlocked = useRosterStore((s) => s.setAllPossesUnlocked);

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    hydrate();
    setMounted(true);
  }, [hydrate]);

  const [tab, setTab] = useState<Tab>("awakeners");
  const [realmFilter, setRealmFilter] = useState<Realm | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<"single" | "dtide">("single");
  const [awakenerSort, setAwakenerSort] = useState<AwakenerSort>("realm");
  const [wheelSort, setWheelSort] = useState<WheelSort>("rarity");
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [detail, setDetail] = useState<DetailTarget | null>(null);
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<GenerateResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wheelRarity, setWheelRarity] = useState<WheelRarity>("ALL");
  const [slots, setSlots] = useState<(string | null)[]>([null, null, null, null]);
  const [plans, setPlans] = useState<Record<string, SlotPlan>>({});
  const [posseId, setPosseId] = useState<string | undefined>(undefined);
  // Slots the player placed by hand — preserved when Generate fills the board.
  const [pinned, setPinned] = useState<boolean[]>([false, false, false, false]);
  // Bumped every successful generation so the per-team boards remount with fresh state.
  const [genId, setGenId] = useState(0);
  // Top-level view: inventory customization vs team generation.
  const [view, setView] = useState<"inventory" | "teams" | "meta">("teams");

  // --- Inventory backup (export / import) -----------------------------------
  const fileInputRef = useRef<HTMLInputElement>(null);
  const skeydbInputRef = useRef<HTMLInputElement>(null);

  // SKeyDB's Collection page ("Save to File") downloads owned awakeners, wheels
  // and posses with their dupe levels. Reading it fills ownership in one go;
  // skill/talent levels, covenants and keeper level are left untouched.
  function handleSkeydbFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    // SKeyDB's image export is a picture only (no IDs or dupe counts inside),
    // so point people to the data file instead of failing silently.
    if (file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name)) {
      alert(
        "That's SKeyDB's image export, which only contains a picture. On skeydb.com/collection, use Save to File instead and pick the .json file it downloads."
      );
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseSkeydbCollection(String(reader.result));
        if (!parsed.ok) {
          alert(
            parsed.error === "unsupported_version"
              ? "That SKeyDB file is from an older version. Open your Collection on SKeyDB and use Save to File again."
              : "That doesn't look like a SKeyDB collection file. On skeydb.com/collection, use Save to File and pick that file here."
          );
          return;
        }
        const { roster: next, summary } = applySkeydbCollection(roster, parsed.collection, {
          awakenerIds: catalog.awakeners.map((a) => a.id),
          wheelIds: catalog.wheels.map((w) => w.id),
          posseIds: catalog.posses.map((p) => p.id),
        });
        const skipped = summary.unknownIds.length
          ? `\n\n${summary.unknownIds.length} item(s) aren't in this app yet and will be skipped.`
          : "";
        if (
          !confirm(
            `Import from SKeyDB?\n\nOwned: ${summary.awakeners} awakeners, ${summary.wheels} wheels, ${summary.posses} posses.\n\nOwnership, dupes and character levels will match the file. Skill and talent levels, covenants and keeper level stay as they are.${skipped}`
          )
        )
          return;
        importRoster(next);
      } finally {
        e.target.value = "";
      }
    };
    reader.readAsText(file);
  }

  function exportRoster() {
    const blob = new Blob([JSON.stringify(roster, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `morimens-inventory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const looksValid =
          parsed &&
          typeof parsed === "object" &&
          typeof parsed.awakeners === "object" &&
          typeof parsed.wheels === "object" &&
          typeof parsed.covenants === "object" &&
          typeof parsed.posses === "object";
        if (!looksValid) {
          alert("That doesn't look like a Morimens inventory file.");
          return;
        }
        if (
          !confirm(
            "Import this inventory? It replaces what's saved in this browser."
          )
        )
          return;
        importRoster(parsed as UserRoster);
      } catch {
        alert(
          "Couldn't read that file. Use an inventory file exported from this site."
        );
      } finally {
        e.target.value = ""; // let the same file be re-selected later
      }
    };
    reader.readAsText(file);
  }
  // D-Tide always fields five teams of four; these boards are independently editable.
  const [dtideSlots, setDtideSlots] = useState<(string | null)[][]>(() =>
    Array.from({ length: 5 }, () => [null, null, null, null])
  );
  const [dtidePlans, setDtidePlans] = useState<Record<string, SlotPlan>>({});
  const [dtidePosses, setDtidePosses] = useState<(string | undefined)[]>(() =>
    Array(5).fill(undefined)
  );
  // Per-board pins, mirroring single mode: a slot the player fills by hand is
  // kept when Generate runs — the engine builds each team around its pins.
  const [dtidePinned, setDtidePinned] = useState<boolean[][]>(() =>
    Array.from({ length: 5 }, () => [false, false, false, false])
  );

  // Skip curated meta comps so regenerating surfaces engine-built variety.
  const [offMeta, setOffMeta] = useState(false);
  // Compositions already shown this session; Generate rotates past them so
  // pressing the button again yields fresh teams instead of the same set.
  const [seenTeamKeys, setSeenTeamKeys] = useState<string[]>([]);
  useEffect(() => {
    setSeenTeamKeys([]);
  }, [roster, mode, offMeta]);
  const compositionKey = (ids: string[]) => [...ids].sort().join("|");

  // Owned wheels/covenants and unlocked posses, for editing gear in the drawer.
  const gearOptions: GearOptions = useMemo(
    () => ({
      wheels: catalog.wheels
        .filter((w) => roster.wheels[w.id]?.owned)
        .map((w) => ({
          id: w.id,
          name: w.name,
          rarity: w.rarity,
          realm: w.realm,
          mainstat: w.mainstatKey ? MAINSTAT_LABEL[w.mainstatKey] ?? w.mainstatKey : undefined,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      covenants: catalog.covenants
        .filter((c) => roster.covenants[c.id]?.owned)
        .map((c) => ({ id: c.id, name: c.name, effect: c.effect }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      posses: catalog.posses
        .filter((p) => roster.posses[p.id]?.unlocked)
        .map((p) => ({ id: p.id, name: p.name, realm: p.realm, effect: p.effect }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }),
    [catalog, roster]
  );

  // Full id -> name lookups so a board can label any equipped wheel/covenant.
  const wheelMeta = useMemo(() => {
    const m: Record<string, { name: string }> = {};
    for (const w of catalog.wheels) m[w.id] = { name: w.name };
    return m;
  }, [catalog.wheels]);
  const wheelInfoById = useMemo(() => {
    const m: Record<string, { rarity: string; realm: string }> = {};
    for (const w of catalog.wheels) m[w.id] = { rarity: w.rarity, realm: w.realm };
    return m;
  }, [catalog.wheels]);
  const covenantMeta = useMemo(() => {
    const m: Record<string, { name: string }> = {};
    for (const c of catalog.covenants) m[c.id] = { name: c.name };
    return m;
  }, [catalog.covenants]);
  const posseMeta = useMemo(() => {
    const m: Record<string, PosseInfo> = {};
    for (const p of catalog.posses) m[p.id] = { name: p.name, realm: p.realm, effect: p.effect };
    return m;
  }, [catalog.posses]);

  const ownedCount = mounted
    ? catalog.awakeners.filter((a) => roster.awakeners[a.id]?.owned).length
    : 0;

  const filteredAwakeners = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = catalog.awakeners
      .filter((a) => (realmFilter === "ALL" ? true : a.realm === realmFilter))
      .filter((a) => (q ? a.name.toLowerCase().includes(q) : true))
      .filter((a) => (ownedOnly ? !!roster.awakeners[a.id]?.owned : true));
    const byName = (x: { name: string }, y: { name: string }) =>
      x.name.localeCompare(y.name);
    return [...list].sort((a, b) => {
      switch (awakenerSort) {
        case "name":
          return byName(a, b);
        case "rarity":
          return (RARITY_RANK[a.rarity] ?? 9) - (RARITY_RANK[b.rarity] ?? 9) || byName(a, b);
        case "owned": {
          const ao = roster.awakeners[a.id]?.owned ? 0 : 1;
          const bo = roster.awakeners[b.id]?.owned ? 0 : 1;
          return ao - bo || (REALM_RANK[a.realm] ?? 9) - (REALM_RANK[b.realm] ?? 9) || byName(a, b);
        }
        case "realm":
        default:
          return (REALM_RANK[a.realm] ?? 9) - (REALM_RANK[b.realm] ?? 9) || byName(a, b);
      }
    });
  }, [catalog.awakeners, realmFilter, search, ownedOnly, awakenerSort, roster]);

  const filteredWheels = useMemo(() => {
    const q = search.trim().toLowerCase();
    // Realm filter is only meaningful for SSR wheels — every other rarity is
    // realm-neutral, so applying a realm pill to them would empty the grid.
    const realmApplies = wheelRarity === "SSR" || wheelRarity === "ALL";
    const list = catalog.wheels
      .filter((w) => (wheelRarity === "ALL" ? true : w.rarity === wheelRarity))
      .filter((w) =>
        realmFilter === "ALL" || !realmApplies ? true : w.realm === realmFilter
      )
      .filter((w) => (q ? w.name.toLowerCase().includes(q) : true))
      .filter((w) => (ownedOnly ? !!roster.wheels[w.id]?.owned : true));
    const byName = (x: { name: string }, y: { name: string }) =>
      x.name.localeCompare(y.name);
    return [...list].sort((a, b) => {
      switch (wheelSort) {
        case "name":
          return byName(a, b);
        case "realm":
          return (REALM_RANK[a.realm] ?? 9) - (REALM_RANK[b.realm] ?? 9) || byName(a, b);
        case "rarity":
        default:
          return (
            (RARITY_RANK[a.rarity] ?? 9) - (RARITY_RANK[b.rarity] ?? 9) ||
            (REALM_RANK[a.realm] ?? 9) - (REALM_RANK[b.realm] ?? 9) ||
            byName(a, b)
          );
      }
    });
  }, [catalog.wheels, realmFilter, search, ownedOnly, wheelSort, wheelRarity, roster]);

  const filteredCovenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.covenants
      .filter((c) => (q ? c.name.toLowerCase().includes(q) : true))
      .filter((c) => (ownedOnly ? !!roster.covenants[c.id]?.owned : true))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [catalog.covenants, search, ownedOnly, roster]);

  const filteredPosses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.posses
      .filter((p) => (realmFilter === "ALL" ? true : p.realm === realmFilter))
      .filter((p) => (q ? p.name.toLowerCase().includes(q) : true))
      .filter((p) => (ownedOnly ? !!roster.posses[p.id]?.unlocked : true))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [catalog.posses, realmFilter, search, ownedOnly, roster]);

  async function generate() {
    setGenerating(true);
    setError(null);
    try {
      const pinnedIds = slots.filter((id, i): id is string => !!id && pinned[i]);
      const dtidePins = dtideSlots.map((s, ti) =>
        s.filter((id, si): id is string => !!id && dtidePinned[ti][si])
      );
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          roster,
          mode,
          options:
            mode === "single"
              ? {
                  maxResults: 4,
                  pinnedIds: pinnedIds.length ? pinnedIds : undefined,
                  offMeta: offMeta || undefined,
                  excludeTeamKeys: seenTeamKeys.length ? seenTeamKeys : undefined,
                }
              : {
                  offMeta: offMeta || undefined,
                  excludeTeamKeys: seenTeamKeys.length ? seenTeamKeys : undefined,
                  dtidePins: dtidePins.some((p) => p.length) ? dtidePins : undefined,
                },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Generation failed.");
        setResult(null);
      } else {
        const gen = json as GenerateResult;
        setResult(gen);
        setGenId((g) => g + 1);
        setError(null);
        // Remember what was shown so the next press rotates to fresh teams.
        // The engine signals a wrap-around with a "starting the rotation over"
        // warning — reset the memory then so the cycle can repeat cleanly.
        const shownKeys = gen.teams.map((t) =>
          compositionKey(t.composition.map((c) => c.awakenerId))
        );
        const wrapped = gen.meta.warnings.some((w) => w.includes("rotation over"));
        setSeenTeamKeys((prev) => (wrapped ? shownKeys : [...prev, ...shownKeys]));
        if (mode === "dtide") applyDtide(gen);
        else applyTeamToFormation(gen);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error.");
    } finally {
      setGenerating(false);
    }
  }

  // Map the AI's top-ranked team onto the editable formation template. The
  // recommendation simply "fills out" the four deploy slots; users can still
  // swap anyone afterward via the board's own picker.
  // Build a SlotPlan from one AI character assignment (shared by the working
  // board and the per-team boards below).
  function planFromAssignment(c: CharacterAssignment): SlotPlan {
    return {
      role: humanRole(c.roleInThisTeam),
      blurb: c.skillNote || c.talentNote || undefined,
      wheelIds: c.wheelAssignments.map((w) => w.wheelId).filter(Boolean),
      covenantId: c.covenantRecommendation?.covenantId || undefined,
      covenantNote: c.covenantRecommendation?.teamUniqueFallback,
    };
  }

  // The board calls this on every manual deploy / clear. A slot the player sets
  // by hand becomes pinned; clearing a slot unpins it. Generate then keeps the
  // pinned slots and only fills the rest. Newly-placed characters without a
  // plan get their recommended gear auto-filled (the player can still change it).
  function handleSlotsChange(next: (string | null)[]) {
    setPinned((prev) =>
      next.map((id, i) => (id ? (slots[i] !== id ? true : prev[i]) : false))
    );
    setPlans((prev) => {
      const np = { ...prev };
      // Track gear already used by slots that aren't changing, so the board
      // stays unique (no repeated wheels, no duplicate covenant sets).
      const usedWheelIds = new Set<string>();
      const usedCovenantIds = new Set<string>();
      next.forEach((id, i) => {
        if (!id) return;
        if (slots[i] === id) {
          const keep = np[id];
          keep?.wheelIds?.forEach((w) => usedWheelIds.add(w));
          if (keep?.covenantId) usedCovenantIds.add(keep.covenantId);
        }
      });
      const ownedFillerWheels = () =>
        catalog.wheels
          .filter((w) => ["SR", "R", "N"].includes(w.rarity) && roster.wheels[w.id]?.owned)
          .map((w) => ({ id: w.id, rarity: w.rarity, realm: w.realm }));
      next.forEach((id, i) => {
        if (!id || slots[i] === id) return; // unchanged or cleared
        const existing = np[id];
        // Reuse a saved plan only when it has wheels. A covenant-only plan
        // (left by an imported code with no wheels) used to be kept as-is, so
        // the character was placed with empty wheel slots.
        if (existing?.wheelIds?.length) {
          existing.wheelIds.forEach((w) => usedWheelIds.add(w));
          if (existing.covenantId) usedCovenantIds.add(existing.covenantId);
          return;
        }
        const awk = catalog.awakeners.find((a) => a.id === id);
        const role = awk?.roles?.[0];
        const g = recommendGearFor(id, role, {
          ownsWheel: (w) => !!roster.wheels[w]?.owned,
          ownsCovenant: (c) => !!roster.covenants[c]?.owned,
          wheelRarity: (w) => wheelInfoById[w]?.rarity ?? "N",
          isPlus12: (w) => (roster.wheels[w]?.stackLevel ?? 0) >= 12,
          ownedFillerWheels,
          awakenerRealm: awk?.realm,
          signatureWheels: signatureWheelIds(id),
          usedWheelIds,
          usedCovenantIds,
        });
        np[id] = {
          ...(existing ?? {}),
          role: existing?.role ?? (role ? humanRole(role) : undefined),
          wheelIds: g.wheelIds,
          // Keep a covenant the saved plan already had (an imported code's).
          covenantId: existing?.covenantId ?? g.covenantId,
        };
      });
      return np;
    });
    setSlots(next);
  }

  function applyTeamToFormation(gen: GenerateResult) {
    const top = gen.teams?.[0];
    if (!top) return;
    const nextPlans: Record<string, SlotPlan> = { ...plans };
    // Keep whatever the player pinned.
    const result: (string | null)[] = slots.map((id, i) => (pinned[i] ? id : null));
    const taken = new Set(result.filter((x): x is string => !!x));
    // Fill the open slots from the recommendation, skipping anyone already kept.
    const queue = top.composition.filter((c) => !taken.has(c.awakenerId));
    let qi = 0;
    for (let i = 0; i < 4; i++) {
      if (result[i]) continue;
      const c = queue[qi++];
      if (!c) continue;
      result[i] = c.awakenerId;
      nextPlans[c.awakenerId] = planFromAssignment(c);
    }
    // Refresh plans for pinned members too, same as D-Tide. The engine geared
    // them as part of this team, so their wheels and covenant stay unique
    // across the lineup. Without this a pinned character kept whatever plan
    // the slot had before (empty after importing a code with no wheels) and
    // Generate never filled it in.
    for (const c of top.composition) {
      if (taken.has(c.awakenerId)) nextPlans[c.awakenerId] = planFromAssignment(c);
    }
    setSlots(result);
    setPlans(nextPlans);
    setPosseId(top.posseRecommendations?.[0]?.posseId);
  }

  // Fill the five D-Tide boards from a generated lineup. Each team's rank is
  // its board number (pinned boards keep their position even when another
  // board couldn't be filled), and pinned slots are kept exactly where the
  // player put them — only the open slots get filled.
  function applyDtide(gen: GenerateResult) {
    const next = dtideSlots.map((s, ti) =>
      s.map((id, si) => (dtidePinned[ti][si] ? id : null))
    );
    const nextPlans: Record<string, SlotPlan> = { ...dtidePlans };
    const posses: (string | undefined)[] = Array(5).fill(undefined);
    gen.teams.slice(0, 5).forEach((t) => {
      const ti = Math.min(Math.max((t.rank ?? 1) - 1, 0), 4);
      const kept = new Set(next[ti].filter((x): x is string => !!x));
      const queue = t.composition.filter((c) => !kept.has(c.awakenerId));
      let qi = 0;
      for (let si = 0; si < 4; si++) {
        if (next[ti][si]) continue;
        const c = queue[qi++];
        if (!c) continue;
        next[ti][si] = c.awakenerId;
        nextPlans[c.awakenerId] = planFromAssignment(c);
      }
      // Refresh plans for pinned members too — the engine geared them as part
      // of this team, so their wheel/covenant picks stay lineup-consistent.
      for (const c of t.composition) {
        if (kept.has(c.awakenerId)) nextPlans[c.awakenerId] = planFromAssignment(c);
      }
      posses[ti] = t.posseRecommendations?.[0]?.posseId;
    });
    setDtideSlots(next);
    setDtidePlans(nextPlans);
    setDtidePosses(posses);
  }

  // Manual deploy / clear on a D-Tide board — same pinning contract as the
  // single-team board: hand-placed characters become pinned, cleared slots
  // unpin.
  function handleDtideSlotsChange(ti: number, nextSlots: (string | null)[]) {
    setDtidePinned((prev) =>
      prev.map((row, xi) =>
        xi === ti
          ? nextSlots.map((id, si) => (id ? (dtideSlots[ti][si] !== id ? true : row[si]) : false))
          : row
      )
    );
    setDtideSlots((prev) => prev.map((x, xi) => (xi === ti ? nextSlots : x)));
  }

  // Drives the Own all / Own none control for whichever tab is active. It acts
  // on the currently filtered set, so a realm or rarity filter narrows what the
  // bulk buttons touch.
  const ownControl = useMemo(() => {
    if (tab === "wheels") {
      const ids = filteredWheels.map((w) => w.id);
      return {
        total: ids.length,
        count: ids.filter((id) => roster.wheels[id]?.owned).length,
        onAll: () => setAllWheelsOwned(ids, true),
        onNone: () => setAllWheelsOwned(ids, false),
      };
    }
    if (tab === "covenants") {
      const ids = filteredCovenants.map((c) => c.id);
      return {
        total: ids.length,
        count: ids.filter((id) => roster.covenants[id]?.owned).length,
        onAll: () => setAllCovenantsOwned(ids, true),
        onNone: () => setAllCovenantsOwned(ids, false),
      };
    }
    if (tab === "posses") {
      const ids = filteredPosses.map((p) => p.id);
      return {
        total: ids.length,
        count: ids.filter((id) => roster.posses[id]?.unlocked).length,
        onAll: () => setAllPossesUnlocked(ids, true),
        onNone: () => setAllPossesUnlocked(ids, false),
      };
    }
    const ids = filteredAwakeners.map((a) => a.id);
    return {
      total: ids.length,
      count: ids.filter((id) => roster.awakeners[id]?.owned).length,
      onAll: () => setAllAwakenersOwned(ids, true),
      onNone: () => setAllAwakenersOwned(ids, false),
    };
  }, [
    tab,
    filteredAwakeners,
    filteredWheels,
    filteredCovenants,
    filteredPosses,
    roster,
    setAllAwakenersOwned,
    setAllWheelsOwned,
    setAllCovenantsOwned,
    setAllPossesUnlocked,
  ]);

  // Realm filter applies on awakeners and posses always, and on wheels only
  // when viewing SSR (the one wheel rarity that carries a realm) or All.
  const showRealmFilter =
    tab === "awakeners" ||
    tab === "posses" ||
    (tab === "wheels" && (wheelRarity === "ALL" || wheelRarity === "SSR"));

  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-16 pt-6 sm:px-6">
      {/* Header */}
      <header className="mb-5 flex items-center justify-between">
        <div>
          <div className="font-title text-[12.5px] uppercase tracking-[0.35em] text-[var(--gold)]">
            Morimens
          </div>
          <h1 className="font-display text-3xl font-semibold leading-none text-[var(--text)]">
            Team Builder
          </h1>
        </div>
        <div className="font-display text-right text-xs italic text-[var(--text-dim)]">
          consult the Silver Key
        </div>
      </header>

      {/* Top-level view tabs */}
      <nav className="mb-5 flex items-center gap-2">
        {(
          [
            ["teams", "Teams"],
            ["inventory", "Inventory"],
            ["meta", "Meta"],
          ] as ["inventory" | "teams" | "meta", string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setView(key)}
            className={`font-title rounded-lg border px-4 py-2 text-xs font-semibold uppercase tracking-wider transition ${
              view === key
                ? "border-[var(--gold)] bg-[var(--gold)]/10 text-[var(--gold-bright)]"
                : "border-[var(--border)] text-[var(--text-dim)] hover:border-[var(--border-bright)] hover:text-[var(--text-muted)]"
            }`}
          >
            {label}
          </button>
        ))}
        {/* Reopens the first-visit guide. Kept beside the tabs rather than
            buried in a footer, since the whole problem is that the features it
            explains are ones people never find. */}
        <span className="ml-auto flex items-center">
          <QuickStart />
        </span>
      </nav>

      {view === "teams" && (
        <>
      {/* Controls */}
      <section className="sticky top-0 z-20 mb-5 rounded-xl border border-[var(--border)] bg-[var(--bg-2)]/85 p-3 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="uppercase tracking-wider text-[var(--text-dim)]">Arc</span>
            <Segmented
              value={roster.settings.arcRuleset}
              onChange={(v) => setArcRuleset(v)}
              options={[
                { value: "FADED_LEGACY", label: "Faded Legacy" },
                { value: "ASTRAL_REIGN", label: "Astral Reign" },
              ]}
            />
          </label>

          <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="uppercase tracking-wider text-[var(--text-dim)]">Mode</span>
            <Segmented
              value={mode}
              onChange={(v) => setMode(v)}
              options={[
                { value: "single", label: "Single Team" },
                { value: "dtide", label: "D-Tide ×5" },
              ]}
            />
          </label>

          <label
            className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-muted)]"
            title="Skip the meta teams and show other generated teams."
          >
            <input
              type="checkbox"
              checked={offMeta}
              onChange={(e) => setOffMeta(e.target.checked)}
              className="accent-[var(--gold)]"
            />
            <span className="uppercase tracking-wider text-[var(--text-dim)]">Off-meta</span>
          </label>

          <label
            className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-muted)]"
            title="융재금구 실전 클리어 기록을 점수에 반영하고, 많이 클리어된 조합(국민콤보)을 후보로 올려요. 클리어 횟수일 뿐 승률은 아니에요."
          >
            <input
              type="checkbox"
              checked={roster.settings.useUsageStats !== false}
              onChange={(e) => setUseUsageStats(e.target.checked)}
              className="accent-[var(--gold)]"
            />
            <span className="tracking-wider text-[var(--text-dim)]">실전 통계 반영</span>
          </label>

          <div className="ml-auto flex items-center gap-4">
            <span className="text-sm text-[var(--text-muted)]">
              <span className="font-semibold text-[var(--text)]">{ownedCount}</span>
              <span className="text-[var(--text-dim)]"> / {catalog.awakeners.length} owned</span>
            </span>
            <button
              onClick={generate}
              disabled={generating || ownedCount < 4}
              className="btn-key font-title rounded-md px-5 py-2 text-sm font-semibold uppercase tracking-wider"
            >
              {generating ? "Consulting…" : seenTeamKeys.length ? "Regenerate" : "Generate Teams"}
            </button>
          </div>
        </div>
        {ownedCount < 4 && mounted && (
          <p className="mt-2 text-xs text-[var(--text-dim)]">
            Mark at least 4 owned awakeners to generate a team.
          </p>
        )}
      </section>

      {/* Lineup — single working board, or five D-Tide boards */}
      {mode === "single" ? (
        <section className="mb-6">
          <FormationBoard
            title="Your Lineup"
            awakeners={catalog.awakeners}
            slots={slots}
            plans={plans}
            posseId={posseId}
            onChangeSlots={handleSlotsChange}
            gear={gearOptions}
            onChangeSlotGear={(i, patch) => {
              const id = slots[i];
              if (!id) return;
              setPlans((p) => ({ ...p, [id]: { ...p[id], ...patch } }));
            }}
            onChangePosse={(id) => setPosseId(id)}
            pinnedSlots={pinned}
            onTogglePin={(i) =>
              setPinned((prev) => prev.map((p, pi) => (pi === i ? !p : p)))
            }
            onImport={(lineup) => {
              setSlots(lineup.slots);
              setPlans(lineup.plans);
              setPosseId(lineup.posseId);
              setPinned([false, false, false, false]);
            }}
            wheelMeta={wheelMeta}
            covenantMeta={covenantMeta}
            posseMeta={posseMeta}
            onClearAll={() => {
              setSlots([null, null, null, null]);
              setPinned([false, false, false, false]);
              setPlans({});
              setPosseId(undefined);
            }}
          />
          {pinned.some(Boolean) ? (
            <p className="mt-1.5 text-[12.5px] text-[var(--text-dim)]">
              Generate keeps pinned characters and fills the empty slots.
            </p>
          ) : (
            <p className="mt-1.5 text-[12.5px] text-[var(--text-dim)]">
              Place characters on the board to pin them. Generate keeps them and fills the
              empty slots.
            </p>
          )}
        </section>
      ) : (
        <section className="mb-6 space-y-4">
          <p className="text-[12.5px] text-[var(--text-dim)]">
            D-Tide uses five teams with no shared units or wheels. Place characters on a board
            to pin them to that team. Generate keeps them and fills the rest.
          </p>
          {dtideSlots.map((s, i) => (
            <FormationBoard
              key={i}
              title={`Team ${i + 1}`}
              awakeners={catalog.awakeners}
              slots={s}
              plans={dtidePlans}
              posseId={dtidePosses[i]}
              onChangeSlots={(n) => handleDtideSlotsChange(i, n)}
              gear={gearOptions}
              onChangeSlotGear={(si, patch) => {
                const id = dtideSlots[i][si];
                if (!id) return;
                setDtidePlans((p) => ({ ...p, [id]: { ...p[id], ...patch } }));
              }}
              onChangePosse={(id) =>
                setDtidePosses((prev) => prev.map((x, xi) => (xi === i ? id : x)))
              }
              pinnedSlots={dtidePinned[i]}
              onTogglePin={(si) =>
                setDtidePinned((prev) =>
                  prev.map((board, bi) =>
                    bi === i ? board.map((p, pi) => (pi === si ? !p : p)) : board
                  )
                )
              }
              wheelMeta={wheelMeta}
              covenantMeta={covenantMeta}
              posseMeta={posseMeta}
              onClearAll={() => {
                setDtideSlots((prev) =>
                  prev.map((x, xi) => (xi === i ? [null, null, null, null] : x))
                );
                setDtidePinned((prev) =>
                  prev.map((x, xi) => (xi === i ? [false, false, false, false] : x))
                );
                setDtidePosses((prev) => prev.map((x, xi) => (xi === i ? undefined : x)));
              }}
            />
          ))}
        </section>
      )}

      {/* Results */}
      {(result || error) && (
        <section className="mb-6">
          {error && (
            <div className="rounded-lg border border-[var(--realm-caro)]/50 bg-[var(--realm-caro)]/10 p-3 text-sm text-[var(--realm-caro)]">
              {error}
            </div>
          )}
          {result && (
            <>
              {result.meta.warnings.length > 0 && (
                <ul className="mb-3 space-y-1 text-xs text-[var(--realm-chaos)]">
                  {result.meta.warnings.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              )}
              {result.teams.length > 1 && mode === "single" && (
                <div className="space-y-5">
                  <h2 className="font-title text-xs uppercase tracking-wider text-[var(--text-dim)]">
                    Alternate Teams
                  </h2>
                  {result.teams.slice(1).map((t) => (
                    <TeamFormation
                      key={`${genId}-${t.rank}`}
                      team={t}
                      awakeners={catalog.awakeners}
                      planFor={planFromAssignment}
                      wheelMeta={wheelMeta}
                      covenantMeta={covenantMeta}
                      posseMeta={posseMeta}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}
        </>
      )}

      {view === "inventory" && (
        <>
      {catalog.acquisitionItems && catalog.acquisitionItems.length > 0 && (
        <CurrencyInventory items={catalog.acquisitionItems} />
      )}

      {/* Inventory backup — export / import (no account, so this is the safety net) */}
      <section className="mb-5 rounded-xl border border-[var(--border)] bg-[var(--bg-2)]/85 p-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-title text-xs uppercase tracking-wider text-[var(--text-dim)]">
            Backup
          </span>
          <button
            onClick={exportRoster}
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)] transition hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
          >
            Export inventory
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)] transition hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
          >
            Import inventory
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            onClick={() => skeydbInputRef.current?.click()}
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text-muted)] transition hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
          >
            Import from SKeyDB
          </button>
          <input
            ref={skeydbInputRef}
            type="file"
            accept="application/json,.json,image/png,image/jpeg,image/webp"
            onChange={handleSkeydbFile}
            className="hidden"
          />
          <span className="flex items-center gap-1.5 text-[11px] text-[var(--text-dim)]">
            Your inventory saves in this browser. Export a file to back it up or
            move it to another device.
            <Hint label="Can I import from the game?">
              Not from the game itself, since it has no public API. If you track your
              collection on{" "}
              <a href="https://skeydb.com/collection" target="_blank" rel="noreferrer" className="underline">
                SKeyDB
              </a>
              , click <strong>Save to File</strong> there (not the image export), then pick
              the .json file with <strong>Import from SKeyDB</strong>. It fills in your
              owned awakeners, wheels, posses and dupes. <strong>Import inventory</strong>{" "}
              only reads files exported from this site.
            </Hint>
          </span>
        </div>
      </section>

      {/* Keeper level */}
      <section className="mb-5 rounded-xl border border-[var(--border)] bg-[var(--bg-2)]/85 p-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="uppercase tracking-wider text-[var(--text-dim)]">Keeper Lv</span>
            <input
              type="number"
              min={1}
              max={100}
              value={roster.keeperLevel}
              onChange={(e) =>
                setKeeperLevel(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
              }
              className="w-16 rounded border border-[var(--border)] bg-[var(--panel)] px-2 py-1.5 text-sm text-[var(--text)] focus:border-[var(--gold)] focus:outline-none"
            />
          </label>
          <span className="text-xs text-[var(--text-dim)]">
            Max HP ×
            <span className="ml-1 tabular-nums text-[var(--gold-bright)]">
              {keeperHpMultiplier(roster.keeperLevel).toFixed(2)}
            </span>
          </span>
          <span className="text-xs text-[var(--text-dim)]">
            Caps character level at
            <span className="ml-1 tabular-nums text-[var(--gold-bright)]">
              {Math.min(roster.keeperLevel, 90)}
            </span>
            <span className="ml-1">(before dupe cap)</span>
          </span>
        </div>
      </section>


      {/* Roster tabs */}
      <nav className="mb-3 flex items-center gap-1 border-b border-[var(--border)]">
        {(
          [
            ["awakeners", "Awakeners"],
            ["wheels", "Wheels"],
            ["covenants", "Covenants"],
            ["posses", "Posses"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`font-title -mb-px border-b-2 px-3 py-2 text-xs uppercase tracking-wider transition-colors ${
              tab === key
                ? "border-[var(--gold)] text-[var(--gold-bright)]"
                : "border-transparent text-[var(--text-dim)] hover:text-[var(--text-muted)]"
            }`}
          >
            {label}
          </button>
        ))}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search…"
          className="ml-auto mb-1.5 w-40 rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-1.5 text-sm text-[var(--text)] placeholder-[var(--text-dim)] focus:border-[var(--gold)] focus:outline-none"
        />
      </nav>

      {/* Sort + filter row */}
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {tab === "awakeners" && (
          <Select
            label="Sort"
            value={awakenerSort}
            onChange={setAwakenerSort}
            options={[
              { value: "realm", label: "Realm" },
              { value: "name", label: "Name" },
              { value: "rarity", label: "Rarity" },
              { value: "owned", label: "Owned first" },
            ]}
          />
        )}
        {tab === "wheels" && (
          <Select
            label="Sort"
            value={wheelSort}
            onChange={setWheelSort}
            options={[
              { value: "rarity", label: "Rarity → Realm" },
              { value: "realm", label: "Realm" },
              { value: "name", label: "Name" },
            ]}
          />
        )}
        {tab === "wheels" && (
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setWheelRarity("ALL")}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                wheelRarity === "ALL"
                  ? "border-[var(--silver)] text-[var(--text)]"
                  : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-bright)]"
              }`}
            >
              All
            </button>
            {WHEEL_RARITY_GROUPS.map((g) => (
              <button
                key={g.key}
                onClick={() => setWheelRarity(g.key)}
                className={`rounded-full border px-3 py-1 text-xs transition ${
                  wheelRarity === g.key
                    ? "border-[var(--gold)] text-[var(--gold-bright)]"
                    : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-bright)]"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        )}

        <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
          <input
            type="checkbox"
            checked={ownedOnly}
            onChange={(e) => setOwnedOnly(e.target.checked)}
            className="accent-[var(--gold)]"
          />
          Owned only
        </label>

        {showRealmFilter && (
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setRealmFilter("ALL")}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                realmFilter === "ALL"
                  ? "border-[var(--silver)] text-[var(--text)]"
                  : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-bright)]"
              }`}
            >
              All Realms
            </button>
            {REALMS.map((r) => (
              <button
                key={r.key}
                onClick={() => setRealmFilter(r.key)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${
                  realmFilter === r.key
                    ? "text-[var(--text)]"
                    : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-bright)]"
                }`}
                style={realmFilter === r.key ? { borderColor: r.color } : undefined}
              >
                <RealmSigil realm={r.key} size={14} />
                {r.label}
              </button>
            ))}
          </div>
        )}

        <div className="ml-auto">
          <OwnControl
            count={ownControl.count}
            total={ownControl.total}
            onAll={ownControl.onAll}
            onNone={ownControl.onNone}
          />
        </div>
      </div>

      {/* Awakener grid */}
      {tab === "awakeners" && (
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
          {filteredAwakeners.map((a) => {
            const entry = roster.awakeners[a.id];
            return (
              <AwakenerCard
                key={a.id}
                item={a}
                owned={mounted ? !!entry?.owned : false}
                enlighten={(entry?.enlightenSlot as EnlightenSlot) ?? "E0"}
                onToggle={() => setAwakenerOwned(a.id, !entry?.owned)}
                onEnlighten={(slot) => setEnlightenLevel(a.id, slot, entry?.enlightenCopies ?? 0)}
                onDetails={() =>
                  setDetail({
                    kind: "awakener",
                    id: a.id,
                    name: a.name,
                    realm: a.realm,
                    rarity: a.rarity,
                    isDivineRealm: a.isDivineRealm,
                    isLemurian: a.isLemurian,
                  })
                }
              />
            );
          })}
        </div>
      )}

      {/* Wheels */}
      {tab === "wheels" && (() => {
        const renderTile = (w: (typeof filteredWheels)[number]) => {
          const owned = mounted ? !!roster.wheels[w.id]?.owned : false;
          return (
            <GearTile
              key={w.id}
              id={w.id}
              name={w.name}
              category="wheels"
              realm={w.realm}
              owned={owned}
              mainstat={
                wheelMainstatText(w.id, roster.wheels[w.id]?.stackLevel ?? 0) ??
                (w.mainstatKey ? MAINSTAT_LABEL[w.mainstatKey] ?? w.mainstatKey : undefined)
              }
              effect={wheelEffectText(w.id, roster.keeperLevel)}
              onToggle={() => setWheelOwned(w.id, !owned)}
              onDetails={() =>
                setDetail({ kind: "wheel", id: w.id, name: w.name, realm: w.realm, rarity: w.rarity })
              }
            />
          );
        };
        const grouped = wheelSort === "rarity" && wheelRarity === "ALL";
        if (!grouped) {
          return (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {filteredWheels.map(renderTile)}
            </div>
          );
        }
        return (
          <div className="space-y-6">
            {WHEEL_RARITY_GROUPS.map((g) => {
              const inGroup = filteredWheels.filter((w) => w.rarity === g.key);
              if (inGroup.length === 0) return null;
              return (
                <div key={g.key}>
                  <div className="mb-2 flex items-center gap-2">
                    <h4 className="font-title text-xs uppercase tracking-wider text-[var(--gold-bright)]">
                      {g.label}
                    </h4>
                    <span className="text-xs text-[var(--text-dim)]">{inGroup.length}</span>
                    <div className="gold-rule ml-1 flex-1" />
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {inGroup.map(renderTile)}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* Covenants */}
      {tab === "covenants" && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filteredCovenants.map((c) => {
            const owned = mounted ? !!roster.covenants[c.id]?.owned : false;
            return (
              <GearTile
                key={c.id}
                id={c.id}
                name={c.name}
                category="covenants"
                owned={owned}
                mainstat={covenantCategoryText(c.id) ?? c.mainstat}
                onToggle={() => setCovenantOwned(c.id, !owned)}
                onDetails={() => setDetail({ kind: "covenant", id: c.id, name: c.name })}
              />
            );
          })}
        </div>
      )}

      {/* Posses */}
      {tab === "posses" && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredPosses.map((p) => {
            const unlocked = mounted ? !!roster.posses[p.id]?.unlocked : false;
            return (
              <GearTile
                key={p.id}
                id={p.id}
                name={p.name}
                category="posses"
                realm={p.realm}
                owned={unlocked}
                effect={posseEffectText(p.id, roster.keeperLevel) ?? p.effect}
                badge={p.hasCharacterBonus ? "Character bonus" : undefined}
                badgeColor="var(--gold)"
                onToggle={() => setPosseUnlocked(p.id, !unlocked)}
              />
            );
          })}
        </div>
      )}
        </>
      )}

      {view === "meta" && (
        <MetaPanel
          catalog={catalog}
          planFor={planFromAssignment}
          wheelMeta={wheelMeta}
          covenantMeta={covenantMeta}
          posseMeta={posseMeta}
          onOpenDetail={(id) => {
            const a = catalog.awakeners.find((x) => x.id === id);
            if (!a) return;
            setDetail({
              kind: "awakener",
              id: a.id,
              name: a.name,
              realm: a.realm,
              rarity: a.rarity,
              isDivineRealm: a.isDivineRealm,
              isLemurian: a.isLemurian,
            });
          }}
        />
      )}

      {detail && <DetailModal target={detail} onClose={() => setDetail(null)} />}
    </main>
  );
}