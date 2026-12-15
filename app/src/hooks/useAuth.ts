import { trpc } from "@/providers/trpc";
import { useCallback, useMemo } from "react";
import { TOKEN_KEY } from "@/lib/format";

export type AuthUser = {
  id: number;
  employeeId: string;
  name: string;
  email: string;
  role: "ADMIN" | "EMPLOYEE";
  storeId: number | null;
  storeName: string | null;
  language: "EN" | "FR";
};

export function useAuth() {
  const hasToken = typeof window !== "undefined" && !!localStorage.getItem(TOKEN_KEY);

  const { data: userData, isLoading, error } = trpc.auth.me.useQuery(undefined, {
    staleTime: 1000 * 60 * 5,
    retry: false,
    enabled: hasToken,
  });

  const logoutMutation = trpc.auth.logout.useMutation();

  const logout = useCallback(() => {
    // Log the logout server-side, then always clear the session locally.
    logoutMutation.mutateAsync().catch(() => undefined).finally(() => {
      localStorage.removeItem(TOKEN_KEY);
      window.location.href = "/login";
    });
  }, [logoutMutation]);

  const user: AuthUser | null = useMemo(
    () =>
      userData
        ? {
            id: userData.id,
            employeeId: userData.employeeId,
            name: userData.name,
            email: userData.email,
            role: userData.role as "ADMIN" | "EMPLOYEE",
            storeId: userData.storeId ?? null,
            storeName: userData.storeName ?? null,
            language: userData.language as "EN" | "FR",
          }
        : null,
    [userData],
  );

  return useMemo(
    () => ({
      user,
      isAuthenticated: !!user,
      isAdmin: user?.role === "ADMIN",
      isLoading: hasToken && isLoading,
      error,
      logout,
    }),
    [user, hasToken, isLoading, error, logout],
  );
}
