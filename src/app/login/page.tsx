"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

type AuthMode = "signin" | "signup" | "forgot";

function getSafeNext(nextParam: string | null): string {
  if (!nextParam || !nextParam.startsWith("/") || nextParam.startsWith("//")) {
    return "/";
  }
  return nextParam;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const modeParam = searchParams.get("mode");
  const initialMode: AuthMode =
    modeParam === "signup" ? "signup" : modeParam === "forgot" ? "forgot" : "signin";
  const nextPath = getSafeNext(searchParams.get("next"));

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [mounted, setMounted] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [resetSent, setResetSent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();

    function checkSession() {
      supabase.auth.getUser().then(({ data }) => {
        if (data.user) {
          router.replace(nextPath);
          router.refresh();
        }
      });
    }

    checkSession();

    function handleReturn() {
      if (document.visibilityState === "visible") {
        checkSession();
      }
    }

    window.addEventListener("focus", checkSession);
    document.addEventListener("visibilitychange", handleReturn);
    return () => {
      window.removeEventListener("focus", checkSession);
      document.removeEventListener("visibilitychange", handleReturn);
    };
  }, [nextPath, router]);

  useEffect(() => {
    const urlError = searchParams.get("error");
    if (urlError) {
      setErr(
        urlError === "auth_callback_failed"
          ? "Google sign-in could not be completed. Please try again."
          : urlError
      );
    }
  }, [searchParams]);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setResetSent(false);
    setOtpCode("");
    setErr("");
    setMsg("");
  }

  async function handleGoogleLogin() {
    setErr("");
    setMsg("");
    if (!isSupabaseConfigured()) {
      setErr("Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local first.");
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const isAndroidStandalone =
      typeof window !== "undefined" &&
      window.matchMedia("(display-mode: standalone)").matches &&
      /android/i.test(window.navigator.userAgent);

    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(window.location.origin);
    const appOrigin = isLocal ? window.location.origin : "https://indiasettle.vercel.app";
    const redirectTo = `${appOrigin}/auth/callback?next=${encodeURIComponent(nextPath)}${
      isAndroidStandalone ? "&popup=1" : ""
    }`;

    if (isAndroidStandalone) {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, skipBrowserRedirect: true },
      });
      setLoading(false);
      if (error || !data?.url) {
        setErr(error?.message || "Could not start Google sign-in.");
        return;
      }
      window.open(data.url, "_blank");
      return;
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });
    if (error) {
      setLoading(false);
      setErr(error.message);
    }
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    if (!isSupabaseConfigured()) {
      setErr("Add your Supabase credentials in .env.local first.");
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoading(false);

    if (error) {
      setErr(error.message);
      return;
    }

    if (data.session) {
      router.push(nextPath);
      router.refresh();
    } else {
      setErr("Sign-in succeeded, but no session token was returned.");
    }
  }

  async function handleForgotPassword(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    if (!isSupabaseConfigured()) {
      setErr("Add your Supabase credentials in .env.local first.");
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(window.location.origin);
    const appOrigin = isLocal ? window.location.origin : "https://indiasettle.vercel.app";
    const redirectTo = `${appOrigin}/auth/callback?next=/reset-password`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    });
    setLoading(false);

    if (error) {
      setErr(error.message);
      return;
    }

    setResetSent(true);
    setMsg(
      "Reset code sent! Enter the 8-digit code from your email below to set a new password."
    );
  }

  async function handleVerifyResetOtp(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    if (password.length < 6) {
      setErr("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setErr("Passwords do not match.");
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { error: verifyErr } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: otpCode.trim(),
      type: "recovery",
    });

    if (verifyErr) {
      setLoading(false);
      setErr(verifyErr.message);
      return;
    }

    const { error: updateErr } = await supabase.auth.updateUser({ password });
    if (updateErr) {
      setLoading(false);
      setErr(updateErr.message);
      return;
    }

    await supabase.auth.signOut();
    setLoading(false);
    setMode("signin");
    setResetSent(false);
    setOtpCode("");
    setPassword("");
    setConfirmPassword("");
    setMsg("Password updated successfully! Please sign in with your new password.");
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    if (!isSupabaseConfigured()) {
      setErr("Add your Supabase credentials in .env.local first.");
      return;
    }
    if (password.length < 6) {
      setErr("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setErr("Passwords do not match.");
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: name.trim() ? { full_name: name.trim() } : undefined,
      },
    });

    if (error) {
      setLoading(false);
      setErr(error.message);
      return;
    }

    if (data.session) {
      await supabase.auth.signOut();
    }

    setLoading(false);
    setName("");
    setPassword("");
    setConfirmPassword("");
    setMode("signin");
    setMsg(
      data.session
        ? "Account created successfully! Please sign in with your email and password."
        : "Account created! Please confirm your email (if enabled) and sign in."
    );
    router.replace(nextPath === "/" ? "/login" : `/login?next=${encodeURIComponent(nextPath)}`);
  }

  if (!mounted) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-slate-900 to-teal-900">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 md:p-8 text-center text-sm text-slate-500">
          Loading...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950">
      <div className="bg-white dark:bg-slate-900 dark:border dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-6 md:p-8 animate-slide-up">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 text-slate-950 font-extrabold flex items-center justify-center shadow-md shadow-teal-500/20">
            IS
          </div>
          <div>
            <h1 className="font-bold text-lg text-slate-900 dark:text-white leading-tight">IndiaSettle</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">Flats, PGs, Seekers &amp; Local Services Across India</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={loading}
          className="w-full flex items-center justify-center gap-2.5 border border-slate-300 dark:border-slate-700 rounded-xl py-2.5 px-4 text-sm font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition"
        >
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.2C29.3 35.1 26.8 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4 5.6l6.3 5.2C37.2 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="flex items-center gap-3 my-4 text-[11px] uppercase tracking-wider text-slate-400">
          <div className="h-px bg-slate-200 dark:bg-slate-800 flex-1" />
          <span>or email &amp; password</span>
          <div className="h-px bg-slate-200 dark:bg-slate-800 flex-1" />
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-4 text-xs font-semibold">
          <button
            type="button"
            onClick={() => switchMode("signin")}
            className={`py-2 rounded-lg transition ${
              mode === "signin" || mode === "forgot"
                ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode("signup")}
            className={`py-2 rounded-lg transition ${
              mode === "signup"
                ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            Sign Up
          </button>
        </div>

        <form
          onSubmit={
            mode === "signin"
              ? handleSignIn
              : mode === "signup"
                ? handleSignUp
                : resetSent
                  ? handleVerifyResetOtp
                  : handleForgotPassword
          }
          className="space-y-3"
        >
          {mode === "forgot" && (
            <div className="flex items-center justify-between text-xs pb-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Reset your password
              </span>
              <button
                type="button"
                onClick={() => switchMode("signin")}
                className="font-medium text-teal-700 dark:text-teal-400 hover:underline"
              >
                ← Back to Sign In
              </button>
            </div>
          )}
          {mode === "signup" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Priya Nair"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email *</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          {mode === "forgot" && resetSent && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  8-Digit Code from Email *
                </label>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="Enter 8-digit code"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm tracking-widest focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    New Password *
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="text-[11px] font-medium text-teal-700 hover:underline"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Confirm New Password *
                </label>
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </>
          )}

          {mode !== "forgot" && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">Password *</label>
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-[11px] font-medium text-teal-700 hover:underline"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={mode === "signup" ? 6 : undefined}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "signup" ? "At least 6 characters" : "Enter your password"}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              {mode === "signin" && (
                <div className="flex justify-end mt-1">
                  <button
                    type="button"
                    onClick={() => switchMode("forgot")}
                    className="text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </div>
          )}

          {mode === "signup" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password *</label>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-teal-600 hover:bg-teal-700 text-white rounded-lg py-2.5 text-sm font-semibold disabled:opacity-60"
          >
            {loading
              ? mode === "signin"
                ? "Signing in..."
                : mode === "signup"
                  ? "Creating account..."
                  : resetSent
                    ? "Resetting password..."
                    : "Sending reset code..."
              : mode === "signin"
                ? "Sign In"
                : mode === "signup"
                  ? "Create Account"
                  : resetSent
                    ? "Verify Code & Reset Password"
                    : "Send Reset Code"}
          </button>
        </form>

        {msg && <p className="mt-3 text-xs text-teal-700 bg-teal-50 p-2.5 rounded-lg">{msg}</p>}
        {err && <p className="mt-3 text-xs text-red-700 bg-red-50 p-2.5 rounded-lg">{err}</p>}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-teal-900 text-white text-sm">
          Loading...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
