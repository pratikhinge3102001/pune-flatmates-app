import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_CHANNELS = new Set(["phone", "whatsapp", "email"]);

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const listingId = Number(id);
  if (!Number.isInteger(listingId) || listingId <= 0) {
    return NextResponse.json({ error: "Invalid listing id." }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const channel = String(body?.channel || "").trim();
  if (!ALLOWED_CHANNELS.has(channel)) {
    return NextResponse.json({ error: "Invalid contact channel." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const { error } = await supabase.from("contact_clicks").insert({
    listing_id: listingId,
    user_id: user.id,
    channel,
  });

  if (error) {
    return NextResponse.json({ error: "Could not log click." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
