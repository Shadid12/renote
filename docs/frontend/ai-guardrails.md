# Writing agent limits

The writing agent supports summaries, proofreading, rewriting, shortening,
continuing prose, and writing feedback. It is not a general chat or coding tool.
Table/component actions are removed. Both classifier and generator receive a
text-only policy. The classifier fails closed. Semantic scope checks are
model-based mitigation, not a guarantee against all prompt injection.

The server validates action IDs and permits only balanced, attribute-free basic
text formatting in generated content. No links, code blocks, tables, media,
scripts, or components can be inserted by the agent. Unstructured model responses
are never displayed as a fallback. Existing non-text blocks cannot be replaced by
AI rewrites; select a text-only section instead.

## Budget

- 100,000 tokens per user per UTC day, shared across pages and devices.
- Generation requests set `max_tokens: 2000`; the separate scope classifier sets
  `max_tokens: 512`. Both calls count toward the daily budget, including refusals.
- Input: 1,000 instruction characters, 12,000 document characters, 8,000 selected
  characters, and a combined 16,000 UTF-8 bytes including the serialized request.
- The server atomically reserves a conservative upper-bound estimate before any
  outbound request. It uses UTF-8 byte counts plus prompt/router overhead, not an
  exact model tokenizer. Requests can be refused when insufficient budget remains
  for the reservation even if their eventual actual cost might have fit.
- Successful calls reconcile against consistent provider-reported token usage.
  Missing/zero usage uses a conservative estimate. Failed, interrupted, malformed,
  or truncated responses retain the entire reservation; they are not free retries.
- Token caps ultimately depend on provider enforcement. Responses reported as
  over-limit, empty, or incomplete are rejected and never applied.
- The panel shows remaining daily allowance and the midnight UTC reset. A failed
  request can reduce this allowance because it may already have consumed tokens.

## Deployment

Apply `0003_agent_usage.sql` to the API D1 database before deploying the new API.
The new `agent_usage` table stores only user ID, UTC date, and aggregate token count,
not prompts or generated content. Configure `LLM_API_KEY` as an API Worker secret.
