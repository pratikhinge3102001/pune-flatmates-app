import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { message } = await req.json();

  if (!message || String(message).trim().length < 5) {
    return NextResponse.json(
      { error: "Please enter a short message (at least 5 characters) describing what you need." },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }

  const { data: prof } = await supabase
    .from("profiles")
    .select("is_banned")
    .eq("id", user.id)
    .maybeSingle();
  if (prof?.is_banned) {
    return NextResponse.json({ error: "Your account is disabled." }, { status: 403 });
  }

  const { error } = await supabase.from("service_contact_requests").upsert(
    {
      service_id: id,
      requester_id: user.id,
      message: String(message).trim(),
      status: "pending",
    },
    { onConflict: "service_id,requester_id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
