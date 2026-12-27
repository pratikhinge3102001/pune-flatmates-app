import { NextResponse } from "next/server";
import {
  CHAT_IMAGE_MIMES,
  CHAT_MAX_IMAGE_BYTES,
  CHAT_MAX_VIDEO_BYTES,
  CHAT_VIDEO_MIMES,
} from "@/lib/chat";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const { data: thread } = await supabase
    .from("chat_threads")
    .select("id, publisher_id, subscriber_id, status")
    .eq("id", id)
    .maybeSingle();

  if (!thread) {
    return NextResponse.json({ error: "Chat thread not found." }, { status: 404 });
  }

  // Strictly publisher-only: consumers/subscribers cannot upload flat media
  if (thread.publisher_id !== user.id) {
    return NextResponse.json(
      { error: "Only the flat publisher can send flat photos or videos in chat." },
      { status: 403 }
    );
  }

  if (thread.status !== "open") {
    return NextResponse.json({ error: "This chat is blocked or closed." }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Select an image or video file to upload." }, { status: 400 });
  }

  const mime = (file.type || "").toLowerCase();
  const isImage = CHAT_IMAGE_MIMES.has(mime);
  const isVideo = CHAT_VIDEO_MIMES.has(mime);
  if (!isImage && !isVideo) {
    return NextResponse.json(
      { error: "Unsupported format. Allowed: JPG, PNG, WebP images or MP4, WebM, MOV videos." },
      { status: 400 }
    );
  }

  if (isImage && file.size > CHAT_MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "Image must be 5 MB or smaller." }, { status: 400 });
  }
  if (isVideo && file.size > CHAT_MAX_VIDEO_BYTES) {
    return NextResponse.json({ error: "Video must be 20 MB or smaller." }, { status: 400 });
  }

  const ext = MIME_TO_EXT[mime] || (isImage ? "jpg" : "mp4");
  const rand = Math.random().toString(36).slice(2, 10);
  const storagePath = `${thread.id}/${Date.now()}-${rand}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadErr } = await supabase.storage.from("chat-media").upload(storagePath, buffer, {
    contentType: mime,
    upsert: false,
  });

  if (uploadErr) {
    return NextResponse.json(
      { error: `Upload failed: ${uploadErr.message}` },
      { status: 500 }
    );
  }

  const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(storagePath);
  return NextResponse.json({
    ok: true,
    media_url: pub.publicUrl,
    media_type: isImage ? "image" : "video",
  });
}
