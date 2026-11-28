import { QueryClient } from "@tanstack/react-query";
import { shouldRetry } from "./errors";

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetry,
        staleTime: 15_000,
        refetchOnWindowFocus: true,
        gcTime: 5 * 60_000,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export const queryKeys = {
  me: () => ["me"] as const,
  tree: (parentId: string | null) => ["tree", parentId] as const,
  page: (pageId: string) => ["page", pageId] as const,
  favorites: () => ["favorites"] as const,
  recent: () => ["recent"] as const,
  shared: () => ["shared"] as const,
  trash: () => ["trash"] as const,
  access: (pageId: string) => ["access", pageId] as const,
  publicLink: (pageId: string) => ["public-link", pageId] as const,
  invitations: (pageId: string) => ["invitations", pageId] as const,
  operation: (operationId: string) => ["operation", operationId] as const,
  database: (databaseId: string) => ["database", databaseId] as const,
  databaseRows: (databaseId: string, query?: unknown) =>
    (query === undefined ? ["database-rows", databaseId] : ["database-rows", databaseId, query]) as readonly unknown[],
  databaseRow: (databaseId: string, rowId: string) => ["database-row", databaseId, rowId] as const,
  deletedRows: (databaseId: string) => ["deleted-rows", databaseId] as const,
  databases: (q: string) => ["databases", q] as const,
};
