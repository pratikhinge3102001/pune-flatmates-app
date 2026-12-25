import { NextResponse } from "next/server";
import { callFreeAI, checkAndLogAiQuota, parseJsonSafely, truncateForAi } from "@/lib/ai";
import { CHANNELS } from "@/lib/constants";
import { guessJobCategory, JOB_CATEGORIES } from "@/lib/jobs";
import { SERVICE_CATEGORIES } from "@/lib/services";
import { createClient } from "@/lib/supabase/server";

function extractFreeformArea(q: string): string {
  const lower = q.toLowerCase();
  for (const c of [...CHANNELS].sort((a, b) => b.name.length - a.name.length)) {
    if (lower.includes(c.name.toLowerCase()) || lower.includes(c.slug.replace(/-/g, " "))) {
      return c.name;
    }
  }
  const inMatch = q.match(
    /\b(?:in|near|at)\s+([A-Za-z][A-Za-z\s]{2,28}?)(?=\s+(?:under|below|upto|up\s+to|max|for|with|no|without|male|female|boys|girls|pg|flat|room|verified|home|shop)\b|$)/i
  );
  return inMatch ? inMatch[1].trim() : "";
}

function deterministicStaysSearch(q: string) {
  const lower = q.toLowerCase();
  const area = extractFreeformArea(q);
  let category: "all" | "flat" | "pg" = "all";
  if (/\b(?:pg|hostel|co-?living)\b/i.test(lower)) category = "pg";
  else if (/\b(?:flat|room|bhk|flatmate)\b/i.test(lower)) category = "flat";

  let gender: "all" | "male" | "female" = "all";
  if (/\b(?:female|girl|girls|ladies|women)\b/i.test(lower)) gender = "female";
  else if (/\b(?:male|boy|boys|gents|men)\b/i.test(lower)) gender = "male";

  const noBrokerOnly = /\bno\s*broker|without\s*broker|zero\s*brokerage\b/i.test(lower);

  let maxRent = 40000;
  const rentMatch = lower.match(/(?:under|below|upto|up to|max|<=?)\s*₹?\s*(\d+(?:\.\d+)?)\s*(k)?/i);
  if (rentMatch) {
    const raw = Number(rentMatch[1]);
    const val = rentMatch[2] || raw < 100 ? Math.round(raw * 1000) : Math.round(raw);
    if (val >= 3000 && val <= 100000) maxRent = val;
  }

  return { area, category, gender, noBrokerOnly, maxRent };
}

function deterministicServicesSearch(q: string) {
  const lower = q.toLowerCase();
  const area = extractFreeformArea(q);
  let category = "all";
  for (const c of SERVICE_CATEGORIES) {
    const words = c.label.toLowerCase().split(/[\s/]+/).filter((w) => w.length > 2);
    if (words.some((w) => lower.includes(w))) {
      category = c.id;
      break;
    }
  }
  let mode: "all" | "home_visit" | "shop" = "all";
  if (/\b(?:home\s*visit|at\s*home|doorstep)\b/i.test(lower)) mode = "home_visit";
  else if (/\b(?:shop|studio|parlour|salon)\b/i.test(lower)) mode = "shop";

  let gender: "all" | "female" | "male" = "all";
  if (/\b(?:female|lady|ladies|women)\b/i.test(lower)) gender = "female";
  else if (/\b(?:male|men|gents)\b/i.test(lower)) gender = "male";

  const verifiedOnly = /\bverified\b/i.test(lower);
  const keyword = lower.includes("marathi") ? "Marathi" : lower.includes("hindi") ? "Hindi" : "";

  return { area, category, mode, gender, verifiedOnly, keyword };
}

