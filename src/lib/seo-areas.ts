export interface SeoAreaDef {
  slug: string;
  name: string;
  city: "Pune" | "PCMC";
  matchTerms: string[];
  highlight: string;
}

export const SEO_AREAS: readonly SeoAreaDef[] = [
  {
    slug: "hinjewadi",
    name: "Hinjewadi",
    city: "PCMC",
    matchTerms: ["hinjewadi", "hinjawadi", "maan", "marunji"],
    highlight: "Rajiv Gandhi Infotech Park (Phase 1, 2 & 3), Maan & Marunji",
  },
  {
    slug: "kharadi",
    name: "Kharadi",
    city: "Pune",
    matchTerms: ["kharadi", "eon", "chandan nagar"],
    highlight: "EON IT Park, World Trade Center & Kharadi Bypass",
  },
  {
    slug: "wakad",
    name: "Wakad",
    city: "PCMC",
    matchTerms: ["wakad", "bhumkar"],
    highlight: "Bhumkar Chowk, Datta Mandir Road & Hinjewadi Connector",
  },
  {
    slug: "baner",
    name: "Baner",
    city: "Pune",
    matchTerms: ["baner", "pancard"],
    highlight: "Baner Road, Balewadi High Street & Pancard Club",
  },
  {
    slug: "balewadi",
    name: "Balewadi",
    city: "Pune",
    matchTerms: ["balewadi"],
    highlight: "Balewadi High Street, Stadium & Baner-Wakad Corridor",
  },
  {
    slug: "viman-nagar",
    name: "Viman Nagar",
    city: "Pune",
    matchTerms: ["viman nagar", "viman-nagar", "symbios"],
    highlight: "Phoenix Marketcity, Symbiosis & Pune Airport Zone",
  },
  {
    slug: "kothrud",
    name: "Kothrud",
    city: "Pune",
    matchTerms: ["kothrud", "paud road", "karve"],
    highlight: "Paud Road, MIT College, Vanaz Metro & Karve Nagar",
  },
  {
    slug: "aundh",
    name: "Aundh",
    city: "Pune",
    matchTerms: ["aundh", "iti road", "bremen"],
    highlight: "ITI Road, Westend Mall, Bremen Chowk & University Circle",
  },
  {
    slug: "magarpatta-city",
    name: "Magarpatta City",
    city: "Pune",
    matchTerms: ["magarpatta", "cybercity", "amanora"],
    highlight: "Cybercity Magarpatta, Seasons Mall & Amanora Park Town",
  },
  {
    slug: "hadapsar",
    name: "Hadapsar",
    city: "Pune",
    matchTerms: ["hadapsar", "fursungi", "sade satra"],
    highlight: "SP Infocity, Magarpatta Road & Pune-Solapur Highway",
  },
  {
    slug: "pimple-saudagar",
    name: "Pimple Saudagar",
    city: "PCMC",
    matchTerms: ["pimple saudagar", "pimple-saudagar", "kokane", "shivar"],
    highlight: "Kokane Chowk, Kunal Icon Road & Shivar Garden",
  },
  {
    slug: "pimple-nilakh",
    name: "Pimple Nilakh",
    city: "PCMC",
    matchTerms: ["pimple nilakh", "pimple-nilakh", "vishal nagar"],
    highlight: "Vishal Nagar, Rakshak Chowk & Baner-Aundh Link",
  },
  {
    slug: "ravet",
    name: "Ravet",
    city: "PCMC",
    matchTerms: ["ravet", "kiwale", "mukhai"],
    highlight: "Mumbai-Pune Expressway, DY Patil & Akurdi-Ravet Corridor",
  },
  {
    slug: "pimpri",
    name: "Pimpri",
    city: "PCMC",
    matchTerms: ["pimpri", "nehru nagar", "sant tukaram"],
    highlight: "Pimpri Metro, Finolex Chowk & Industrial Belt",
  },
  {
    slug: "chinchwad",
    name: "Chinchwad",
    city: "PCMC",
    matchTerms: ["chinchwad", "akurdi", "nigdi"],
    highlight: "Chinchwad Station, Akurdi, Nigdi & Elpro Mall",
  },
  {
    slug: "koregaon-park",
    name: "Koregaon Park",
    city: "Pune",
    matchTerms: ["koregaon park", "koregaon-park", "kp "],
    highlight: "North Main Road, Lane 1–7 & Kalyani Nagar Bridge",
  },
  {
    slug: "kalyani-nagar",
    name: "Kalyani Nagar",
    city: "Pune",
    matchTerms: ["kalyani nagar", "kalyani-nagar", "cerebrum"],
    highlight: "Cerebrum IT Park, Kalyani Nagar Metro & Jogger's Park",
  },
  {
    slug: "wagholi",
    name: "Wagholi",
    city: "Pune",
    matchTerms: ["wagholi", "kesnand", "bakori"],
    highlight: "Nagar Road, Kesnand & Kharadi-Wagholi IT Corridor",
  },
  {
    slug: "bavdhan",
    name: "Bavdhan",
    city: "Pune",
    matchTerms: ["bavdhan", "chandni chowk"],
    highlight: "Chandni Chowk, NDA Pashan Road & Pune-Bangalore Highway",
  },
  {
    slug: "punawale",
    name: "Punawale",
    city: "PCMC",
    matchTerms: ["punawale", "tathawade"],
    highlight: "Punawale-Tathawade, Kate Wasti & Hinjewadi-Wakad Access",
  },
  {
    slug: "tathawade",
    name: "Tathawade",
    city: "PCMC",
    matchTerms: ["tathawade", "indira college"],
    highlight: "JSPM, Indira College & Mumbai-Pune Bypass",
  },
  {
    slug: "shivajinagar",
    name: "Shivajinagar",
    city: "Pune",
    matchTerms: ["shivajinagar", "fc road", "jm road", "deccan"],
    highlight: "FC Road, JM Road, Deccan Gymkhana & Civil Court Metro",
  },
] as const;

export function getSeoArea(slug: string): SeoAreaDef | undefined {
  const clean = slug.trim().toLowerCase();
  return SEO_AREAS.find((a) => a.slug === clean);
}

export function matchesSeoArea(textParts: (string | null | undefined)[], area: SeoAreaDef): boolean {
  const hay = textParts.filter(Boolean).join(" ").toLowerCase();
  if (!hay) return false;
  return area.matchTerms.some((term) => hay.includes(term));
}
