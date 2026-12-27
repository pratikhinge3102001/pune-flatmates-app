export async function geocodeAddress(query: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "IndiaSettleImporter/1.0 (+https://indiasettle.vercel.app)",
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ lat: string; lon: string }>;
    if (!data.length) return null;
    return { lat: Number(data[0].lat), lng: Number(data[0].lon) };
  } catch {
    return null;
  }
}

export async function reverseGeocodeNominatim(
  lat: number,
  lon: number
): Promise<{ road?: string; suburb?: string; city?: string; postcode?: string; state?: string } | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "IndiaSettleImporter/1.0 (+https://indiasettle.vercel.app)",
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      address?: {
        road?: string;
        neighbourhood?: string;
        suburb?: string;
        city?: string;
        town?: string;
        postcode?: string;
        state?: string;
      };
    };
    const addr = json.address;
    if (!addr) return null;
    return {
      road: addr.road || addr.neighbourhood,
      suburb: addr.suburb || addr.neighbourhood,
      city: addr.city || addr.town,
      postcode: addr.postcode,
      state: addr.state,
    };
  } catch {
    return null;
  }
}

export function sleepMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
