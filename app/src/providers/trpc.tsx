import { createTRPCReact } from "@trpc/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import superjson from "superjson";
import type { AppRouter } from "../../api/router";
import type { ReactNode } from "react";
import { authHeaders, TOKEN_KEY } from "@/lib/format";

export const trpc = createTRPCReact<AppRouter>();

function isUnauthorized(err: unknown) {
  return err instanceof TRPCClientError && err.data?.code === "UNAUTHORIZED";
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({
    // Session expired on any screen → back to login.
    onError: (err) => {
      if (isUnauthorized(err) && localStorage.getItem(TOKEN_KEY) && window.location.pathname !== "/login") {
        localStorage.removeItem(TOKEN_KEY);
        window.location.href = "/login";
      }
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      refetchOnWindowFocus: true,
      retry: (count, err) => !isUnauthorized(err) && count < 2,
    },
  },
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      headers: authHeaders,
    }),
  ],
});

export function TRPCProvider({ children }: { children: ReactNode }) {
  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    </trpc.Provider>
  );
}
