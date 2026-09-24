"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

// Zod v4 probes `new Function("")` to decide whether to compile validators.
// The content security policy forbids eval, so every page that parsed a schema
// in the browser filed a CSP violation report for the probe -- noise that
// would bury a real violation once the policy is enforced. Jitless skips the
// probe; validation is unchanged. This module runs on every page (root layout).
z.config({ jitless: true });

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
