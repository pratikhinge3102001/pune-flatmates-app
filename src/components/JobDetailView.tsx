"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/components/AppShell";
import { ShareButton } from "@/components/ShareButton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import {
  experienceLabel,
  formatJobSalary,
  getJobCategory,
  jobTypeLabel,
  workModeLabel,
  type JobListing,
} from "@/lib/jobs";
import { safeHttpUrl } from "@/lib/url-safety";

export function JobDetailView({ job }: { job: JobListing }) {
  const { user } = useAuth();
  const cat = getJobCategory(job.category);

  const [bgInput, setBgInput] = useState("");
  const [aiBusy, setAiBusy] = useState<"cover" | "interview" | null>(null);
  const [aiErr, setAiErr] = useState("");
  const [coverNote, setCoverNote] = useState<{ subject: string; body: string } | null>(null);
  const [interviewPrep, setInterviewPrep] = useState<{
    questions: { question: string; tip: string }[];
    resume_keywords: string[];
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function runAiAssist(mode: "cover_note" | "interview") {
    if (!user) return;
    setAiErr("");
    setAiBusy(mode === "cover_note" ? "cover" : "interview");
    try {
      const res = await fetch("/api/ai/job-apply-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          jobId: job.id,
          userBackground: bgInput,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiErr(json.error || "AI assist unavailable right now.");
      } else if (mode === "cover_note") {
        setCoverNote({ subject: json.subject, body: json.body });
      } else {
        setInterviewPrep({
          questions: json.questions || [],
          resume_keywords: json.resume_keywords || [],
        });
      }
    } catch {
      setAiErr("Could not reach AI Job Assist.");
    } finally {
      setAiBusy(null);
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <Link href="/jobs" className="text-xs font-semibold text-teal-700 dark:text-teal-300 hover:underline">
        ← Back to Pune &amp; PCMC Jobs
      </Link>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300">
                {cat.icon} {cat.label}
              </span>
              {job.is_verified && <VerifiedBadge />}
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800">
                {workModeLabel(job.work_mode)}
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 dark:text-white break-words">
              {job.title}
            </h1>
            <div className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 break-words">
              🏢 {job.company} &bull; 📍 {job.area_name}
            </div>
          </div>
          <div className="shrink-0">
            <ShareButton
              title={`${job.title} at ${job.company}`}
              text={`Job in ${job.area_name}: ${job.title} at ${job.company} (${formatJobSalary(job)})`}
              path={`/jobs/${job.id}`}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200 font-bold">
            💰 {formatJobSalary(job)}
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold">
            🎓 {experienceLabel(job.experience_level)}
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold">
            ⏱️ {jobTypeLabel(job.job_type)}
          </span>
        </div>

        {job.skills && job.skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {job.skills.map((sk) => (
              <span
                key={sk}
                className="px-2.5 py-0.5 rounded-full bg-slate-900 dark:bg-slate-700 text-white font-semibold"
              >
                {sk}
              </span>
            ))}
          </div>
        )}

        <div className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed break-words overflow-x-auto">
          {job.description}
        </div>

        {/* Apply Actions */}
        <div className="pt-2 flex flex-col sm:flex-row sm:flex-wrap gap-2">
          {safeHttpUrl(job.apply_url) && (
            <a
              href={safeHttpUrl(job.apply_url) || "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto text-center px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-110 text-white font-bold text-sm shadow transition"
            >
              Apply Now ↗
            </a>
          )}
          {job.contact_email && (
            <a
              href={`mailto:${job.contact_email}${
                coverNote
                  ? `?subject=${encodeURIComponent(coverNote.subject)}&body=${encodeURIComponent(coverNote.body)}`
                  : `?subject=${encodeURIComponent(`Application for ${job.title}`)}`
              }`}
              className="w-full sm:w-auto text-center px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs sm:text-sm transition truncate"
            >
              ✉️ Email: {job.contact_email}
            </a>
          )}
          {job.contact_phone && (
            <a
              href={`tel:${job.contact_phone}`}
              className="w-full sm:w-auto text-center px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold text-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              📞 Call: {job.contact_phone}
            </a>
          )}
        </div>
      </div>

      {/* Logged-in-Only AI Job Hunting Toolkit */}
      <section className="bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 rounded-2xl p-5 shadow-sm space-y-3">
        <div>
          <h2 className="text-sm font-bold text-teal-900 dark:text-teal-200">
            ✨ AI Job Hunting Assistant (Members Only)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Generate a tailored cover note / cold email or 5 role-specific interview prep questions for <strong>{job.title}</strong>.
          </p>
        </div>

        {!user ? (
          <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs font-medium text-teal-900 dark:text-teal-200">
              🔒 Sign in free to use AI Cover Note Writer &amp; AI Interview Prep.
            </span>
            <Link
              href={`/login?next=/jobs/${job.id}`}
              className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
            >
              Sign In Free →
            </Link>
          </div>
        ) : (
          <div className="space-y-2.5">
            <input
              type="text"
              value={bgInput}
              onChange={(e) => setBgInput(e.target.value)}
              placeholder="Optional: Your skills / experience (e.g., 2 yrs React & Node.js in Pune)"
              className="w-full border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm"
            />
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={() => runAiAssist("cover_note")}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50 transition"
              >
                {aiBusy === "cover" ? "Writing..." : "✍️ Write Cover Note / Cold Email"}
              </button>
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={() => runAiAssist("interview")}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:opacity-90 text-white text-xs font-bold disabled:opacity-50 transition"
              >
                {aiBusy === "interview" ? "Generating..." : "🧠 Generate Interview Prep"}
              </button>
            </div>
            {aiErr && <p className="text-xs text-red-600 dark:text-red-400">{aiErr}</p>}

            {coverNote && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                <div className="font-bold">Subject: {coverNote.subject}</div>
                <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">{coverNote.body}</p>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(`Subject: ${coverNote.subject}\n\n${coverNote.body}`);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-600 font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  {copied ? "✓ Copied!" : "📋 Copy Cover Note"}
                </button>
              </div>
            )}

            {interviewPrep && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3 text-xs">
                {interviewPrep.resume_keywords.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-bold text-teal-800 dark:text-teal-300">Resume Keywords to Include:</div>
                    <div className="flex flex-wrap gap-1">
                      {interviewPrep.resume_keywords.map((kw) => (
                        <span key={kw} className="px-2 py-0.5 rounded-full bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 font-semibold">
                          {kw}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  <div className="font-bold">Likely Interview Questions &amp; Winning Tips:</div>
                  {interviewPrep.questions.map((q, i) => (
                    <div key={i} className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-0.5">
                      <div className="font-bold">Q{i + 1}. {q.question}</div>
                      <div className="text-slate-600 dark:text-slate-400">💡 {q.tip}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
