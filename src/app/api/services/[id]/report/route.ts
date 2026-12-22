import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { reason } = await req.json();

  const cleanReason = String(reason || "Suspicious / Unresponsive / Incorrect Info").trim();
  if (cleanReason.length < 3) {
    return NextResponse.json({ error: "Please provide a brief reason." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to report a listing." }, { status: 401 });
  }

  const { error } = await supabase.from("service_reports").insert({
    service_id: id,
    reporter_id: user.id,
    reason: cleanReason.slice(0, 300),
  });

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "You have already reported this service." }, { status: 400 });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
