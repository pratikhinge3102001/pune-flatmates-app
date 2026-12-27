import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import {
  CHAT_IMAGE_MIMES,
  CHAT_MAX_IMAGE_BYTES,
  CHAT_MAX_VIDEO_BYTES,
  CHAT_VIDEO_MIMES,
} from "@/lib/chat";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 60;

function matchesMediaMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 12) return false;
  switch (mime) {
    case "image/jpeg":
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case "image/png":
      return (
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
      );
    case "image/webp":
      return buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
    case "video/mp4":
    case "video/quicktime": {
      const box = buf.subarray(4, 8).toString("ascii");
      return box === "ftyp" || box === "moov" || box === "mdat" || box === "wide";
    }
    case "video/webm":
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    default:
      return false;
  }
}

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
  const storagePath = `${thread.id}/${Date.now()}-${randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  if (!matchesMediaMagicBytes(buffer, mime)) {
    return NextResponse.json(
      { error: "File content does not match the declared image/video format." },
      { status: 400 }
    );
  }

  const { error: uploadErr } = await supabase.storage.from("chat-media").upload(storagePath, buffer, {
    contentType: mime,
    upsert: false,
  });

  if (uploadErr) {
    return NextResponse.json(
      { error: "Could not upload media right now. Please try again." },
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
