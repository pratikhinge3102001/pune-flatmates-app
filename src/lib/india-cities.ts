export interface IndiaCityHub {
  slug: string;
  name: string;
  state: string;
  shortLabel: string;
  tagline: string;
  popularAreas: string[];
  matchTerms: string[];
  lat: number;
  lon: number;
}

export const INDIA_CITIES: IndiaCityHub[] = [
  {
    slug: "pune",
    name: "Pune",
    state: "Maharashtra",
    shortLabel: "Pune & PCMC",
    tagline: "Hinjewadi, Kharadi, Wakad, Baner, Viman Nagar, Magarpatta & PCMC",
    popularAreas: ["Hinjewadi", "Kharadi", "Wakad", "Baner", "Viman Nagar", "Magarpatta", "Kothrud", "Aundh", "Pimpri"],
    matchTerms: ["pune", "pcmc", "pimpri", "chinchwad", "hinjewadi", "wakad", "kharadi", "baner", "kothrud", "hadapsar"],
    lat: 18.5204,
    lon: 73.8567,
  },
  {
    slug: "bengaluru",
    name: "Bengaluru",
    state: "Karnataka",
    shortLabel: "Bengaluru",
    tagline: "Whitefield, Koramangala, HSR Layout, Indiranagar, Electronic City & Marathahalli",
    popularAreas: ["Whitefield", "Koramangala", "HSR Layout", "Indiranagar", "Electronic City", "Marathahalli", "BTM Layout", "Bellandur"],
    matchTerms: ["bengaluru", "bangalore", "whitefield", "koramangala", "hsr", "indiranagar", "electronic city", "marathahalli"],
    lat: 12.9716,
    lon: 77.5946,
  },
  {
    slug: "mumbai",
    name: "Mumbai",
    state: "Maharashtra",
    shortLabel: "Mumbai",
    tagline: "Andheri, Powai, Bandra, Lower Parel, Malad, Goregaon, Thane & Navi Mumbai",
    popularAreas: ["Andheri", "Powai", "Bandra", "Goregaon", "Malad", "Thane", "Navi Mumbai", "Vashi", "Kharghar"],
    matchTerms: ["mumbai", "andheri", "powai", "bandra", "thane", "navi mumbai", "vashi", "goregaon", "malad"],
    lat: 19.076,
    lon: 72.8777,
  },
  {
    slug: "hyderabad",
    name: "Hyderabad",
    state: "Telangana",
    shortLabel: "Hyderabad",
    tagline: "HITEC City, Gachibowli, Madhapur, Kondapur, Banjara Hills & Kukatpally",
    popularAreas: ["Gachibowli", "HITEC City", "Madhapur", "Kondapur", "Kukatpally", "Jubilee Hills", "Miyapur", "Begumpet"],
    matchTerms: ["hyderabad", "gachibowli", "hitec", "madhapur", "kondapur", "kukatpally", "secunderabad"],
    lat: 17.385,
    lon: 78.4867,
  },
  {
    slug: "delhi-ncr",
    name: "Delhi NCR",
    state: "Delhi / Haryana / UP",
    shortLabel: "Delhi NCR",
    tagline: "Gurugram, Noida, South Delhi, Saket, Dwarka, Greater Noida & Faridabad",
    popularAreas: ["Gurugram", "Noida", "South Delhi", "Saket", "Dwarka", "Greater Noida", "Lajpat Nagar", "Indirapuram"],
    matchTerms: ["delhi", "ncr", "gurugram", "gurgaon", "noida", "greater noida", "faridabad", "ghaziabad"],
    lat: 28.6139,
    lon: 77.209,
  },
  {
    slug: "chennai",
    name: "Chennai",
    state: "Tamil Nadu",
    shortLabel: "Chennai",
    tagline: "OMR, Velachery, T Nagar, Adyar, Anna Nagar, Guindy & Sholinganallur",
    popularAreas: ["OMR", "Velachery", "Adyar", "Anna Nagar", "T Nagar", "Guindy", "Sholinganallur", "Porur"],
    matchTerms: ["chennai", "omr", "velachery", "adyar", "anna nagar", "sholinganallur", "guindy"],
    lat: 13.0827,
    lon: 80.2707,
  },
  {
    slug: "kolkata",
    name: "Kolkata",
    state: "West Bengal",
    shortLabel: "Kolkata",
    tagline: "Salt Lake Sector V, New Town, Rajarhat, Ballygunge, Park Street & Garia",
    popularAreas: ["Salt Lake", "New Town", "Rajarhat", "Ballygunge", "Jadavpur", "Behala", "Dum Dum"],
    matchTerms: ["kolkata", "calcutta", "salt lake", "new town", "rajarhat", "howrah"],
    lat: 22.5726,
    lon: 88.3639,
  },
  {
    slug: "ahmedabad",
    name: "Ahmedabad",
    state: "Gujarat",
    shortLabel: "Ahmedabad",
    tagline: "SG Highway, Prahlad Nagar, Satellite, Bopal, Navrangpura & GIFT City",
    popularAreas: ["SG Highway", "Satellite", "Bopal", "Prahlad Nagar", "Navrangpura", "GIFT City", "Vastrapur"],
    matchTerms: ["ahmedabad", "gandhinagar", "gift city", "bopal", "sg highway", "satellite"],
    lat: 23.0225,
    lon: 72.5714,
  },
  {
    slug: "jaipur",
    name: "Jaipur",
    state: "Rajasthan",
    shortLabel: "Jaipur",
    tagline: "Malviya Nagar, Vaishali Nagar, Mansarovar, Jagatpura & C-Scheme",
    popularAreas: ["Malviya Nagar", "Vaishali Nagar", "Mansarovar", "Jagatpura", "C-Scheme", "Tonk Road"],
    matchTerms: ["jaipur", "malviya nagar", "vaishali nagar", "mansarovar"],
    lat: 26.9124,
    lon: 75.7873,
  },
  {
    slug: "indore",
    name: "Indore",
    state: "Madhya Pradesh",
    shortLabel: "Indore",
    tagline: "Vijay Nagar, Palasia, Bhawarkuan, AB Road & Super Corridor",
    popularAreas: ["Vijay Nagar", "Palasia", "Bhawarkuan", "Super Corridor", "Rau", "Nipania"],
    matchTerms: ["indore", "vijay nagar", "palasia", "bhawarkuan"],
    lat: 22.7196,
    lon: 75.8577,
  },
  {
    slug: "chandigarh",
    name: "Chandigarh",
    state: "Chandigarh / Punjab",
    shortLabel: "Chandigarh",
    tagline: "Sector 17, Sector 22, Mohali, Zirakpur, Kharar & Panchkula",
    popularAreas: ["Mohali", "Zirakpur", "Panchkula", "Sector 15", "Sector 22", "Kharar"],
    matchTerms: ["chandigarh", "mohali", "zirakpur", "panchkula", "kharar"],
    lat: 30.7333,
    lon: 76.7794,
  },
  {
    slug: "kochi",
    name: "Kochi",
    state: "Kerala",
    shortLabel: "Kochi",
    tagline: "Kakkanad Infopark, Edappally, Kaloor, Palarivattom & Marine Drive",
    popularAreas: ["Kakkanad", "Edappally", "Kaloor", "Palarivattom", "Aluva", "Vyttila"],
    matchTerms: ["kochi", "cochin", "kakkanad", "ernakulam", "edappally"],
    lat: 9.9312,
    lon: 76.2673,
  },
  {
    slug: "coimbatore",
    name: "Coimbatore",
    state: "Tamil Nadu",
    shortLabel: "Coimbatore",
    tagline: "Saravanampatti, Peelamedu, RS Puram, Gandhipuram & Race Course",
    popularAreas: ["Saravanampatti", "Peelamedu", "RS Puram", "Gandhipuram", "Singanallur"],
    matchTerms: ["coimbatore", "peelamedu", "saravanampatti", "rs puram"],
    lat: 11.0168,
    lon: 76.9558,
  },
  {
    slug: "nagpur",
    name: "Nagpur",
    state: "Maharashtra",
    shortLabel: "Nagpur",
    tagline: "MIHAN, Dharampeth, Wardha Road, Sitabuldi & Civil Lines",
    popularAreas: ["MIHAN", "Dharampeth", "Wardha Road", "Sitabuldi", "Manish Nagar"],
    matchTerms: ["nagpur", "mihan", "dharampeth", "wardha road"],
    lat: 21.1458,
    lon: 79.0882,
  },
  {
    slug: "surat",
    name: "Surat",
    state: "Gujarat",
    shortLabel: "Surat",
    tagline: "Vesu, Adajan, Piplod, City Light & Pal",
    popularAreas: ["Vesu", "Adajan", "Piplod", "City Light", "Pal"],
    matchTerms: ["surat", "vesu", "adajan", "piplod"],
    lat: 21.1702,
    lon: 72.8311,
  },
  {
    slug: "lucknow",
    name: "Lucknow",
    state: "Uttar Pradesh",
    shortLabel: "Lucknow",
    tagline: "Gomti Nagar, Indira Nagar, Hazratganj, Aliganj & Jankipuram",
    popularAreas: ["Gomti Nagar", "Indira Nagar", "Hazratganj", "Aliganj", "Vikas Nagar"],
    matchTerms: ["lucknow", "gomti nagar", "indira nagar", "hazratganj"],
    lat: 26.8467,
    lon: 80.9462,
  },
];

