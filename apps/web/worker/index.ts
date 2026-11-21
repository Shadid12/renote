/**
 * Local/preview worker so SPA deep links and same-origin API routes resolve.
 * Application behavior lives in the React client. Real API handlers belong to
 * the backend lane; this worker only preserves routing until that lands.
 */
export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      return Response.json({ data: { ok: true } });
    }
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/collab/")) {
      return Response.json(
        {
          error: {
            code: "DEPENDENCY_UNAVAILABLE",
            message: "The Renote API is not configured in this frontend worker.",
            requestId: crypto.randomUUID(),
          },
        },
        { status: 503 },
      );
    }
    return new Response("Not found", { status: 404 });
  },
};
