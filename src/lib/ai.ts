import type { SupabaseClient } from "@supabase/supabase-js";
import type { AiRiskLevel, UserRole } from "./types";

const MAX_INPUT_CHARS = 1500;
const AI_TIMEOUT_MS = 10_000;

export interface FreeAiOptions {
  system: string;
  prompt: string;
  jsonMode?: boolean;
}

export interface FreeAiResult {
  ok: boolean;
  text?: string;
  provider?: "gemini" | "groq";
  error?: string;
}

export function truncateForAi(text: string): string {
  return String(text || "").trim().slice(0, MAX_INPUT_CHARS);
}

export function stripPrivateContacts(text: string): string {
  return String(text || "")
    .replace(/\[Imported from Telegram:[^\]]*\]/gi, "")
    .replace(/https?:\/\/(?:t\.me|telegram\.me)\/[^\s]+/gi, "")
    .replace(/\b(?:t\.me|telegram\.me)\/[^\s]+/gi, "")
    .replace(/(?:^|\s)@[a-zA-Z0-9_]{4,}/g, "")
    .replace(/https?:\/\/(?:api\.)?wa\.me\/[^\s]+/gi, "[WhatsApp link removed]")
    .replace(/\bwa\.me\/[^\s]+/gi, "[WhatsApp link removed]")
    .replace(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, "[phone hidden]")
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[email hidden]")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function detectPrivacyAndScamRegex(input: {
  title?: string;
  description?: string;
  rent?: number | null;
  isBroker?: boolean;
  type: "room" | "service";
}): { riskLevel: AiRiskLevel; reasons: string[] } {
  const combined = `${input.title || ""}\n${input.description || ""}`;
  const lower = combined.toLowerCase();
  const reasons: string[] = [];
  let level: AiRiskLevel = "low";

  const bump = (next: AiRiskLevel) => {
    const order: Record<AiRiskLevel, number> = { low: 0, medium: 1, high: 2 };
    if (order[next] > order[level]) level = next;
  };

  if (/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/.test(combined)) {
    reasons.push("Contains a raw 10-digit phone number in public description");
    bump("medium");
  }
  if (/wa\.me\//i.test(combined)) {
    reasons.push("Contains a WhatsApp link (wa.me) in public description");
    bump("medium");
  }
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(combined)) {
    reasons.push("Contains an email address in public description");
    bump("medium");
  }

  if (
    /\b(?:gate\s*pass|visiting\s*card\s*fee|token\s*first|pay\s*before\s*visit|advance\s*for\s*visit|security\s*pass\s*fee)\b/i.test(
      lower
    )
  ) {
    reasons.push("Contains high-risk advance fee / gate-pass scam phrasing");
    bump("high");
  }

  if (
    input.type === "room" &&
    input.isBroker === false &&
    /\b(?:brokerage\s*applicable|1\s*month\s*brokerage|half\s*month\s*brokerage|commission\s*applicable|broker\s*fee)\b/i.test(
      lower
    )
  ) {
    reasons.push("Marked 'No Broker' but text mentions brokerage/commission");
    bump("medium");
  }

  if (input.type === "room" && input.rent != null && input.rent > 0 && input.rent < 2500) {
    reasons.push("Suspiciously low monthly rent for Pune/PCMC");
    bump("medium");
  }

  return { riskLevel: level, reasons };
}

export function parseJsonSafely<T>(raw: string): T | null {
  try {
    const cleaned = raw
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = AI_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(opts: FreeAiOptions): Promise<{
  ok: boolean;
  text?: string;
  retryable?: boolean;
  error?: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, retryable: true, error: "GEMINI_API_KEY not configured" };
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  try {
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: "user", parts: [{ text: truncateForAi(opts.prompt) }] }],
        generationConfig: {
          temperature: 0.1,
          ...(opts.jsonMode ? { responseMimeType: "application/json" } : {}),
        },
      }),
    });

    if (res.status === 429 || res.status >= 500) {
      return { ok: false, retryable: true, error: `Gemini HTTP ${res.status}` };
    }
    if (!res.ok) {
      return { ok: false, retryable: false, error: `Gemini HTTP ${res.status}` };
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return { ok: false, retryable: true, error: "Empty Gemini response" };
    }
    return { ok: true, text };
  } catch (err) {
    return {
      ok: false,
      retryable: true,
      error: err instanceof Error ? err.message : "Gemini request failed",
    };
  }
}

async function callGroq(opts: FreeAiOptions): Promise<{
  ok: boolean;
  text?: string;
  error?: string;
}> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, error: "GROQ_API_KEY not configured" };
  }

  const model = process.env.GROQ_MODEL?.trim() || "qwen/qwen3.8-27b";
  try {
    const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        ...(opts.jsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: opts.system },
          { role: "user", content: truncateForAi(opts.prompt) },
        ],
      }),
    });

    if (!res.ok) {
      return { ok: false, error: `Groq HTTP ${res.status}` };
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content;
    if (!text) {
      return { ok: false, error: "Empty Groq response" };
    }
    return { ok: true, text };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Groq request failed",
    };
  }
}

