import { fmtINR } from "./format";

export type WorkMode = "onsite" | "hybrid" | "remote";
export type JobType = "full_time" | "internship" | "part_time" | "contract";
export type ExperienceLevel = "fresher" | "1_3_yrs" | "3_5_yrs" | "5_plus_yrs" | "any";
export type JobStatus = "pending_review" | "live" | "closed";

export interface JobCategoryDef {
  id: string;
  label: string;
  icon: string;
}

export const JOB_CATEGORIES: readonly JobCategoryDef[] = [
  { id: "it_software", label: "IT & Software", icon: "💻" },
  { id: "fresher_intern", label: "Fresher & Internships", icon: "🎓" },
  { id: "bpo_support", label: "BPO & Customer Support", icon: "🎧" },
  { id: "sales_marketing", label: "Sales & Marketing", icon: "📈" },
  { id: "core_engineering", label: "Core Engineering / Mech", icon: "⚙️" },
  { id: "finance_accounts", label: "Finance & Accounts", icon: "📊" },
  { id: "design_product", label: "Design & Product", icon: "🎨" },
  { id: "hr_ops", label: "HR & Operations", icon: "🤝" },
  { id: "local_parttime", label: "Local & Part-Time", icon: "🏪" },
  { id: "other_job", label: "Other Jobs", icon: "💼" },
] as const;

export interface JobListing {
  id: string;
  owner_id: string;
  title: string;
  company: string;
  category: string;
  area_name: string;
  work_mode: WorkMode;
  job_type: JobType;
  experience_level: ExperienceLevel;
  salary_min: number | null;
  salary_max: number | null;
  salary_text: string | null;
  skills: string[];
  description: string;
  apply_url: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  status: JobStatus;
  is_verified: boolean;
  source_type: "user" | "adzuna" | "remotive" | "telegram" | "admin_import";
  source_ref: string | null;
  created_at: string;
  updated_at: string;
}

export function getJobCategory(id: string): JobCategoryDef {
  return (
    JOB_CATEGORIES.find((c) => c.id === id) || {
      id: "other_job",
      label: "Other Jobs",
      icon: "💼",
    }
  );
}

export function workModeLabel(m: WorkMode): string {
  switch (m) {
    case "remote":
      return "Remote";
    case "hybrid":
      return "Hybrid";
    default:
      return "On-site";
  }
}

export function jobTypeLabel(t: JobType): string {
  switch (t) {
    case "internship":
      return "Internship";
    case "part_time":
      return "Part-Time";
    case "contract":
      return "Contract";
    default:
      return "Full-Time";
  }
}

export function experienceLabel(e: ExperienceLevel): string {
  switch (e) {
    case "fresher":
      return "Fresher (0–1 yr)";
    case "1_3_yrs":
      return "1–3 Years";
    case "3_5_yrs":
      return "3–5 Years";
    case "5_plus_yrs":
      return "5+ Years";
    default:
      return "Any Experience";
  }
}

const USD_TO_INR = 85;

function formatInrCompact(amountInr: number): string {
  if (amountInr >= 100_000) {
    const lakhs = amountInr / 100_000;
    return `₹${lakhs % 1 === 0 ? lakhs.toFixed(0) : lakhs.toFixed(1)} LPA`;
  }
  return fmtINR(Math.round(amountInr));
}

function convertDollarTextToInr(raw: string): string {
  const s = raw.trim();
  if (!/(\$|usd)/i.test(s)) return s;

  // Match salary numbers like $80,000 - $120,000 or USD 60k-90k or $50/hr
  const nums = Array.from(s.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k)?/gi)).map((m) => {
    const base = Number(m[1].replace(/,/g, ""));
    return m[2] ? base * 1000 : base;
  });
  const valid = nums.filter((n) => Number.isFinite(n) && n > 0);
  if (valid.length === 0) return "Salary in ₹ (Varies)";

  const isHourly = /\/\s*h(?:r|our)?\b|per\s+hour/i.test(s);
  const isMonthly = /\/\s*mo(?:nth)?\b|per\s+month/i.test(s);

  if (isHourly) {
    const min = Math.round(valid[0] * USD_TO_INR);
    const max = valid[1] ? Math.round(valid[1] * USD_TO_INR) : null;
    return max ? `${fmtINR(min)} – ${fmtINR(max)}/hr` : `${fmtINR(min)}/hr`;
  }
  if (isMonthly) {
    const min = Math.round(valid[0] * USD_TO_INR);
    const max = valid[1] ? Math.round(valid[1] * USD_TO_INR) : null;
    return max ? `${fmtINR(min)} – ${fmtINR(max)}/mo` : `${fmtINR(min)}/mo`;
  }

  const minInr = valid[0] * USD_TO_INR;
  const maxInr = valid[1] ? valid[1] * USD_TO_INR : null;
  return maxInr
    ? `${formatInrCompact(minInr)} – ${formatInrCompact(maxInr)}`
    : formatInrCompact(minInr);
}

export function formatJobSalary(job: Pick<JobListing, "salary_min" | "salary_max" | "salary_text">): string {
  if (job.salary_text?.trim()) return convertDollarTextToInr(job.salary_text);
  if (job.salary_min && job.salary_max) {
    return `${formatInrCompact(job.salary_min)} – ${formatInrCompact(job.salary_max)}`;
  }
  if (job.salary_min) return `From ${formatInrCompact(job.salary_min)}`;
  if (job.salary_max) return `Up to ${formatInrCompact(job.salary_max)}`;
  return "Salary Not Disclosed";
}

export function guessJobCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/\b(intern|internship|fresher|trainee|graduate)\b/.test(lower)) return "fresher_intern";
  if (/\b(developer|engineer|software|react|node|java|python|devops|qa|testing|frontend|backend|fullstack|data|cloud|sap|salesforce)\b/.test(lower)) {
    return "it_software";
  }
  if (/\b(bpo|voice|chat support|customer support|call center|telecaller|process associate)\b/.test(lower)) {
    return "bpo_support";
  }
  if (/\b(sales|marketing|seo|digital marketing|bde|business development|growth)\b/.test(lower)) {
    return "sales_marketing";
  }
  if (/\b(mechanical|electrical|civil|manufacturing|production|cad|cnc|automobile|quality engineer)\b/.test(lower)) {
    return "core_engineering";
  }
  if (/\b(accountant|finance|tally|gst|ca|audit|banking|tax)\b/.test(lower)) {
    return "finance_accounts";
  }
  if (/\b(ui\/ux|designer|graphic|product manager|figma|video editor)\b/.test(lower)) {
    return "design_product";
  }
  if (/\b(hr|recruiter|human resource|operations|admin executive|back office)\b/.test(lower)) {
    return "hr_ops";
  }
  if (/\b(delivery|driver|store|receptionist|part time|part-time|helper)\b/.test(lower)) {
    return "local_parttime";
  }
  return "other_job";
}
