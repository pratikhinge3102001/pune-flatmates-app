import { CHANNELS } from "@/lib/constants";
import { geocodeAddress } from "@/lib/geocode";
import { INDIA_CITIES } from "@/lib/india-cities";

export interface ResolvedLocation {
  lat: number;
  lon: number;
  city: string;
  state: string;
  localityLabel: string;
}

/**
 * Resolves any Indian city + locality (e.g. "Koramangala" + "Bengaluru",
 * "Hinjewadi" + "Pune", or just "Jaipur") to coordinates & normalized city/state.
 */
export async function resolveIndiaLocation(
  rawLocality: string,
  rawCity?: string,
  explicitLat?: number,
  explicitLon?: number
): Promise<ResolvedLocation | null> {
  const locality = rawLocality.trim();
  const cityInput = (rawCity || "").trim();

  // Identify matching Indian city hub (if any)
  const combined = `${locality} ${cityInput}`.toLowerCase();
  const matchedCityHub = INDIA_CITIES.find(
    (c) =>
      c.name.toLowerCase() === cityInput.toLowerCase() ||
      c.slug === cityInput.toLowerCase() ||
      c.name.toLowerCase() === locality.toLowerCase() ||
      c.slug === locality.toLowerCase()
  );

  const resolvedCity =
    cityInput ||
    matchedCityHub?.name ||
    (CHANNELS.some((c) => c.name.toLowerCase() === locality.toLowerCase()) ? "Pune" : "");
  const resolvedState = matchedCityHub?.state || (resolvedCity.toLowerCase() === "pune" ? "Maharashtra" : "India");

  if (Number.isFinite(explicitLat) && Number.isFinite(explicitLon)) {
    return {
      lat: Number(explicitLat),
      lon: Number(explicitLon),
      city: resolvedCity || "India",
      state: resolvedState,
      localityLabel: locality || resolvedCity || "India",
    };
  }

  // 1. If locality is empty but city matches a known Indian city hub, use hub coords
  if (!locality && matchedCityHub) {
    return {
      lat: matchedCityHub.lat,
      lon: matchedCityHub.lon,
      city: matchedCityHub.name,
      state: matchedCityHub.state,
      localityLabel: matchedCityHub.name,
    };
  }

  // 2. If city is Pune/PCMC (or blank) and locality matches a known Pune channel
  if (!cityInput || /pune|pcmc|pimpri|chinchwad/i.test(cityInput)) {
    const ch = CHANNELS.find(
      (c) =>
        c.name.toLowerCase() === locality.toLowerCase() ||
        c.slug === locality.toLowerCase().replace(/\s+/g, "-")
    );
    if (ch) {
      return {
        lat: ch.lat,
        lon: ch.lng,
        city: ch.city === "pcmc" ? "PCMC" : "Pune",
        state: "Maharashtra",
        localityLabel: ch.name,
      };
    }
  }

  // 3. If locality itself is a known Indian city hub name (and no finer sub-locality)
  if (matchedCityHub && locality.toLowerCase() === matchedCityHub.name.toLowerCase()) {
    return {
      lat: matchedCityHub.lat,
      lon: matchedCityHub.lon,
      city: matchedCityHub.name,
      state: matchedCityHub.state,
      localityLabel: matchedCityHub.name,
    };
  }

  // 4. Geocode any Indian locality + city via Nominatim
  const queryParts = [locality, cityInput, "India"].filter(Boolean);
  if (queryParts.length < 2) return null;

  const geo = await geocodeAddress(queryParts.join(", "));
  if (geo) {
    return {
      lat: geo.lat,
      lon: geo.lng,
      city: resolvedCity || (combined.includes("pune") ? "Pune" : locality),
      state: resolvedState,
      localityLabel: locality || resolvedCity || "India",
    };
  }

  // Fallback to matchedCityHub center if sub-locality geocode failed
  if (matchedCityHub) {
    return {
      lat: matchedCityHub.lat,
      lon: matchedCityHub.lon,
      city: matchedCityHub.name,
      state: matchedCityHub.state,
      localityLabel: locality || matchedCityHub.name,
    };
  }

  return null;
}