export function getIndiaCityBySlug(slug: string): IndiaCityHub | undefined {
  return INDIA_CITIES.find((c) => c.slug === slug);
}

export function matchCityName(cityText?: string | null, selectedCitySlug?: string): boolean {
  if (!selectedCitySlug || selectedCitySlug === "all") return true;
  const hub = getIndiaCityBySlug(selectedCitySlug);
  const val = (cityText || "").toLowerCase();
  if (!hub) return val.includes(selectedCitySlug.toLowerCase());
  return hub.matchTerms.some((t) => val.includes(t));
}

export function inferChannelSlugForCity(city: string, area?: string): string {
  const combined = `${city} ${area || ""}`.toLowerCase();
  // Keep Pune/PCMC granular channel slugs when matching Pune
  if (combined.includes("hinjewadi") && combined.includes("2")) return "hinjewadi-ph-2";
  if (combined.includes("hinjewadi")) return "hinjewadi-ph-1";
  if (combined.includes("wakad")) return "wakad";
  if (combined.includes("kharadi")) return "kharadi";
  if (combined.includes("baner")) return "baner";
  if (combined.includes("balewadi")) return "balewadi";
  if (combined.includes("aundh")) return "aundh";
  if (combined.includes("kothrud")) return "kothrud";
  if (combined.includes("viman")) return "viman-nagar";
  if (combined.includes("magarpatta")) return "magarpatta-city";
  if (combined.includes("pimple saudagar")) return "pimple-saudagar";
  if (combined.includes("pimple nilakh")) return "pimple-nilakh";
  if (combined.includes("ravet")) return "ravet";
  if (combined.includes("pimpri")) return "pimpri";
  if (combined.includes("chinchwad")) return "chinchwad";

  for (const hub of INDIA_CITIES) {
    if (hub.matchTerms.some((t) => combined.includes(t))) {
      return hub.slug === "pune" ? "baner" : hub.slug;
    }
  }
  return "other-india";
}

export const BRAND_NAME = "IndiaSettle";
export const BRAND_SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://indiasettle.vercel.app"
).replace(/\/+$/, "");
