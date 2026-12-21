export function VerifiedBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Verified by Admin"
      className={`inline-flex items-center gap-1 h-6 px-2.5 rounded-full text-[11px] font-bold leading-none bg-teal-100 text-teal-800 dark:bg-teal-950/80 dark:text-teal-300 border border-teal-200/70 dark:border-teal-800/70 whitespace-nowrap ${className}`}
    >
      <svg className="w-3 h-3 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.857-9.809a.75.75 0 0 0-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 1 0-1.06 1.061l2.5 2.5a.75.75 0 0 0 1.137-.089l4-5.5Z"
          clipRule="evenodd"
        />
      </svg>
      <span>Verified</span>
    </span>
  );
}
