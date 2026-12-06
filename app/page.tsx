import { getAcquisitionCatalog } from '@/lib/db'
import { getAwakeners, getWheels, getCovenants, getPosses } from "@/lib/db";
import RosterBuilder, { type Catalog } from "@/components/RosterBuilder";

// The DB is read from disk at request time; render dynamically.
export const dynamic = "force-dynamic";

export default function Home() {
  const awakeners = getAwakeners();
  const wheels = getWheels();
  const covenants = getCovenants();
  const posses = getPosses();

  // Lightweight projection sent to the client — no heavy descriptions/skills.
  const catalog: Catalog = {
    awakeners: Object.values(awakeners).map((a) => ({
      id: a.id,
      name: a.name,
      realm: a.realm,
      rarity: a.rarity,
      type: a.type,
      roles: a.annotation?.teamRoles ?? [],
      isDivineRealm: !!a.isDivineRealm,
      isLemurian: !!a.isLemurian,
      // Investment guidance shown on the card itself, so a player can see where
      // to stop without opening the detail modal or the Meta tab.
      viabilityFloor: a.annotation?.viabilityFloor ?? "E0",
      enlightenBreakpoints: a.annotation?.enlightenBreakpoints ?? [],
    })),
    wheels: Object.values(wheels).map((w) => ({
      id: w.id,
      name: w.name,
      realm: w.realm,
      rarity: w.rarity,
    })),
    covenants: Object.values(covenants).map((c) => ({
      id: c.id,
      name: c.name,
    })),
    posses: Object.values(posses).map((p) => ({
      id: p.id,
      name: p.name,
      realm: p.realm,
      hasCharacterBonus: p.hasCharacterBonus,
    })),
    // Acquisition items, so the Inventory tab can offer counts and the Meta tab
    // can route each recommendation to something that would actually grant it.
    acquisitionItems: getAcquisitionCatalog().items,
  };

  return (
    <>
      <RosterBuilder catalog={catalog} />
      <footer className="mx-auto max-w-[1400px] px-6 pb-10 pt-4 text-center text-xs leading-relaxed text-[var(--text-dim)]">
        <div className="gold-rule mx-auto mb-4 h-px w-40" />
        Unofficial fan project, not affiliated with Qookka Games. Character art and
        in-game assets are © Qookka Games.
        <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1">
          <a href="https://skeydb.com" target="_blank" rel="noreferrer" className="underline hover:text-[var(--gold-bright)]">
            SKeyDB
          </a>
          <a href="https://mythag.net/handbook/" target="_blank" rel="noreferrer" className="underline hover:text-[var(--gold-bright)]">
            New Player Handbook
          </a>
        </div>
      </footer>
    </>
  );
}