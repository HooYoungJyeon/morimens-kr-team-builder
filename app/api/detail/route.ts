/** GET /api/detail?kind=awakener&id=awakener-0001

Lazy-loads the full effect text for a single entity so the roster grid can stay
light (it only ships names + realm + rarity) while the detail modal gets the
rich, scaling descriptions on demand. Node runtime — reads db/*.json from disk. */

import { NextResponse } from "next/server";
import {
  getAwakener,
  getAwakeners,
  getWheel,
  getCovenant,
  getPosse,
  getBisData,
  getWheelStarFloors,
} from "@/lib/db";
import { bisTierRank } from "@/lib/bis-client";
import { publicNote } from "@/lib/public-text";
import { externalLinks } from "@/lib/external-links";
import { resolveSubstatPriority } from "@/lib/substats";
import type { EnrichedAwakener } from "@/lib/types";
import { RECORD_SLOT_TO_ROSTER } from "@/lib/enlighten";
import type { EnlightenSlot } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SKILL_ORDER: Record<string, number> = {
  Strike: 0,
  Defense: 1,
  Skill1: 2,
  Skill2: 3,
  Rouse: 4,
  Exalt: 5,
  OverExalt: 6,
};

/** SKeyDB's ordered substat groups for an awakener's primary build. */
function skeySubstatGroups(a: EnrichedAwakener | undefined): string[][] {
  const build = a?.build;
  if (!build?.builds?.length) return [];
  const v = build.builds.find((b) => b.id === build.primaryBuildId) ?? build.builds[0];
  return v.substatPriorityGroups ?? [];
}

/**
 * Everyone who wants this covenant set, with the substats they want on it.
 * BiS variants first; awakeners with no BiS entry fall back to SKeyDB's
 * recommendedCovenantIds. The client keeps the owned ones and ranks them
 * against each copy's rolled substats, since the roster never reaches here.
 */
function substatWantsFor(covenantId: string) {
  const awakeners = getAwakeners();
  const bis = getBisData();
  const out: { awakenerId: string; awakenerName: string; variant: string; substats: string[] }[] = [];
  for (const a of Object.values(awakeners)) {
    const variants = bis[a.id]?.variants ?? [];
    if (variants.length) {
      for (const v of variants) {
        if (!(v.covenants ?? []).some((c) => c.covenantId === covenantId)) continue;
        const substats = resolveSubstatPriority(v.preferredStats, skeySubstatGroups(a));
        if (substats.length) out.push({ awakenerId: a.id, awakenerName: a.name, variant: v.variant, substats });
      }
      continue;
    }
    const build = a.build;
    const primary = build?.builds?.find((b) => b.id === build.primaryBuildId) ?? build?.builds?.[0];
    if (primary?.recommendedCovenantIds?.includes(covenantId)) {
      const substats = resolveSubstatPriority([], primary.substatPriorityGroups);
      if (substats.length) out.push({ awakenerId: a.id, awakenerName: a.name, variant: primary.label, substats });
    }
  }
  return out.sort((x, y) => x.awakenerName.localeCompare(y.awakenerName));
}

