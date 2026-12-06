import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { externalLinks, handbookSlug, handbookUrl, HANDBOOK_GUIDE_SLUGS } from "@/lib/external-links";

const db = (f: string) => Object.values(JSON.parse(readFileSync(`db/${f}.json`, "utf8"))) as {
  name: string;
  route?: { canonicalPath?: string };
}[];

describe("external links", () => {
  it("maps names to handbook slugs, variants as g + base", () => {
    expect(handbookSlug('"24"')).toBe("24");
    expect(handbookSlug("Murphy: Fauxborn")).toBe("gmurphy");
    expect(handbookSlug("Kathigu-Ra")).toBe("kathigu-ra");
    expect(handbookUrl("Tulu: Godking")).toBe("https://mythag.net/handbook/awakeners/gtulu/");
    expect(handbookUrl("Someone New")).toBeUndefined();
  });

  it("every awakener has a handbook guide, and every guide slug is an awakener", () => {
    const slugs = db("awakeners").map((a) => handbookSlug(a.name));
    for (const s of slugs) expect(HANDBOOK_GUIDE_SLUGS.has(s), s).toBe(true);
    for (const s of HANDBOOK_GUIDE_SLUGS) expect(slugs, s).toContain(s);
  });

  it("every awakener, wheel, posse and covenant links to SKeyDB", () => {
    for (const [file, kind] of [
      ["awakeners", "awakener"],
      ["wheels", "wheel"],
      ["posses", "posse"],
      ["covenants", "covenant"],
    ] as const) {
      for (const e of db(file)) {
        const links = externalLinks(kind, e);
        expect(links.skeydb, e.name).toMatch(/^https:\/\/skeydb\.com\/database\//);
        if (kind !== "awakener") expect(links.handbook).toBeUndefined();
      }
    }
  });
});
