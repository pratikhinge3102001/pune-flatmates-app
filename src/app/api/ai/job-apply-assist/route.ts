import { NextResponse } from "next/server";
import {
  callFreeAI,
  checkAndRecordAiQuota,
  parseJsonSafely,
  truncateForAi,
} from "@/lib/ai";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 25;

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Please sign in to use AI Job Application & Interview Assist." },
      { status: 401 }
    );
  }

  const quota = await checkAndRecordAiQuota(supabase, user.id, "paste_to_post");
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.error }, { status: 429 });
  }

  const body = await req.json();
  const mode = body?.mode === "interview" ? "interview" : "cover_note";
  const jobId = String(body?.jobId || "").trim();
  const userBackground = truncateForAi(String(body?.userBackground || ""));

  const { data: job } = await supabase
    .from("jobs")
    .select("title, company, area_name, work_mode, experience_level, skills, description")
    .eq("id", jobId)
    .maybeSingle();

  if (!job) {
    return NextResponse.json({ error: "Job not found." }, { status: 404 });
  }

  const { data: prof } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();

  if (mode === "interview") {
    const aiRes = await callFreeAI({
      jsonMode: true,
      system:
        `Generate 5 tailored interview questions and concise winning tips for this Pune/PCMC job.\n` +
        `Return STRICT JSON: { "questions": [ { "question": "...", "tip": "..." } ], "resume_keywords": ["keyword1", ...] }`,
      prompt:
        `Job: ${job.title} at ${job.company} (${job.area_name}, ${job.work_mode}, exp: ${job.experience_level})\n` +
        `Skills: ${(job.skills || []).join(", ")}\n` +
        `Description: ${truncateForAi(job.description)}\n` +
        `Candidate background: ${userBackground || "General applicant"}`,
    });

    if (!aiRes.ok || !aiRes.text) {
      return NextResponse.json({ error: aiRes.error || "AI Interview Prep unavailable." }, { status: 503 });
    }

    const parsed = parseJsonSafely<{
      questions?: { question: string; tip: string }[];
      resume_keywords?: string[];
    }>(aiRes.text);
    if (!parsed?.questions) {
      return NextResponse.json({ error: "Could not parse interview questions." }, { status: 502 });
    }

    return NextResponse.json({
      ok: true,
      mode: "interview",
      remaining: quota.remaining,
      questions: parsed.questions.slice(0, 6),
      resume_keywords: (parsed.resume_keywords || []).slice(0, 10),
    });
  }

  // Cover note / Cold email mode
  const aiRes = await callFreeAI({
    jsonMode: true,
    system:
      `Write a concise, high-reply cover note / cold email for a job applicant in Pune.\n` +
      `Return STRICT JSON: { "subject": "email subject line", "body": "concise 4-6 sentence email/WhatsApp application note" }`,
    prompt:
      `Applicant name: ${prof?.full_name || "Applicant"}\n` +
      `Candidate skills/background: ${userBackground || "Motivated candidate based in Pune"}\n` +
      `Job: ${job.title} at ${job.company} (${job.area_name})\n` +
      `Description: ${truncateForAi(job.description)}`,
  });

  if (!aiRes.ok || !aiRes.text) {
    return NextResponse.json({ error: aiRes.error || "AI Cover Note writer unavailable." }, { status: 503 });
  }

  const parsed = parseJsonSafely<{ subject?: string; body?: string }>(aiRes.text);
  if (!parsed?.body) {
    return NextResponse.json({ error: "Could not parse cover note." }, { status: 502 });
  }

  return NextResponse.json({
    ok: true,
    mode: "cover_note",
    remaining: quota.remaining,
    subject: String(parsed.subject || `Application for ${job.title} — ${prof?.full_name || ""}`),
    body: String(parsed.body),
  });
}
