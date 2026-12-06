/* Outbound links from the detail modal.

SKeyDB: every awakener, wheel, posse and covenant in db/*.json carries SKeyDB's
own `route.canonicalPath`, so the database link is exact.

Handbook: guide pages live at mythag.net/handbook/awakeners/<slug>/. The slug
is the lowercase name, with variants written as "g" + base name ("Murphy:
Fauxborn" → gmurphy). HANDBOOK_GUIDE_SLUGS lists the guides that exist, so a
new awakener without a guide yet gets no button instead of a dead link. Add
the slug here when a guide is published. */

export const SKEYDB_ORIGIN = "https://skeydb.com";
export const HANDBOOK_ORIGIN = "https://mythag.net/handbook";

export const HANDBOOK_GUIDE_SLUGS: ReadonlySet<string> = new Set([
  "24", "agrippa", "aigis", "alva", "arachne", "aurita", "caecus", "caraboo",
  "casiah", "castor", "celeste", "clementine", "corposant", "daffodil", "doll",
  "doresain", "erica", "faint", "faros", "gdoll", "ghelot", "glotan", "gmurphy",
  "gogier", "goliath", "gramona", "gtulu", "hameln", "helot", "horla", "jenkin",
  "karen", "kathigu-ra", "leigh", "lily", "liz", "lotan", "miryam", "mouchette",
  "murphy", "nautila", "nymphaea", "ogier", "pandia", "pickman", "pollux",
  "pontos", "ramona", "ryker", "salvador", "sanga", "saya", "sorel", "tawil",
  "thais", "tinct", "tulu", "uvhash", "vivian", "vortice", "wanda", "winkle", "xu",
]);

export interface ExternalLinks {
  skeydb?: string;
  handbook?: string;
}

export function handbookSlug(name: string): string {
  let n = name.replace(/["“”]/g, "").trim();
  if (n.includes(":")) n = "g" + n.split(":")[0].trim();
  return n.toLowerCase().replace(/\s+/g, "-");
}

export function handbookUrl(awakenerName: string): string | undefined {
  const slug = handbookSlug(awakenerName);
  return HANDBOOK_GUIDE_SLUGS.has(slug) ? `${HANDBOOK_ORIGIN}/awakeners/${slug}/` : undefined;
}

export function skeydbUrl(route?: { canonicalPath?: string } | null): string | undefined {
  const path = route?.canonicalPath;
  return path && path.startsWith("/") ? `${SKEYDB_ORIGIN}${path}` : undefined;
}

export function externalLinks(
  kind: "awakener" | "wheel" | "covenant" | "posse",
  entity: { name: string; route?: { canonicalPath?: string } | null }
): ExternalLinks {
  return {
    skeydb: skeydbUrl(entity.route),
    handbook: kind === "awakener" ? handbookUrl(entity.name) : undefined,
  };
}