export async function POST(req: Request) {
  const body = await req.json();
  const query = truncateForAi(String(body?.query || ""));
  const scope =
    body?.scope === "services" ? "services" : body?.scope === "jobs" ? "jobs" : "stays";

  if (query.length < 2) {
    return NextResponse.json({ error: "Enter a search query." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to use AI Smart Search (or use the normal filters below)." },
      { status: 401 }
    );
  }

  // Fast deterministic match for simple 1-2 word area queries (no AI call needed)
  const simpleArea = CHANNELS.find(
    (c) =>
      c.name.toLowerCase() === query.toLowerCase() ||
      c.slug.replace(/-/g, " ") === query.toLowerCase()
  );
  if (simpleArea) {
    return NextResponse.json({
      ok: true,
      provider: "deterministic",
      filters:
        scope === "stays"
          ? { area: simpleArea.name, category: "all", gender: "all", noBrokerOnly: false, maxRent: 40000 }
          : scope === "jobs"
            ? { area: simpleArea.name, category: "all", workMode: "all", expLevel: "all", keyword: "" }
            : { area: simpleArea.name, category: "all", mode: "all", gender: "all", verifiedOnly: false, keyword: "" },
      summary: `Filtered: ${simpleArea.name}`,
    });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const quota = await checkAndLogAiQuota(
    supabase,
    user.id,
    profile?.role || "member",
    "smart_search"
  );
  if (!quota.allowed) {
    return NextResponse.json(
      { error: `Daily AI Smart Search limit reached (${quota.limit}/day). Use the normal filter bar below.` },
      { status: 429 }
    );
  }

  if (scope === "stays") {
    const det = deterministicStaysSearch(query);
    const aiRes = await callFreeAI({
      jsonMode: true,
      system:
        `Convert a natural-language Pune/PCMC room or PG search into strict JSON filters: ` +
        `{"area":string,"category":"all"|"flat"|"pg","gender":"all"|"male"|"female","noBrokerOnly":boolean,"maxRent":number}. ` +
        `If maxRent not mentioned use 40000. If area not mentioned use "".`,
      prompt: query,
    });

    const parsed = aiRes.ok && aiRes.text ? parseJsonSafely<Record<string, unknown>>(aiRes.text) : null;
    const filters = {
      area: typeof parsed?.area === "string" ? parsed.area.trim() : det.area,
      category:
        parsed?.category === "flat" || parsed?.category === "pg" || parsed?.category === "all"
          ? parsed.category
          : det.category,
      gender:
        parsed?.gender === "male" || parsed?.gender === "female" || parsed?.gender === "all"
          ? parsed.gender
          : det.gender,
      noBrokerOnly:
        typeof parsed?.noBrokerOnly === "boolean" ? parsed.noBrokerOnly : det.noBrokerOnly,
      maxRent:
        typeof parsed?.maxRent === "number" && parsed.maxRent >= 3000
          ? Math.round(parsed.maxRent)
          : det.maxRent,
    };

    const parts = [
      filters.area || null,
      filters.category !== "all" ? (filters.category === "pg" ? "PG" : "Flats") : null,
      filters.gender !== "all" ? (filters.gender === "female" ? "Female" : "Male") : null,
      filters.maxRent < 40000 ? `≤ ₹${filters.maxRent.toLocaleString("en-IN")}` : null,
      filters.noBrokerOnly ? "No Broker" : null,
    ].filter(Boolean);

    return NextResponse.json({
      ok: true,
      provider: parsed ? aiRes.provider : "regex_fallback",
      filters,
      summary: parts.length ? `Filtered: ${parts.join(" • ")}` : `Filtered: ${query}`,
    });
  }

  if (scope === "jobs") {
    const lower = query.toLowerCase();
    const detArea = extractFreeformArea(query);
    const detCat = guessJobCategory(query);
    const detMode = /\bremote\b/.test(lower) ? "remote" : /\bhybrid\b/.test(lower) ? "hybrid" : /\bonsite|on-site|office\b/.test(lower) ? "onsite" : "all";
    const detExp = /\bfresher|intern|graduate|0-1\b/.test(lower) ? "fresher" : /\b1-3|2 yr|3 yr\b/.test(lower) ? "1_3_yrs" : /\b3-5|4 yr\b/.test(lower) ? "3_5_yrs" : /\b5\+|senior|lead\b/.test(lower) ? "5_plus_yrs" : "all";

    const jobCatIds = JOB_CATEGORIES.map((c) => `${c.id} (${c.label})`).join(", ");
    const aiRes = await callFreeAI({
      jsonMode: true,
      system:
        `Convert a natural-language Pune/PCMC job search into strict JSON filters: ` +
        `{"area":string,"category":"all"|categoryId,"workMode":"all"|"onsite"|"hybrid"|"remote","expLevel":"all"|"fresher"|"1_3_yrs"|"3_5_yrs"|"5_plus_yrs","keyword":string}. ` +
        `Valid categoryIds: ${jobCatIds}. Put core role/skill terms (like React, Python, Java, QA, BPO) into keyword.`,
      prompt: query,
    });

    const parsed = aiRes.ok && aiRes.text ? parseJsonSafely<Record<string, unknown>>(aiRes.text) : null;
    const validCat =
      typeof parsed?.category === "string" &&
      (parsed.category === "all" || JOB_CATEGORIES.some((c) => c.id === parsed.category))
        ? parsed.category
        : detCat === "other_job"
          ? "all"
          : detCat;

    const filters = {
      area: typeof parsed?.area === "string" ? parsed.area.trim() : detArea,
      category: validCat,
      workMode:
        parsed?.workMode === "onsite" || parsed?.workMode === "hybrid" || parsed?.workMode === "remote" || parsed?.workMode === "all"
          ? parsed.workMode
          : detMode,
      expLevel:
        parsed?.expLevel === "fresher" ||
        parsed?.expLevel === "1_3_yrs" ||
        parsed?.expLevel === "3_5_yrs" ||
        parsed?.expLevel === "5_plus_yrs" ||
        parsed?.expLevel === "all"
          ? parsed.expLevel
          : detExp,
      keyword: typeof parsed?.keyword === "string" ? parsed.keyword.trim() : "",
    };

    const catLabel =
      filters.category !== "all"
        ? JOB_CATEGORIES.find((c) => c.id === filters.category)?.label || filters.category
        : null;
    const parts = [
      filters.area || null,
      catLabel,
      filters.workMode !== "all" ? filters.workMode : null,
      filters.expLevel !== "all" ? filters.expLevel.replace(/_/g, " ") : null,
      filters.keyword || null,
    ].filter(Boolean);

    return NextResponse.json({
      ok: true,
      provider: parsed ? aiRes.provider : "regex_fallback",
      filters,
      summary: parts.length ? `Filtered: ${parts.join(" • ")}` : `Filtered: ${query}`,
    });
  }

  // Services scope
  const det = deterministicServicesSearch(query);
  const catIds = SERVICE_CATEGORIES.map((c) => `${c.id} (${c.label})`).join(", ");
  const aiRes = await callFreeAI({
    jsonMode: true,
    system:
      `Convert a natural-language Pune/PCMC local service search into strict JSON filters: ` +
      `{"area":string,"category":"all"|categoryId,"mode":"all"|"home_visit"|"shop","gender":"all"|"female"|"male","verifiedOnly":boolean,"keyword":string}. ` +
      `Valid categoryIds: ${catIds}.`,
    prompt: query,
  });

  const parsed = aiRes.ok && aiRes.text ? parseJsonSafely<Record<string, unknown>>(aiRes.text) : null;
  const validCat =
    typeof parsed?.category === "string" &&
    (parsed.category === "all" || SERVICE_CATEGORIES.some((c) => c.id === parsed.category))
      ? parsed.category
      : det.category;

  const filters = {
    area: typeof parsed?.area === "string" ? parsed.area.trim() : det.area,
    category: validCat,
    mode:
      parsed?.mode === "home_visit" || parsed?.mode === "shop" || parsed?.mode === "all"
        ? parsed.mode
        : det.mode,
    gender:
      parsed?.gender === "female" || parsed?.gender === "male" || parsed?.gender === "all"
        ? parsed.gender
        : det.gender,
    verifiedOnly:
      typeof parsed?.verifiedOnly === "boolean" ? parsed.verifiedOnly : det.verifiedOnly,
    keyword: typeof parsed?.keyword === "string" ? parsed.keyword.trim() : det.keyword,
  };

  const catLabel =
    filters.category !== "all"
      ? SERVICE_CATEGORIES.find((c) => c.id === filters.category)?.label || filters.category
      : null;
  const parts = [
    filters.area || null,
    catLabel,
    filters.mode !== "all" ? (filters.mode === "home_visit" ? "Home Visit" : "Shop") : null,
    filters.gender !== "all" ? (filters.gender === "female" ? "Female" : "Male") : null,
    filters.verifiedOnly ? "Verified" : null,
    filters.keyword || null,
  ].filter(Boolean);

  return NextResponse.json({
    ok: true,
    provider: parsed ? aiRes.provider : "regex_fallback",
    filters,
    summary: parts.length ? `Filtered: ${parts.join(" • ")}` : `Filtered: ${query}`,
  });
}
