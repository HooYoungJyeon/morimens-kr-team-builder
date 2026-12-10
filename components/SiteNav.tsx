"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS: [string, string][] = [
  ["/", "덱 추천"],
  ["/stats", "융재금구 통계"],
  ["/stats/parties", "파티 조합"],
];

/** Top bar shared by the team builder and the statistics pages. */
export default function SiteNav() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path === href);
  return (
    <div className="border-b border-[var(--border)] bg-[var(--bg-2)]/80">
      <nav className="mx-auto flex max-w-[1400px] items-center gap-1 overflow-x-auto px-4 py-2 sm:px-6">
        <span className="font-title mr-3 text-[11px] uppercase tracking-[0.3em] text-[var(--gold)]">망각전야</span>
        {LINKS.map(([href, label]) => (
          <Link
            key={href}
            href={href}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition ${
              active(href)
                ? "bg-[var(--gold)]/10 text-[var(--gold-bright)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
