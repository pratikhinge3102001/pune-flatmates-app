"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { InstallPwaButton } from "@/components/InstallPwaButton";
import { NotificationBellButton, RealtimeNotifier } from "@/components/RealtimeNotifier";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

interface AuthContextValue {
  user: User | null;
  userEmail: string | null;
  isAdmin: boolean;
  isVerified: boolean;
  isBanned: boolean;
  authReady: boolean;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  userEmail: null,
  isAdmin: false,
  isVerified: false,
  isBanned: false,
  authReady: false,
});

export function useAuth() {
  return useContext(AuthContext);
}

function NavIcon({ name }: { name: "browse" | "seekers" | "services" | "jobs" | "ai" | "tg" | "post" | "chat" | "mine" | "admin" }) {
  const cls = "w-4 h-4 shrink-0 pointer-events-none";
  switch (name) {
    case "browse":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
        </svg>
      );
    case "seekers":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "services":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
        </svg>
      );
    case "jobs":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="20" height="14" x="2" y="7" rx="2" />
          <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
        </svg>
      );
    case "ai":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
        </svg>
      );
    case "tg":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m22 2-7 20-4-9-9-4Z" />
          <path d="M22 2 11 13" />
        </svg>
      );
    case "post":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v8M8 12h8" />
        </svg>
      );
    case "chat":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );
    case "mine":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="16" height="18" x="4" y="3" rx="2" />
          <path d="M8 8h8M8 12h8M8 16h5" />
        </svg>
      );
    case "admin":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2 4 5v6c0 5.5 3.4 10.4 8 11.9 4.6-1.5 8-6.4 8-11.9V5l-8-3Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
  }
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("pf-theme", next ? "dark" : "light");
    } catch {
      // Ignore storage errors
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle color theme"
      className={
        compact
          ? "p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          : "w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-xs font-medium text-slate-200 transition"
      }
    >
      {!compact && <span>{dark ? "Dark Mode" : "Light Mode"}</span>}
      {dark ? (
        <svg className="w-4 h-4 text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      ) : (
        <svg className="w-4 h-4 text-sky-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
      )}
    </button>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [isBanned, setIsBanned] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [unreadChats, setUnreadChats] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!authReady || !user) {
      setUnreadChats(0);
      return;
    }
    let active = true;
    async function fetchUnread() {
      try {
        const res = await fetch("/api/chat/threads", { cache: "no-store" });
        if (!res.ok || !active) return;
        const json = await res.json();
        if (active && typeof json.unread_count === "number") {
          setUnreadChats(json.unread_count);
        }
      } catch {
        // ignore unread fetch error
      }
    }
    fetchUnread();
    const timer = setInterval(fetchUnread, 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [authReady, user, pathname]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const authError = params.get("error_description") || params.get("error");
      if (authError && pathname === "/") {
        const isOtpExpired = params.get("error_code") === "otp_expired";
        router.replace(
          `/login?${isOtpExpired ? "mode=forgot&" : ""}error=${encodeURIComponent(authError)}`
        );
        return;
      }
    }
  }, [pathname, router]);

  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore service worker registration errors
      });
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setAuthReady(true);
      return;
    }

    const supabase = createClient();
    let active = true;

    async function syncAuth() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!active) return;

      if (session?.user) {
        setUser(session.user);
        setUserEmail(session.user.email ?? null);
      }

      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();

      if (!active) return;

      if (!currentUser) {
        setUser(null);
        setUserEmail(null);
        setIsAdmin(false);
        setIsVerified(false);
        setIsBanned(false);
        setAuthReady(true);
        return;
      }

      setUser(currentUser);
      setUserEmail(currentUser.email ?? null);
      const { data: prof } = await supabase
        .from("profiles")
        .select("role, verified, is_banned")
        .eq("id", currentUser.id)
        .maybeSingle();

      if (!active) return;
      setIsAdmin(prof?.role === "admin");
      setIsVerified(Boolean(prof?.verified));
      setIsBanned(Boolean(prof?.is_banned));
      setAuthReady(true);
    }

    syncAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY") {
        router.push("/reset-password");
        return;
      }
      if (!session?.user) {
        setUser(null);
        setUserEmail(null);
        setIsAdmin(false);
        setIsVerified(false);
        setIsBanned(false);
        setAuthReady(true);
      } else {
        setUser(session.user);
        setUserEmail(session.user.email ?? null);
        syncAuth();
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleLogout() {
    if (isSupabaseConfigured()) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    setUser(null);
    setUserEmail(null);
    setIsAdmin(false);
    setIsVerified(false);
    setIsBanned(false);
    router.push("/login");
    router.refresh();
  }

  const authValue: AuthContextValue = { user, userEmail, isAdmin, isVerified, isBanned, authReady };

  if (pathname === "/login" || pathname === "/reset-password") {
    return <AuthContext.Provider value={authValue}>{children}</AuthContext.Provider>;
  }

  const sidebarGroups: {
    heading: string;
    items: { href: string; label: string; icon: "browse" | "seekers" | "services" | "jobs" | "ai" | "tg" | "post" | "chat" | "mine" | "admin"; badge?: number }[];
  }[] = [
    {
      heading: "Stays (Flats & PGs)",
      items: [
        { href: "/", label: "Flats & PGs", icon: "browse" },
        { href: "/seekers", label: "Room Seekers", icon: "seekers" },
        { href: "/telegram", label: "TG Feed", icon: "tg" },
      ],
    },
    {
      heading: "Local Services & AI",
      items: [
        { href: "/services", label: "Services", icon: "services" },
        { href: "/ai-planner", label: "AI Settle Planner", icon: "ai" },
      ],
    },
    {
      heading: "Manage",
      items: [
        { href: "/chat", label: "Secure Chat", icon: "chat", badge: unreadChats },
        { href: "/publish", label: "Post", icon: "post" },
        { href: "/my-listings", label: "My Posts", icon: "mine" },
        ...(isAdmin ? [{ href: "/admin", label: "Admin", icon: "admin" as const }] : []),
      ],
    },
  ];

  const mobileNavItems: { href: string; label: string; icon: "browse" | "seekers" | "services" | "jobs" | "post" | "mine" | "admin" }[] = [
    { href: "/", label: "Stays", icon: "browse" },
    { href: "/services", label: "Services", icon: "services" },
    { href: "/seekers", label: "Seekers", icon: "seekers" },
    { href: "/publish", label: "Post", icon: "post" },
    { href: "/my-listings", label: "My Posts", icon: "mine" },
    ...(isAdmin ? [{ href: "/admin", label: "Admin", icon: "admin" as const }] : []),
  ];

  return (
    <AuthContext.Provider value={authValue}>
      <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <aside className="hidden md:flex md:w-64 md:flex-col bg-slate-900 dark:bg-slate-950 dark:border-r dark:border-slate-800/80 text-white shrink-0 sticky top-0 h-screen">
          <div className="p-4 border-b border-slate-800/80 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-400 to-emerald-600 flex items-center justify-center font-extrabold text-slate-950 shadow-lg shadow-teal-500/20">
              IS
            </div>
            <div>
              <div className="font-bold text-sm tracking-tight">IndiaSettle</div>
              <div className="text-[11px] text-slate-400">All-India Flats, PGs &amp; Services</div>
            </div>
          </div>

          <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
            {sidebarGroups.map((group) => (
              <div key={group.heading} className="space-y-1">
                <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {group.heading}
                </div>
                {group.items.map((item) => {
                  const active =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                        active
                          ? "bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-md shadow-teal-900/40"
                          : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                      }`}
                    >
                      <NavIcon name={item.icon} />
                      <span className="flex-1">{item.label}</span>
                      {item.badge && item.badge > 0 ? (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-400 text-slate-950">
                          {item.badge > 99 ? "99+" : item.badge}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="p-3 border-t border-slate-800/80 space-y-2.5">
            {user && <NotificationBellButton />}
            <InstallPwaButton />
            <ThemeToggle />
            {!authReady ? (
              <div className="text-xs text-slate-400 px-1 py-2">Checking session...</div>
            ) : userEmail ? (
              <>
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-xs text-slate-300 truncate" title={userEmail}>
                    {userEmail}
                  </span>
                  {isVerified && <VerifiedBadge className="shrink-0" />}
                </div>
                <button
                  onClick={handleLogout}
                  className="w-full py-2 rounded-xl bg-slate-800 hover:bg-red-600/90 text-xs font-semibold transition"
                >
                  Log Out
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="block w-full text-center py-2.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-110 text-xs font-semibold transition"
              >
                Login / Sign Up
              </Link>
            )}
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <header className="md:hidden fixed top-0 left-0 right-0 z-40 h-14 backdrop-blur-md bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-4 flex items-center justify-between gap-2">
            <Link href="/" className="flex items-center gap-2 font-bold text-sm text-slate-900 dark:text-white min-w-0 shrink">
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-400 to-emerald-600 text-slate-950 font-extrabold text-xs flex items-center justify-center shrink-0 shadow-sm">
                IS
              </span>
              <span className="truncate text-sm tracking-tight hidden min-[340px]:inline">IndiaSettle</span>
            </Link>

            <div className="flex items-center gap-1.5 shrink-0">
              <Link
                href="/chat"
                aria-label="Secure Chat"
                className={`relative inline-flex items-center gap-1 text-[11px] font-bold px-2 sm:px-2.5 py-1.5 rounded-lg transition whitespace-nowrap ${
                  pathname === "/chat"
                    ? "bg-teal-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                }`}
              >
                <NavIcon name="chat" />
                <span className="hidden sm:inline">Chat</span>
                {unreadChats > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[9px] font-extrabold bg-emerald-500 text-white">
                    {unreadChats > 9 ? "9+" : unreadChats}
                  </span>
                )}
              </Link>

              <Link
                href="/ai-planner"
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 sm:px-2.5 py-1.5 rounded-lg transition whitespace-nowrap ${
                  pathname === "/ai-planner"
                    ? "bg-teal-600 text-white"
                    : "bg-teal-50 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800"
                }`}
              >
                <span>✨</span>
                <span>AI</span>
                <span className="hidden sm:inline">Plan</span>
              </Link>

              <div className="hidden sm:block">
                <InstallPwaButton compact />
              </div>

              {user && <NotificationBellButton compact />}

              <ThemeToggle compact />

              {!authReady ? (
                <span className="text-xs text-slate-400 px-1">...</span>
              ) : userEmail ? (
                <>
                  {isVerified && <VerifiedBadge className="hidden sm:inline-flex" />}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="hidden sm:inline-flex text-xs font-semibold px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition whitespace-nowrap"
                  >
                    Log Out
                  </button>
                </>
              ) : (
                <Link
                  href="/login"
                  className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white transition whitespace-nowrap"
                >
                  Login
                </Link>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle menu"
                aria-expanded={mobileMenuOpen}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                {mobileMenuOpen ? (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                )}
              </button>
            </div>
          </header>

          {/* Responsive Mobile Slide-Down Menu Drawer */}
          {mobileMenuOpen && (
            <div className="md:hidden fixed inset-x-0 top-14 z-40 bg-white/98 dark:bg-slate-900/98 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-xl p-3 space-y-3 animate-fade-in">
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/chat"
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  <span>💬 Secure Chat</span>
                  {unreadChats > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500 text-white">
                      {unreadChats}
                    </span>
                  )}
                </Link>
                <Link
                  href="/ai-planner"
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-xs font-semibold text-teal-800 dark:text-teal-200"
                >
                  <span>✨ AI Settle Planner</span>
                </Link>
                <Link
                  href="/cities"
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  <span>🇮🇳 All-India Cities</span>
                </Link>
                <Link
                  href="/telegram"
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  <span>✈️ TG Feed</span>
                </Link>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <InstallPwaButton compact />
                {userEmail ? (
                  <div className="flex items-center gap-2 min-w-0 flex-1 justify-end">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[150px]" title={userEmail}>
                      {userEmail}
                    </span>
                    {isVerified && <VerifiedBadge className="shrink-0" />}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 hover:bg-red-100 transition shrink-0"
                    >
                      Log Out
                    </button>
                  </div>
                ) : (
                  <Link
                    href="/login"
                    className="text-xs font-bold px-4 py-1.5 rounded-lg bg-teal-600 text-white"
                  >
                    Login / Sign Up
                  </Link>
                )}
              </div>
            </div>
          )}

          <main className="flex-1 p-3 sm:p-4 md:p-6 pt-[4.5rem] sm:pt-[4.75rem] md:pt-6 pb-24 md:pb-8 max-w-6xl w-full mx-auto min-w-0 overflow-x-clip">
            {!isSupabaseConfigured() && (
              <div className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs">
                <strong>Setup needed:</strong> Add your Supabase URL &amp; Publishable Key in <code>.env.local</code>, run <code>supabase/schema.sql</code>, and restart <code>npm run dev</code>.
              </div>
            )}
            {isBanned && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-red-900 dark:text-red-200 text-xs font-semibold">
                Your account has been disabled by an administrator. You cannot post or edit listings or send requests.
              </div>
            )}
            <div key={pathname} className="animate-fade-in">
              {children}
            </div>
          </main>
        </div>

        {/* Mobile bottom nav */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 backdrop-blur-md bg-white/95 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-800 flex justify-around pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] px-1 shadow-lg">
          {mobileNavItems.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex-1 flex flex-col items-center justify-center py-1 rounded-xl text-[10.5px] font-semibold touch-manipulation transition ${
                  active
                    ? "text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <NavIcon name={item.icon} />
                <span className="pointer-events-none mt-0.5">{item.label}</span>
              </Link>
            );
          })}
        </nav>
        {/* Global Browser + In-App Notifications for Chat & Contact Inquiries */}
        <RealtimeNotifier
          userId={user?.id ?? null}
          onNewChatMessage={() => setUnreadChats((c) => c + 1)}
        />
      </div>
    </AuthContext.Provider>
  );
}