/** Every character/variant that lists this wheel in db/bis.json. */
function bisUsersOf(wheelId: string) {
  const awakeners = getAwakeners();
  const out: {
    awakenerId: string;
    awakenerName: string;
    variant: string;
    tier: string;
  }[] = [];

  for (const entry of Object.values(getBisData())) {
    for (const variant of entry.variants ?? []) {
      for (const w of variant.wheels ?? []) {
        if (w.wheelId !== wheelId) continue;
        out.push({
          awakenerId: entry.awakenerId,
          awakenerName: awakeners[entry.awakenerId]?.name ?? entry.awakenerId,
          variant: variant.variant,
          tier: w.tier,
        });
      }
    }
  }

  return out.sort(
    (a, b) => bisTierRank(a.tier) - bisTierRank(b.tier) || a.awakenerName.localeCompare(b.awakenerName)
  );
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const kind = searchParams.get("kind");
  const id = searchParams.get("id");

  if (!kind || !id) {
    return NextResponse.json({ error: "kind and id are required." }, { status: 400 });
  }

  try {
    if (kind === "awakener") {
      const a = getAwakener(id);
      if (!a) return NextResponse.json({ error: "Not found." }, { status: 404 });

      const enlightens = (a.enlightens ?? [])
        .map((e) => ({
          id: e.id,
          name: e.name,
          slot: (RECORD_SLOT_TO_ROSTER[e.slot] ?? e.slot) as EnlightenSlot,
          descriptionTemplate: e.descriptionTemplate,
          descriptionArgs: e.descriptionArgs ?? {},
        }))
        .sort(
          (x, y) =>
            (["E1", "E2", "E3", "OE", "AA"].indexOf(x.slot) ?? 9) -
            (["E1", "E2", "E3", "OE", "AA"].indexOf(y.slot) ?? 9)
        );

      const skills = (a.skills ?? [])
        .map((s) => ({
          id: s.id,
          name: s.name,
          slot: s.slot,
          cost: s.cost ?? null,
          cardKeywords: s.cardKeywords ?? [],
          descriptionTemplate: s.descriptionTemplate,
          descriptionArgs: s.descriptionArgs ?? {},
          upgrades: (s.upgrades ?? []).map((u) => ({
            upgraderType: u.upgraderType,
            upgraderSlot: u.upgraderSlot,
            patch: u.patch
              ? {
                  descriptionTemplate: u.patch.descriptionTemplate,
                  descriptionArgs: u.patch.descriptionArgs,
                }
              : undefined,
          })),
        }))
        .sort((x, y) => (SKILL_ORDER[x.slot] ?? 9) - (SKILL_ORDER[y.slot] ?? 9));

      const talents = (a.talents ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        family: t.family,
        maxLevel: t.maxLevel,
        defaultMaxed: !!t.defaultMaxed,
        descriptionTemplate: t.descriptionTemplate,
        descriptionArgs: t.descriptionArgs ?? {},
      }));

      return NextResponse.json({
        kind,
        id: a.id,
        name: a.name,
        links: externalLinks("awakener", a),
        realm: a.realm,
        type: a.type,
        faction: a.faction,
        rarity: a.rarity,
        isDivineRealm: !!a.isDivineRealm,
        isLemurian: !!a.isLemurian,
        searchTags: a.searchTags ?? [],
        // Run through publicNote so repo-internal provenance (who made a call,
        // which guide it came from) never reaches the modal.
        annotationNotes: publicNote(a.annotation?.notes),
        teamRoles: a.annotation?.teamRoles ?? [],
        // Investment guidance. The roster grid already had this from
        // app/page.tsx, but the detail modal fetches its own payload and so was
        // the one surface that showed the enlighten track without ever saying
        // which nodes are worth paying for.
        viabilityFloor: a.annotation?.viabilityFloor ?? "E0",
        enlightenBreakpoints: a.annotation?.enlightenBreakpoints ?? [],
        tier: a.annotation?.tier ?? null,
        bisVariants: (getBisData()[a.id]?.variants ?? []).map((v) => ({
          variant: v.variant,
          wheels: (v.wheels ?? []).map((w) => ({
            tier: w.tier,
            wheelId: w.wheelId,
            wheelName: w.wheelName,
          })),
          covenants: (v.covenants ?? []).map((c) => ({
            covenantId: c.covenantId,
            covenantName: c.covenantName,
          })),
          preferredStats: v.preferredStats ?? [],
          // Ordered substat keys for this variant's covenants (lib/substats.ts).
          substats: resolveSubstatPriority(v.preferredStats, skeySubstatGroups(a)),
        })),
        enlightens,
        skills,
        talents,
        primaryScalingBase: a.primaryScalingBase ?? null,
        statScaling: a.statScaling ?? null,
        baseStatsLv1: a.baseStatsLv1 ?? null,
      });
    }

    if (kind === "wheel") {
      const w = getWheel(id);
      if (!w) return NextResponse.json({ error: "Not found." }, { status: 404 });
      return NextResponse.json({
        kind,
        id: w.id,
        name: w.name,
        links: externalLinks("wheel", w),
        rarity: w.rarity,
        realm: w.realm,
        mainstatKey: w.mainstatKey,
        ownerAwakenerName: w.ownerAwakenerName ?? null,
        isMythic: !!w.isMythic,
        isNWheel: !!w.isNWheel,
        hasCombatEffect: !!w.hasCombatEffect,
        descriptionTemplate: w.descriptionTemplate ?? "",
        descriptionArgs: w.descriptionArgs ?? {},
        lore: w.lore ?? null,
        // Reverse BiS lookup: every character/variant this wheel is listed on.
        // Sorted BiS-first so the strongest claim reads at the top.
        bisFor: bisUsersOf(w.id),
        starFloor: getWheelStarFloors()[w.id]?.starFloor ?? null,
        starFloorNote: publicNote(getWheelStarFloors()[w.id]?.note),
      });
    }

    if (kind === "covenant") {
      const c = getCovenant(id);
      if (!c) return NextResponse.json({ error: "Not found." }, { status: 404 });
      return NextResponse.json({
        kind,
        id: c.id,
        name: c.name,
        links: externalLinks("covenant", c),
        acquisitionSource: c.acquisitionSource ?? null,
        lore: c.lore ?? null,
        setEffects: (c.setEffects ?? []).map((e) => ({
          set: e.set,
          descriptionTemplate: e.descriptionTemplate,
          descriptionArgs: e.descriptionArgs ?? {},
        })),
        // Bind targets for the 2.6.0 binding menu. The whole catalog, sorted by
        // name — the client filters to what the player owns, since the roster
        // lives in localStorage and never reaches the server.
        substatWants: substatWantsFor(c.id),
        bindTargets: Object.values(getAwakeners())
          .map((a) => ({ id: a.id, name: a.name }))
          .sort((x, y) => x.name.localeCompare(y.name)),
      });
    }

    if (kind === "posse") {
      const p = getPosse(id);
      if (!p) return NextResponse.json({ error: "Not found." }, { status: 404 });
      return NextResponse.json({
        kind,
        id: p.id,
        name: p.name,
        links: externalLinks("posse", p),
        realm: p.realm,
        acquisitionSource: p.acquisitionSource ?? null,
        lore: p.lore ?? null,
        hasCharacterBonus: !!p.hasCharacterBonus,
        characterBonusFor: p.characterBonusFor ?? null,
        descriptionTemplate: p.descriptionTemplate ?? "",
        descriptionArgs: p.descriptionArgs ?? {},
      });
    }

    return NextResponse.json({ error: `Unknown kind "${kind}".` }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Failed to load detail." }, { status: 500 });
  }
}