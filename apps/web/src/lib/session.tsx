import { meSchema, successEnvelopeSchema, type Me } from "@renote/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { apiRequest } from "./api/client";
import { authClient } from "./api/auth";
import { ApiError, isApiError } from "./api/errors";
import { queryKeys } from "./api/query-client";

const AUTH_CHANNEL = "renote-auth";

interface SessionValue {
  me: Me | null;
  status: "loading" | "anonymous" | "unverified" | "ready" | "error";
  errorMessage?: string;
  refresh: () => Promise<void>;
  signOut: (allDevices?: boolean) => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.me(),
    queryFn: ({ signal }) =>
      apiRequest("/api/v1/me", { schema: successEnvelopeSchema(meSchema), signal }).then((result) => result.data),
    retry: (count, error) => (isApiError(error) && error.status === 401 ? false : count < 1),
  });

  const clearPrivateData = useCallback(() => {
    queryClient.removeQueries({
      predicate: (item) => item.queryKey[0] !== "me",
    });
    // null is not anonymous: the router treats a missing user as unverified and
    // sends them back to /verify-email. Record an explicit signed-out error.
    queryClient.setQueryData(queryKeys.me(), undefined);
    const error = signedOutError();
    queryClient.setQueryDefaults(queryKeys.me(), {
      queryFn: () => Promise.reject(error),
    });
    queryClient
      .getQueryCache()
      .find({ queryKey: queryKeys.me() })
      ?.setState({
        data: undefined,
        dataUpdatedAt: Date.now(),
        error,
        errorUpdatedAt: Date.now(),
        status: "error",
        fetchStatus: "idle",
      });
  }, [queryClient]);

  useEffect(() => {
    const channel = new BroadcastChannel(AUTH_CHANNEL);
    channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === "session-ended") {
        clearPrivateData();
        void query.refetch();
      }
    };
    return () => channel.close();
    // Broadcast listeners are process-wide and should not resubscribe per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient]);

  const value = useMemo<SessionValue>(() => {
    const me = query.data ?? null;
    let status: SessionValue["status"] = "loading";
    if (query.isLoading) status = "loading";
    else if (isApiError(query.error) && query.error.status === 401) status = "anonymous";
    else if (query.isError) status = "error";
    else if (!me?.user.emailVerified) status = "unverified";
    else status = "ready";
    return {
      me: status === "anonymous" ? null : me,
      status,
      errorMessage: query.error instanceof Error ? query.error.message : undefined,
      refresh: async () => {
        await query.refetch();
      },
      signOut: async (allDevices = false) => {
        const result = await (allDevices ? authClient.signOutAll() : authClient.signOut());
        if (!result.ok) {
          throw new Error(result.message ?? "Could not sign out. Please try again.");
        }
        clearPrivateData();
        const channel = new BroadcastChannel(AUTH_CHANNEL);
        channel.postMessage({ type: "session-ended" });
        channel.close();
      },
    };
  }, [clearPrivateData, query]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used within SessionProvider");
  return value;
}

function signedOutError() {
  return new ApiError({
    status: 401,
    code: "UNAUTHENTICATED",
    message: "Sign in to continue.",
    requestId: "signed-out",
  });
}
