"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

interface AuthContextValue {
  user: User | null;
  userEmail: string | null;
  isAdmin: boolean;
  authReady: boolean;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  userEmail: null,
  isAdmin: false,
  authReady: false,
});

export function useAuth() {
  return useContext(AuthContext);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState<boolean>(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setAuthReady(true);
      return;
    }

    const supabase = createClient();
    let active = true;

    async function syncAuth() {
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();

      if (!active) return;

      if (!currentUser) {
        setUser(null);
        setUserEmail(null);
        setIsAdmin(false);
        setAuthReady(true);
        return;
      }

      setUser(currentUser);
      setUserEmail(currentUser.email ?? null);
      const { data: prof } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", currentUser.id)
        .maybeSingle();

      if (!active) return;
      setIsAdmin(prof?.role === "admin");
      setAuthReady(true);
    }

    syncAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session?.user) {
        setUser(null);
        setUserEmail(null);
        setIsAdmin(false);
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
    router.push("/login");
    router.refresh();
  }

  const authValue: AuthContextValue = { user, userEmail, isAdmin, authReady };

  if (pathname === "/login") {
    return <AuthContext.Provider value={authValue}>{children}</AuthContext.Provider>;
  }

  const navItems = [
    { href: "/", label: "Browse", icon: "🏠" },
    { href: "/telegram", label: "TG Feed", icon: "✈️" },
    { href: "/publish", label: "Post", icon: "➕" },
    { href: "/my-listings", label: "My Posts", icon: "📋" },
    ...(isAdmin ? [{ href: "/admin", label: "Admin", icon: "⚡" }] : []),
  ];

  return (
    <AuthContext.Provider value={authValue}>
      <div className="min-h-screen flex flex-col md:flex-row bg-slate-100 text-slate-900">
        <aside className="hidden md:flex md:w-64 md:flex-col bg-slate-900 text-white shrink-0">
          <div className="p-4 border-b border-slate-800 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-teal-600 flex items-center justify-center font-extrabold">PF</div>
            <div>
              <div className="font-bold text-sm">Pune Flatmates</div>
              <div className="text-[11px] text-slate-400">Single Unified Channel</div>
            </div>
          </div>
          <nav className="flex-1 p-3 space-y-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition ${
                  pathname === item.href
                    ? "bg-teal-600 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <span>{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>
          <div className="p-3 border-t border-slate-800 space-y-2">
            {!authReady ? (
              <div className="text-xs text-slate-400 px-1 py-2">Checking session...</div>
            ) : userEmail ? (
              <>
                <div className="text-xs text-slate-300 truncate px-1" title={userEmail}>
                  {userEmail}
                </div>
                <button
                  onClick={handleLogout}
                  className="w-full py-2 rounded-lg bg-slate-800 hover:bg-red-700 text-xs font-semibold"
                >
                  Log Out
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="block w-full text-center py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-xs font-semibold"
              >
                Login / Sign Up
              </Link>
            )}
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          <header className="md:hidden bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
            <Link href="/" className="font-bold text-sm text-slate-900">Pune &amp; PCMC Flatmates</Link>
            {!authReady ? (
              <span className="text-xs text-slate-400">...</span>
            ) : userEmail ? (
              <button onClick={handleLogout} className="text-xs font-semibold px-2.5 py-1 border rounded-md">
                Log Out
              </button>
            ) : (
              <Link href="/login" className="text-xs font-semibold px-2.5 py-1 rounded-md bg-teal-600 text-white">
                Login
              </Link>
            )}
          </header>

          <main className="flex-1 p-4 md:p-6 pb-24 md:pb-8 max-w-6xl w-full mx-auto">
            {!isSupabaseConfigured() && (
              <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs">
                <strong>Setup needed:</strong> Add your Supabase URL &amp; Publishable Key in <code>.env.local</code>, run <code>supabase/schema.sql</code>, and restart <code>npm run dev</code>.
              </div>
            )}
            {children}
          </main>
        </div>

        {/* Mobile bottom nav (pointer-events-none on children for reliable touch) */}
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-slate-200 flex justify-around py-1.5 px-1 shadow-lg">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex-1 flex flex-col items-center justify-center py-1 rounded-md text-[10.5px] font-semibold touch-manipulation ${
                pathname === item.href ? "text-teal-700 bg-teal-50" : "text-slate-500"
              }`}
            >
              <span className="pointer-events-none text-base leading-tight">{item.icon}</span>
              <span className="pointer-events-none">{item.label}</span>
            </Link>
          ))}
        </nav>
      </div>
    </AuthContext.Provider>
  );
}
