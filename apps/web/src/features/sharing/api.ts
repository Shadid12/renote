import {
  accessSchema,
  invitationAcceptSchema,
  invitationLookupSchema,
  invitationSchema,
  inviteResponseSchema,
  okSchema,
  publicLinkSchema,
  publicPageSchema,
  successEnvelopeSchema,
  type ShareRole,
} from "@renote/contracts";
import { z } from "zod";
import { apiRequest } from "../../lib/api/client";

const accessResponse = successEnvelopeSchema(accessSchema);
const invitationList = successEnvelopeSchema(z.array(invitationSchema));
const inviteResponse = successEnvelopeSchema(inviteResponseSchema);
const okResponse = successEnvelopeSchema(okSchema);

export function fetchAccess(pageId: string, signal?: AbortSignal) {
  return apiRequest(`/api/v1/pages/${pageId}/access`, { schema: accessResponse, signal }).then(
    (result) => result.data,
  );
}

export function fetchInvitations(pageId: string, signal?: AbortSignal) {
  return apiRequest(`/api/v1/pages/${pageId}/invitations`, {
    schema: invitationList,
    signal,
  }).then((result) => result.data);
}

export function createInvitation(pageId: string, input: { email: string; role: ShareRole }) {
  return apiRequest(`/api/v1/pages/${pageId}/invitations`, {
    method: "POST",
    body: input,
    schema: inviteResponse,
  }).then((result) => result.data);
}

export function resendInvitation(invitationId: string) {
  return apiRequest(`/api/v1/invitations/${invitationId}/resend`, {
    method: "POST",
    schema: okResponse,
  });
}

export function revokeInvitation(invitationId: string) {
  return apiRequest(`/api/v1/invitations/${invitationId}`, {
    method: "DELETE",
    schema: okResponse,
  });
}

export function updateGrant(pageId: string, userId: string, role: ShareRole) {
  return apiRequest(`/api/v1/pages/${pageId}/grants/${userId}`, {
    method: "PATCH",
    body: { role },
    schema: okResponse,
  });
}

export function removeGrant(pageId: string, userId: string) {
  return apiRequest(`/api/v1/pages/${pageId}/grants/${userId}`, {
    method: "DELETE",
    schema: okResponse,
  });
}

export function lookupInvitation(token: string, signal?: AbortSignal) {
  return apiRequest(`/api/v1/invitations/lookup?token=${encodeURIComponent(token)}`, {
    schema: successEnvelopeSchema(invitationLookupSchema),
    signal,
  }).then((result) => result.data);
}

export function acceptInvitation(token: string) {
  return apiRequest("/api/v1/invitations/accept", {
    method: "POST",
    body: { token },
    schema: successEnvelopeSchema(invitationAcceptSchema),
    idempotencyKey: `accept:${token}`,
  }).then((result) => result.data);
}

const publicLinkResponse = successEnvelopeSchema(publicLinkSchema);
const publicPageResponse = successEnvelopeSchema(publicPageSchema);

export function fetchPublicLink(pageId: string, signal?: AbortSignal) {
  return apiRequest(`/api/v1/pages/${pageId}/public-link`, {
    schema: publicLinkResponse,
    signal,
  }).then((result) => result.data);
}

export function setPublicLink(pageId: string, enabled: boolean) {
  return apiRequest(`/api/v1/pages/${pageId}/public-link`, {
    method: "PUT",
    body: { enabled },
    schema: publicLinkResponse,
  }).then((result) => result.data);
}

export function fetchPublicPage(token: string, signal?: AbortSignal) {
  return apiRequest(`/api/v1/public/${encodeURIComponent(token)}`, {
    schema: publicPageResponse,
    signal,
  }).then((result) => result.data);
}
