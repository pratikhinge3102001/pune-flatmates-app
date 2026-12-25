import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient as createAnonClient } from "@supabase/supabase-js";
import { JobDetailView } from "@/components/JobDetailView";
import { formatJobSalary, type JobListing } from "@/lib/jobs";

export const revalidate = 300;

async function fetchJob(id: string): Promise<JobListing | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const supabase = createAnonClient(url, key);
  const { data } = await supabase.from("jobs").select("*").eq("id", id).maybeSingle();
  return (data as JobListing | null) || null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const job = await fetchJob(id);
  if (!job) return { title: "Job Not Found" };
  return {
    title: `${job.title} at ${job.company} (${job.area_name})`,
    description: `${job.title} at ${job.company} in ${job.area_name} — ${formatJobSalary(job)}. Apply directly on PuneSettle.`,
    openGraph: {
      title: `${job.title} at ${job.company} | PuneSettle Jobs`,
      description: `${job.area_name} • ${formatJobSalary(job)}`,
    },
  };
}

export default async function JobDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const job = await fetchJob(id);
  if (!job) notFound();

  const jsonLd = {
    "@context": "https://schema.org/",
    "@type": "JobPosting",
    title: job.title,
    description: job.description,
    datePosted: job.created_at,
    employmentType:
      job.job_type === "internship"
        ? "INTERN"
        : job.job_type === "part_time"
          ? "PART_TIME"
          : job.job_type === "contract"
            ? "CONTRACTOR"
            : "FULL_TIME",
    hiringOrganization: {
      "@type": "Organization",
      name: job.company,
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressLocality: job.area_name || "Pune",
        addressRegion: "Maharashtra",
        addressCountry: "IN",
      },
    },
    ...(job.work_mode === "remote" ? { jobLocationType: "TELECOMMUTE" } : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <JobDetailView job={job} />
    </>
  );
}
