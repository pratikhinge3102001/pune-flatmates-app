export interface ChatThreadSummary {
  id: string;
  listing_id: number | null;
  context_type?: "listing" | "room_seeker" | "service_seeker";
  context_title?: string | null;
  publisher_id: string;
  subscriber_id: string;
  status: "open" | "blocked" | "closed";
  blocked_by: string | null;
  last_message_preview: string | null;
  last_message_at: string;
  publisher_last_read_at: string;
  subscriber_last_read_at: string;
  created_at: string;
  my_role: "publisher" | "subscriber";
  unread: boolean;
  listing: {
    id: number;
    title: string;
    rent: number;
    listing_category: string | null;
    area_name: string | null;
    channel_slug: string;
    status: string;
  } | null;
  other_user: {
    id: string;
    full_name: string;
    verified: boolean;
  };
}

export interface ChatMessageItem {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  media_url?: string | null;
  media_type?: "image" | "video" | null;
  deleted_for_everyone?: boolean;
  safety_warning: string | null;
  created_at: string;
}

export const CHAT_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
export const CHAT_VIDEO_MIMES = new Set(["video/mp4", "video/webm", "video/quicktime"]);
export const CHAT_MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const CHAT_MAX_VIDEO_BYTES = 20 * 1024 * 1024; // 20 MB

const SCAM_PATTERNS: { re: RegExp; warning: string }[] = [
  {
    re: /\b(visiting\s*(charge|fee)|gate\s*pass|entry\s*pass|id\s*card\s*fee|society\s*pass)\b/i,
    warning:
      "Safety Alert: Visiting charges & gate-pass fees are a common Pune rental scam. Never pay money just to view a flat.",
  },
  {
    re: /\b(token\s*(amount|money)|booking\s*(amount|fee)|advance\s*(payment|rent|deposit))\b/i,
    warning:
      "Safety Alert: Never transfer token money or advance deposit before physically visiting the flat and verifying the owner.",
  },
  {
    re: /\b(scan\s*(this\s*)?qr|qr\s*code|gpay|phonepe|paytm|upi\s*id|@[a-z]{3,12}bank|okhdfcbank|okaxis|okicici|oksbi|ybl)\b/i,
    warning:
      "Safety Alert: Be cautious of UPI / QR payment requests in chat. Verify the property in person before sending any money.",
  },
  {
    re: /\b(brokerage|commission\s*fee|registration\s*fee|refundable\s*visit)\b/i,
    warning:
      "Safety Alert: PuneSettle is zero-brokerage. Report this chat if someone is demanding brokerage or registration fees.",
  },
];

export function detectChatScamWarning(body: string): string | null {
  for (const p of SCAM_PATTERNS) {
    if (p.re.test(body)) return p.warning;
  }
  return null;
}

export const QUICK_CHAT_STARTERS = [
  "Hi! Is this room still available?",
  "Can we schedule an in-person flat visit this week?",
  "Is there any brokerage or hidden maintenance charge?",
  "What is the move-in date and electricity/WiFi split?",
];
