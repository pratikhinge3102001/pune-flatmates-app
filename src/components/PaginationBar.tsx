"use client";

export function PaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  label = "items",
  scrollToTop = true,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  label?: string;
  scrollToTop?: boolean;
}) {
  if (totalItems === 0) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  function go(p: number) {
    const clamped = Math.max(1, Math.min(totalPages, p));
    if (clamped === page) return;
    onPageChange(clamped);
    if (scrollToTop && typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  // Build compact page number list: [1, '...', page-1, page, page+1, '...', totalPages]
  const pages: (number | "dots")[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (page > 3) pages.push("dots");
    const from = Math.max(2, page - 1);
    const to = Math.min(totalPages - 1, page + 1);
    for (let i = from; i <= to; i++) pages.push(i);
    if (page < totalPages - 2) pages.push("dots");
    pages.push(totalPages);
  }

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
      <div className="text-xs text-slate-500 dark:text-slate-400">
        Showing <strong className="text-slate-800 dark:text-slate-200">{start}–{end}</strong> of{" "}
        <strong className="text-slate-800 dark:text-slate-200">{totalItems}</strong> {label}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1 flex-wrap justify-center">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => go(page - 1)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition"
          >
            ← Prev
          </button>

          {pages.map((p, idx) =>
            p === "dots" ? (
              <span key={`dots-${idx}`} className="px-1.5 text-xs text-slate-400">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => go(p)}
                className={`min-w-[32px] px-2.5 py-1.5 rounded-lg text-xs font-bold border transition ${
                  p === page
                    ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                {p}
              </button>
            )
          )}

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => go(page + 1)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition"
          >
            Next →
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => typeof window !== "undefined" && window.scrollTo({ top: 0, behavior: "smooth" })}
        className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline"
      >
        ↑ Back to top
      </button>
    </div>
  );
}
