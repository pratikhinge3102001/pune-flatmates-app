import { CHANNELS, PG_OCCUPANT_OPTIONS, PG_SHARING_OPTIONS } from "./constants";
import type { Listing } from "./types";

export function fmtINR(n: number): string {
  return "₹" + Number(n || 0).toLocaleString("en-IN");
}

export function roomLabel(t: string): string {
  return (
    ({
      private: "Private Room",
      shared: "Shared Room",
      master: "Master Bedroom",
      full_flat: "Full Flat",
    } as Record<string, string>)[t] || t
  );
}

export function furnishLabel(f: string): string {
  return (
    ({
      unfurnished: "Unfurnished",
      semi_furnished: "Semi-Furnished",
      fully_furnished: "Fully Furnished",
    } as Record<string, string>)[f] || f
  );
}

export function genderLabel(g: string): string {
  return (
    ({
      any: "Any Gender",
      male: "Male Only",
      female: "Female Only",
    } as Record<string, string>)[g] || g
  );
}

export function pgSharingLabel(s?: string | null): string {
  if (!s) return "PG Sharing";
  return PG_SHARING_OPTIONS.find((o) => o.id === s)?.label || s;
}

export function pgOccupantLabel(o?: string | null): string {
  if (!o) return "Students & Working";
  return PG_OCCUPANT_OPTIONS.find((opt) => opt.id === o)?.label || o;
}

export function formatPublicAddress(l: Pick<Listing, "landmark" | "city" | "state" | "pincode" | "country">): string {
  return [
    l.landmark ? `Near ${l.landmark}` : "",
    `${l.city}, ${l.state} - ${l.pincode}`,
    l.country,
  ]
    .filter(Boolean)
    .join(", ");
}

export function formatFullAddress(l: Pick<Listing, "address_line1" | "address_line2" | "landmark" | "city" | "state" | "pincode" | "country">): string {
  return [
    l.address_line1,
    l.address_line2 || "",
    l.landmark ? `Landmark: ${l.landmark}` : "",
    `${l.city}, ${l.state} - ${l.pincode}`,
    l.country,
  ]
    .filter(Boolean)
    .join(", ");
}

export function resolveCoords(l: { latitude?: number | null; longitude?: number | null; channel_slug?: string }): [number, number] {
  if (l.latitude && l.longitude) return [l.latitude, l.longitude];
  const ch = CHANNELS.find((c) => c.slug === l.channel_slug);
  return ch ? [ch.lat, ch.lng] : [18.5204, 73.8567];
}

export function osmEmbedUrl(lat: number, lng: number): string {
  const d = 0.009;
  const bbox = `${(lng - d).toFixed(5)},${(lat - d).toFixed(5)},${(lng + d).toFixed(5)},${(lat + d).toFixed(5)}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lng}`;
}