export async function callFreeAI(opts: FreeAiOptions): Promise<FreeAiResult> {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());

  if (!hasGemini && !hasGroq) {
    return {
      ok: false,
      error: "Free AI is not configured yet (add GEMINI_API_KEY or GROQ_API_KEY in environment variables).",
    };
  }

  if (hasGemini) {
    const gem = await callGemini(opts);
    if (gem.ok && gem.text) {
      return { ok: true, text: gem.text, provider: "gemini" };
    }
    if (!hasGroq) {
      return { ok: false, error: gem.error || "AI request failed" };
    }
  }

  if (hasGroq) {
    const groq = await callGroq(opts);
    if (groq.ok && groq.text) {
      return { ok: true, text: groq.text, provider: "groq" };
    }
    return { ok: false, error: groq.error || "AI fallback failed" };
  }

  return { ok: false, error: "AI unavailable" };
}

export async function checkAndLogAiQuota(
  supabase: SupabaseClient,
  userId: string,
  role: UserRole | string,
  feature: "paste_to_post" | "smart_search" | "moderation"
): Promise<{ allowed: boolean; used: number; limit: number }> {
  const isAdmin = role === "admin";
  const limit = isAdmin
    ? 50
    : feature === "paste_to_post"
      ? 10
      : feature === "smart_search"
        ? 15
        : 30;

  const utcStart = new Date();
  utcStart.setUTCHours(0, 0, 0, 0);

  const { count } = await supabase
    .from("ai_usage_logs")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("feature", feature)
    .gte("created_at", utcStart.toISOString());

  const used = count || 0;
  if (used >= limit) {
    return { allowed: false, used, limit };
  }

  await supabase.from("ai_usage_logs").insert({
    user_id: userId,
    feature,
  });

  return { allowed: true, used: used + 1, limit };
}

export async function checkAndRecordAiQuota(
  supabase: SupabaseClient,
  userId: string,
  feature: "paste_to_post" | "smart_search" | "moderation"
): Promise<{ allowed: boolean; remaining: number; error?: string }> {
  const { data: prof } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  const res = await checkAndLogAiQuota(supabase, userId, prof?.role || "member", feature);
  if (!res.allowed) {
    return {
      allowed: false,
      remaining: 0,
      error: `Daily AI limit reached (${res.used}/${res.limit}). Resets at midnight UTC.`,
    };
  }
  return { allowed: true, remaining: Math.max(0, res.limit - res.used) };
}

export async function runPreModeration(input: {
  type: "room" | "service";
  title: string;
  description: string;
  rent?: number | null;
  isBroker?: boolean;
}): Promise<{ riskLevel: AiRiskLevel; reasons: string[] }> {
  const base = detectPrivacyAndScamRegex(input);

  const aiRes = await callFreeAI({
    jsonMode: true,
    system:
      "You are a trust & safety pre-moderator for IndiaSettle (a Pune & PCMC rooms, PGs & local services community). " +
      "Analyze the post for: (1) advance token-money / gate-pass scams, (2) broker language contradicting No Broker, " +
      "(3) suspiciously low rent or spam, (4) personal contact leaks in public text. " +
      'Return strict JSON: {"risk_level":"low"|"medium"|"high","reasons":["short reason"]}. Keep reasons concise (max 4).',
    prompt: JSON.stringify({
      type: input.type,
      title: input.title,
      description: truncateForAi(input.description),
      rent: input.rent ?? null,
      is_broker: input.isBroker ?? null,
    }),
  });

  if (!aiRes.ok || !aiRes.text) {
    return base;
  }

  const parsed = parseJsonSafely<{ risk_level?: string; reasons?: unknown }>(aiRes.text);
  if (!parsed) return base;

  const order: Record<AiRiskLevel, number> = { low: 0, medium: 1, high: 2 };
  const aiLevel: AiRiskLevel =
    parsed.risk_level === "high" || parsed.risk_level === "medium" || parsed.risk_level === "low"
      ? parsed.risk_level
      : "low";

  const finalLevel = order[aiLevel] > order[base.riskLevel] ? aiLevel : base.riskLevel;
  const aiReasons = Array.isArray(parsed.reasons)
    ? parsed.reasons
        .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
        .map((r) => r.trim().slice(0, 140))
    : [];

  const merged = Array.from(new Set([...base.reasons, ...aiReasons])).slice(0, 6);
  return { riskLevel: finalLevel, reasons: merged };
}
