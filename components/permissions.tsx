"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { can, type Area, type Permissions } from "@/lib/rbac-shared";
import { signInAgain } from "@/lib/sign-in";

export interface Me {
  id: string;
  email: string;
  name: string | null;
  roles: string[];
  perms: Permissions;
}

const KEEP = "erp:me";
const Context = createContext<{ me: Me | null; loaded: boolean; renew: () => void }>({ me: null, loaded: false, renew: () => {} });

/** Pages are static, so who is signed in arrives here: from this tab's memory first, then from the server. */
export function PermissionsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const signedOut = pathname.startsWith("/auth");
  const open = signedOut || pathname === "/health";
  const [state, setState] = useState<{ me: Me | null; loaded: boolean }>({ me: null, loaded: false });
  const [turn, setTurn] = useState(0);
  const renew = useCallback(() => setTurn((n) => n + 1), []);

  useEffect(() => {
    if (signedOut) sessionStorage.removeItem(KEEP);
    if (open) return;
    let alive = true;
    try {
      const kept = sessionStorage.getItem(KEEP);
      if (kept) setState({ me: JSON.parse(kept) as Me, loaded: true });
    } catch {
      sessionStorage.removeItem(KEEP);
    }
    fetch("/api/me")
      .then((r) => {
        if (r.status === 401) signInAgain();
        return r.ok ? (r.json() as Promise<Me>) : null;
      })
      .catch(() => null)
      .then((me) => {
        if (!alive || !me) return;
        sessionStorage.setItem(KEEP, JSON.stringify(me));
        setState({ me, loaded: true });
      });
    return () => { alive = false; };
  }, [signedOut, open, turn]);

  const value = useMemo(() => ({ ...state, renew }), [state, renew]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const usePermissions = () => useContext(Context);

export function useCanView(areas: Area[]) {
  const { me } = usePermissions();
  return !!me && can(me.perms, areas, "view");
}

export function useCanEdit(areas: Area[]) {
  const { me } = usePermissions();
  return !!me && can(me.perms, areas, "edit");
}
