"use client";

import { useState } from "react";
import type { AiRiskLevel } from "@/lib/types";

export function AiRiskBadge({
  level,
  reasons,
  onRerun,
  busy = false,
}: {
  level?: AiRiskLevel | null;
  reasons?: string[];
  onRerun?: () => void;
  busy?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  const badgeStyle =
    level === "high"
      ? "bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300 border-red-200 dark:border-red-900"
      : level === "medium"
        ? "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-200 dark:border-amber-900"
        : level === "low"
          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900"
          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700";

  const label = level ? `AI: ${level[0].toUpperCase()}${level.slice(1)}` : "AI: Unchecked";

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => reasons && reasons.length > 0 && setExpanded((prev) => !prev)}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeStyle}`}
        >
          <span>🤖 {label}</span>
          {reasons && reasons.length > 0 && <span>({reasons.length}) {expanded ? "▴" : "▾"}</span>}
        </button>
        {onRerun && (
          <button
            type="button"
            disabled={busy}
            onClick={onRerun}
            className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline disabled:opacity-50"
          >
            {busy ? "Checking..." : "Re-run AI Check"}
          </button>
        )}
      </div>

      {expanded && reasons && reasons.length > 0 && (
        <ul className="list-disc pl-4 text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg p-2 space-y-0.5">
          {reasons.map((r, idx) => (
            <li key={idx}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
