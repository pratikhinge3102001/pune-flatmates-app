import type { Metadata } from "next";
import { Suspense } from "react";
import { ChatWorkspace } from "@/components/ChatWorkspace";

export const metadata: Metadata = {
  title: "Secure In-App Chat | IndiaSettle",
  description:
    "Chat securely with flat publishers and room seekers inside IndiaSettle without sharing your phone number or Telegram handle.",
};

export default function ChatPage() {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Loading secure chat...</p>}>
      <ChatWorkspace />
    </Suspense>
  );
}
