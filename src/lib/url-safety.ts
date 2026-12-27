/**
 * Validates that a user-supplied URL uses an explicit http:// or https:// protocol
 * to prevent javascript:, data:, or vbscript: XSS URI injections.
 */
export function safeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Validates an internal redirect path (prevents open redirects and HTML injection).
 */
export function safeInternalPath(raw?: string | null): string {
  if (!raw) return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "/";
  }
  if (!/^\/[a-zA-Z0-9/_?=&%.-]*$/.test(trimmed)) {
    return "/";
  }
  return trimmed;
}
