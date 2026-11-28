import { ErrorState, Skeleton } from "@renote/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { isApiError } from "../../lib/api/errors";
import { DocumentEditor } from "../workspace/document-editor";
import { fetchPublicPage } from "./api";

export function PublicPage() {
  const { token = "" } = useParams();
  const page = useQuery({
    queryKey: ["public-page", token],
    queryFn: ({ signal }) => fetchPublicPage(token, signal),
    enabled: Boolean(token),
    retry: false,
  });

  if (!token || (page.isError && isApiError(page.error) && page.error.status === 404)) {
    return (
      <main className="mx-auto max-w-lg p-8">
        <ErrorState
          title="This page is not public"
          message="The link is invalid, or the owner has turned sharing off."
        />
        <p className="mt-6 text-sm">
          <Link to="/" className="underline">
            Go to Renote
          </Link>
        </p>
      </main>
    );
  }
  if (page.isPending) {
    return (
      <main className="mx-auto max-w-3xl p-8" aria-busy="true">
        <Skeleton className="h-10 w-2/3" />
        <span className="sr-only">Loading public note</span>
      </main>
    );
  }
  if (page.isError || !page.data) {
    return (
      <main className="mx-auto max-w-lg p-8">
        <ErrorState
          title="This page could not be loaded"
          message="The public page did not respond. Try opening the link again."
          onRetry={() => void page.refetch()}
        />
      </main>
    );
  }

  return (
    <DocumentEditor
      pageId={`public:${token}`}
      title={page.data.title}
      editable={false}
      onTitleChange={() => undefined}
      onTitleBlur={() => undefined}
      titleStatus="Published note"
      actions={
        <span className="docx-save-status" role="status">
          Public
        </span>
      }
      snapshot={{
        document: page.data.document,
        generation: 0,
        sequence: 0,
      }}
    />
  );
}
