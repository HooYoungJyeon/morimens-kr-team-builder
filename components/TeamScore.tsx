"use client";

/* Team score, with the arithmetic behind it one click away.

   A bare number would be worse than nothing here — nobody can tell whether
   1.08 is good, and a score with no visible derivation invites people to treat
   it as authoritative. So the chip carries calibration (what a random four
   scores versus a curated comp) and the panel shows every term that produced
   the total, in the order they are applied, with a note on what moves each one.

   The point is debuggability: when the engine ranks something strangely, the
   breakdown should make it obvious which term is responsible. */

import { useRef, useState } from "react";
import type { ScoreComponent } from "@/lib/types";
import Popover from "./Popover";

/* Calibration measured against the current scorer: a random four scores about
   0.31-0.47, the twelve curated comps score 1.03-1.16 with every member at E0,
   and 1.23-1.37 fully invested. Bands are deliberately coarse — this is a
   relative ranking signal, not a rating anyone should optimise against. */
function band(score: number): { label: string; className: string } {
  if (score >= 1.2)
    return {
      label: "Strong",
      className: "border-[var(--gold)] bg-[var(--gold)]/15 text-[var(--gold-bright)]",
    };
  if (score >= 1.0)
    return {
      label: "Solid",
      className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
    };
  if (score >= 0.7)
    return {
      label: "Workable",
      className: "border-[var(--border-bright)] bg-[var(--bg-3)] text-[var(--text-muted)]",
    };
  return {
    label: "Loose",
    className: "border-[var(--realm-caro)]/50 bg-[var(--realm-caro)]/10 text-[var(--realm-caro)]",
  };
}

export default function TeamScore({
  score,
  breakdown,
  memberCount,
  compact = false,
}: {
  score: number;
  breakdown?: ScoreComponent[];
  /** Below four, the score is not comparable with a full team. */
  memberCount?: number;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tone = band(score);
  const partial = typeof memberCount === "number" && memberCount < 4;

  return (
    <span ref={anchorRef} className="inline-flex items-center gap-1.5">
      <span
        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider tabular-nums ${tone.className}`}
      >
        {score.toFixed(2)}
        {!compact && ` · ${tone.label}`}
      </span>
      <button
        type="button"
        aria-label="How is this score calculated?"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border-bright)] text-[10px] font-bold leading-none text-[var(--text-dim)] transition hover:border-[var(--gold)] hover:text-[var(--gold-bright)]"
      >
        ?
      </button>

      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        label="Score breakdown"
      >
        <div className="font-title mb-1 text-[11px] uppercase tracking-wider text-[var(--gold-bright)]">
          Team score {score.toFixed(2)}
        </div>

        <p className="mb-2 text-[11px] leading-relaxed text-[var(--text-dim)]">
          The generator ranks teams by this number. A random four scores around 0.3–0.5.
          Meta teams score about 1.05 at E0 and about 1.3 fully invested. Use it to compare
          lineups, not as a target.
        </p>

        {partial && (
          <p className="mb-2 rounded border border-[var(--realm-caro)]/40 bg-[var(--realm-caro)]/5 p-1.5 text-[11px] text-[var(--realm-caro)]">
            Only {memberCount} slot{memberCount === 1 ? "" : "s"} filled. Investment is
            averaged, so this can&apos;t be compared with a full team.
          </p>
        )}

        {breakdown && breakdown.length > 0 && (
          <div className="divide-y divide-[var(--border)]">
            {breakdown.map((c) => (
              <div key={c.label} className="py-1.5">
                <div className="flex items-baseline gap-2">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                    {c.label}
                  </span>
                  <span
                    className={`ml-auto text-[11px] tabular-nums ${
                      c.value > 0
                        ? "text-emerald-400"
                        : c.value < 0
                          ? "text-[var(--realm-caro)]"
                          : "text-[var(--text-dim)]"
                    }`}
                  >
                    {c.value > 0 ? "+" : ""}
                    {c.value.toFixed(2)}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] leading-relaxed text-[var(--text-dim)]">
                  {c.detail}
                </p>
              </div>
            ))}
          </div>
        )}

        <p className="mt-2 border-t border-[var(--border)] pt-2 text-[10px] leading-relaxed text-[var(--text-dim)]">
          The score only knows the pairings and roles in the team data. If a strong team
          scores low, a pairing or role is probably missing. Please report it.
        </p>
      </Popover>
    </span>
  );
}
