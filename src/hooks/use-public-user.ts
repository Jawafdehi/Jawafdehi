import { useCallback, useEffect, useState } from "react";

import { getPublicUser, signOutPublic, type PublicUser } from "@/services/public-oidc";

/** The public (commenting) user. SSR-safe: null until a client effect resolves it. */
export function usePublicUser() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    getPublicUser()
      .then((u) => live && setUser(u))
      .catch(() => live && setUser(null))
      .finally(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);

  /** A fresh token right before a write (it may have expired since load). */
  const token = useCallback(async () => {
    const u = await getPublicUser();
    setUser(u);
    return u?.accessToken ?? null;
  }, []);

  const signOut = useCallback(async () => {
    await signOutPublic();
    setUser(null);
  }, []);

  return { user, ready, token, signOut };
}
