import { NextResponse } from "next/server";
import {
  callFreeAI,
  checkAndRecordAiQuota,
  parseJsonSafely,
  truncateForAi,
} from "@/lib/ai";
import { createClient } from "@/lib/supabase/server";
import type { JobListing } from "@/lib/jobs";

export const maxDuration = 25;

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Please sign in to use the AI Job Matcher." },
      { status: 401 }
    );
  }

  const quota = await checkAndRecordAiQuota(supabase, user.id, "smart_search");
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.error }, { status: 429 });
  }

  const body = await req.json();
  const resumeSummary = truncateForAi(String(body?.resumeSummary || ""));
  const preferredArea = truncateForAi(String(body?.preferredArea || "Pune"));
  const experience = truncateForAi(String(body?.experience || "any"));

  if (resumeSummary.length < 8) {
    return NextResponse.json(
      { error: "Enter your skills, role, or short resume summary (e.g., React, Node.js, 2 yrs exp, Hinjewadi)." },
      { status: 400 }
    );
  }

  const { data: jobsData } = await supabase
    .from("jobs")
    .select("id, title, company, category, area_name, work_mode, job_type, experience_level, salary_min, salary_max, salary_text, skills")
    .eq("status", "live")
    .order("is_verified", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(60);

  const candidates = (jobsData || []) as Partial<JobListing>[];
  if (candidates.length === 0) {
    return NextResponse.json({
      ok: true,
      remaining: quota.remaining,
      matches: [],
      note: "No live jobs listed yet — check back soon!",
    });
  }

  const compact = candidates.slice(0, 25).map((j) => ({
    id: j.id,
    title: j.title,
    company: j.company,
    area: j.area_name,
    mode: j.work_mode,
    exp: j.experience_level,
    skills: j.skills,
  }));

  const aiRes = await callFreeAI({
    jsonMode: true,
    system:
      `You are an AI career matcher for Pune & PCMC jobs on IndiaSettle.\n` +
      `Rank up to 5 best matching jobs for the candidate and give a match score (60-99) and concise reason.\n` +
      `Return STRICT JSON: { "picks": [ { "id": "uuid", "score": 88, "reason": "1-line match reason", "tip": "1 quick resume/skill tip" } ] }`,
    prompt:
      `Candidate: skills/resume="${resumeSummary}", preferred_area="${preferredArea}", experience="${experience}"\n` +
      `Jobs: ${JSON.stringify(compact)}`,
  });

  const parsed =
    aiRes.ok && aiRes.text
      ? parseJsonSafely<{ picks?: { id: string; score?: number; reason: string; tip?: string }[] }>(aiRes.text)
      : null;

  const byId = new Map(candidates.map((j) => [j.id, j]));
  const matches =
    parsed?.picks && parsed.picks.length > 0
      ? parsed.picks
          .map((p) => {
            const job = byId.get(p.id);
            return job
              ? {
                  job,
                  score: Math.min(99, Math.max(50, Number(p.score) || 80)),
                  reason: String(p.reason || "Matches your skills & Pune preference"),
                  tip: p.tip ? String(p.tip) : "",
                }
              : null;
          })
          .filter(Boolean)
          .slice(0, 5)
      : candidates.slice(0, 5).map((job) => ({
          job,
          score: 78,
          reason: `Relevant ${job.area_name || "Pune"} opening matching your search.`,
          tip: "Highlight your top project or domain skills at the top of your resume.",
        }));

  return NextResponse.json({
    ok: true,
    remaining: quota.remaining,
    matches,
  });
}
