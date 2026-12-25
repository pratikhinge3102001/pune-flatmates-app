"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AppShell";
import { JOB_CATEGORIES, type ExperienceLevel, type JobType, type WorkMode } from "@/lib/jobs";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

export function JobPostForm() {
  const router = useRouter();
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [form, setForm] = useState({
    title: "",
    company: "",
    category: "it_software",
    area_name: "",
    work_mode: "onsite" as WorkMode,
    job_type: "full_time" as JobType,
    experience_level: "fresher" as ExperienceLevel,
    salary_text: "",
    skills_input: "",
    description: "",
    apply_url: "",
    contact_email: "",
    contact_phone: "",
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!isSupabaseConfigured()) {
      setErr("Configure Supabase first.");
      return;
    }
    if (!user) {
      router.push("/login?next=/publish?type=job");
      return;
    }
    if (!form.apply_url.trim() && !form.contact_email.trim() && !form.contact_phone.trim()) {
      setErr("Add at least an Apply URL, Contact Email, or Phone number.");
      return;
    }

    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase.from("jobs").insert({
      owner_id: user.id,
      title: form.title.trim(),
      company: form.company.trim(),
      category: form.category,
      area_name: form.area_name.trim() || "Pune",
      work_mode: form.work_mode,
      job_type: form.job_type,
      experience_level: form.experience_level,
      salary_text: form.salary_text.trim() || null,
      skills: form.skills_input
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10),
      description: form.description.trim(),
      apply_url: form.apply_url.trim() || null,
      contact_email: form.contact_email.trim() || null,
      contact_phone: form.contact_phone.trim() || null,
      status: "pending_review",
      source_type: "user",
    });
    setSaving(false);
    if (error) {
      setErr(error.message);
      return;
    }
    router.push("/jobs");
  }

  return (
    <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-3 text-sm">
      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold mb-1">Job Title *</label>
        <input
          required
          minLength={4}
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          placeholder="e.g., React Frontend Developer, Accounts Executive, Delivery Partner"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Company / Employer *</label>
        <input
          required
          minLength={2}
          value={form.company}
          onChange={(e) => setForm({ ...form, company: e.target.value })}
          placeholder="e.g., TechNova Pune"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Category *</label>
        <select
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          className="w-full border rounded-lg px-3 py-2"
        >
          {JOB_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.icon} {c.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Pune / PCMC Area *</label>
        <input
          required
          value={form.area_name}
          onChange={(e) => setForm({ ...form, area_name: e.target.value })}
          placeholder="e.g., Hinjewadi Ph 2, Kharadi, Wakad, Remote"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Work Mode</label>
        <select
          value={form.work_mode}
          onChange={(e) => setForm({ ...form, work_mode: e.target.value as WorkMode })}
          className="w-full border rounded-lg px-3 py-2"
        >
          <option value="onsite">On-site</option>
          <option value="hybrid">Hybrid</option>
          <option value="remote">Remote</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Job Type</label>
        <select
          value={form.job_type}
          onChange={(e) => setForm({ ...form, job_type: e.target.value as JobType })}
          className="w-full border rounded-lg px-3 py-2"
        >
          <option value="full_time">Full-Time</option>
          <option value="internship">Internship</option>
          <option value="part_time">Part-Time</option>
          <option value="contract">Contract</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Experience Level</label>
        <select
          value={form.experience_level}
          onChange={(e) => setForm({ ...form, experience_level: e.target.value as ExperienceLevel })}
          className="w-full border rounded-lg px-3 py-2"
        >
          <option value="fresher">Fresher (0–1 yr)</option>
          <option value="1_3_yrs">1–3 Years</option>
          <option value="3_5_yrs">3–5 Years</option>
          <option value="5_plus_yrs">5+ Years</option>
          <option value="any">Any Experience</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Salary / Stipend (Optional)</label>
        <input
          value={form.salary_text}
          onChange={(e) => setForm({ ...form, salary_text: e.target.value })}
          placeholder="e.g., ₹4–7 LPA or ₹15,000/mo"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">Skills (comma-separated)</label>
        <input
          value={form.skills_input}
          onChange={(e) => setForm({ ...form, skills_input: e.target.value })}
          placeholder="e.g., React, Node.js, SQL, Excel"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold mb-1">Apply Link (URL)</label>
        <input
          type="url"
          value={form.apply_url}
          onChange={(e) => setForm({ ...form, apply_url: e.target.value })}
          placeholder="https://company.com/careers/..."
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">HR / Contact Email</label>
        <input
          type="email"
          value={form.contact_email}
          onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
          placeholder="hr@company.com"
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">HR / Contact Phone</label>
        <input
          value={form.contact_phone}
          onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
          placeholder="+91..."
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold mb-1">Job Description *</label>
        <textarea
          required
          minLength={15}
          rows={4}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="Responsibilities, requirements, shift timings, walk-in details..."
          className="w-full border rounded-lg px-3 py-2"
        />
      </div>

      {err && (
        <p className="sm:col-span-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 p-2.5 rounded-lg">
          {err}
        </p>
      )}

      <div className="sm:col-span-2 pt-1">
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-110 text-white font-bold text-sm disabled:opacity-60 transition"
        >
          {saving ? "Submitting..." : "Submit Job for Approval"}
        </button>
      </div>
    </form>
  );
}
