import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { rating, comment } = await req.json();

  const numRating = Number(rating);
  if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
    return NextResponse.json({ error: "Rating must be between 1 and 5." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to submit a review." }, { status: 401 });
  }

  const { data: service } = await supabase
    .from("service_providers_public")
    .select("id, owner_id, status")
    .eq("id", id)
    .maybeSingle();

  if (!service || service.status !== "live") {
    return NextResponse.json({ error: "Service not found or not live." }, { status: 404 });
  }

  if (service.owner_id === user.id) {
    return NextResponse.json({ error: "You cannot review your own service." }, { status: 400 });
  }

  const { error } = await supabase.from("service_reviews").upsert(
    {
      service_id: id,
      reviewer_id: user.id,
      rating: numRating,
      comment: comment ? String(comment).trim().slice(0, 600) : null,
    },
    { onConflict: "service_id,reviewer_id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
