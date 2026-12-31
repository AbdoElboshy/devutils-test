import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { platform } from "./index";
import type { User } from "./models";

type AuthContextValue = {
  enabled: boolean;
  loading: boolean;
  user: User | null;
  refresh(): Promise<void>;
  signOut(scope?: "local" | "global" | "others"): Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function PlatformAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(platform.auth.enabled);
  const revision = useRef(0);

  useEffect(() => {
    const unsubscribe = platform.auth.subscribe((next) => { revision.current++; setUser(next); setLoading(false); });
    return () => { revision.current++; unsubscribe(); };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    enabled: platform.auth.enabled,
    loading,
    user,
    refresh: async () => {
      const current = ++revision.current;
      setLoading(true);
      try {
        const next = await platform.auth.getUser();
        if (revision.current === current) setUser(next);
      } finally {
        if (revision.current === current) setLoading(false);
      }
    },
    signOut: async (scope = "local") => { await platform.auth.signOut(scope); if (scope !== "others") setUser(null); },
  }), [loading, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside PlatformAuthProvider.");
  return value;
}