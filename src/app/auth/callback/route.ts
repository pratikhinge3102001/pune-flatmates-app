import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { escapeHtmlAttr, safeInternalPath } from "@/lib/url-safety";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  const canonicalOrigin = isLocal
    ? origin
    : (process.env.NEXT_PUBLIC_SITE_URL || "https://indiasettle.vercel.app").replace(/\/+$/, "");
  const code = searchParams.get("code");
  const isPopup = searchParams.get("popup") === "1";
  const oauthError = searchParams.get("error_description") || searchParams.get("error");
  const next = safeInternalPath(searchParams.get("next"));
  const safePopupHref = escapeHtmlAttr(`${canonicalOrigin}${next}`);

  if (oauthError) {
    return NextResponse.redirect(
      `${canonicalOrigin}/login?error=${encodeURIComponent(oauthError)}`
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (code && supabaseUrl && supabaseKey) {
    const response = isPopup
      ? new NextResponse(
          `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signed In — IndiaSettle</title></head><body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#0f172a;color:#f8fafc;text-align:center;padding:24px;"><div><p style="font-size:16px;font-weight:700;margin:0 0 8px;">Signed in to IndiaSettle!</p><p style="font-size:13px;color:#94a3b8;margin:0 0 16px;">Returning to the app... If this tab stays open, tap ✕ above.</p><a href="${safePopupHref}" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#0d9488;color:#fff;text-decoration:none;font-weight:600;font-size:13px;">Continue to App</a></div><script>try{window.close();}catch(e){}</script></body></html>`,
          { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
        )
      : NextResponse.redirect(`${canonicalOrigin}${next}`);

    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    });

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return response;
    }
    return NextResponse.redirect(
      `${canonicalOrigin}/login?error=${encodeURIComponent(error.message)}`
    );
  }

  return NextResponse.redirect(`${canonicalOrigin}/login?error=auth_callback_failed`);
}
