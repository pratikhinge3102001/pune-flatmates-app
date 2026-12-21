"use client";

import { osmEmbedUrl, resolveCoords } from "@/lib/format";

interface Props {
  title: string;
  address: string;
  channelSlug: string;
  latitude?: number | null;
  longitude?: number | null;
  compact?: boolean;
  onClose?: () => void;
}

export function LocationMap({ title, address, channelSlug, latitude, longitude, compact = false, onClose }: Props) {
  const [lat, lng] = resolveCoords({ latitude, longitude, channel_slug: channelSlug });
  return (
    <section
      className={`overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${
        compact ? "rounded-xl" : "rounded-2xl shadow-sm mb-4"
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-teal-50 dark:bg-teal-950/60 border-b border-teal-200 dark:border-teal-800">
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-xs sm:text-sm text-teal-900 dark:text-teal-100 truncate">📍 {title}</div>
          <div className="text-[11px] text-teal-700 dark:text-teal-300 truncate">{address}</div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] font-semibold px-2 py-1 rounded-md border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900 text-teal-900 dark:text-teal-100 hover:bg-teal-100 dark:hover:bg-slate-800 shrink-0"
          >
            Close
          </button>
        )}
      </div>
      <iframe
        title={`Map for ${title}`}
        src={osmEmbedUrl(lat, lng)}
        className={`w-full border-0 block ${compact ? "h-44" : "h-64"}`}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
    </section>
  );
}
