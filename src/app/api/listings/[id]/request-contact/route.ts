import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { intro } = await req.json();
  if (!intro || String(intro).trim().length < 5) {
    return NextResponse.json({ error: "Add a short intro (min 5 characters)." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please log in first." }, { status: 401 });

  const { error } = await supabase.from("contact_requests").insert({
    listing_id: Number(id),
    requester_id: user.id,
    intro_message: String(intro).trim(),
    status: "pending",
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
