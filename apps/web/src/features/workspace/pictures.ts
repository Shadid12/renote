import { successEnvelopeSchema } from "@renote/contracts";
import { z } from "zod";
import { apiRequest } from "../../lib/api/client";

export const PICTURE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export const MAX_PICTURE_SIZE = 20 * 1024 * 1024;

export function pictureUrl(assetId: string) {
  return `/api/v1/assets/${encodeURIComponent(assetId)}/content`;
}

export async function uploadPicture(pageId: string, file: File, signal?: AbortSignal) {
  if (!PICTURE_TYPES.includes(file.type))
    throw new Error("Choose a PNG, JPEG, GIF, or WebP picture.");
  if (!file.size || file.size > MAX_PICTURE_SIZE)
    throw new Error("Pictures must be between 1 byte and 20 MB.");
  const reservation = await apiRequest(`/api/v1/pages/${encodeURIComponent(pageId)}/assets`, {
    method: "POST",
    body: { filename: file.name, mediaType: file.type, size: file.size },
    signal,
    schema: successEnvelopeSchema(
      z.object({ id: z.string().min(1), state: z.literal("reserved") }),
    ),
  });
  const assetId = reservation.data.id;
  try {
    await apiRequest(pictureUrl(assetId), {
      method: "PUT",
      body: file,
      signal,
      schema: successEnvelopeSchema(z.object({ id: z.string(), state: z.literal("uploaded") })),
    });
    const result = await apiRequest(`/api/v1/assets/${encodeURIComponent(assetId)}/finalize`, {
      method: "POST",
      signal,
      schema: successEnvelopeSchema(
        z.object({ id: z.string(), state: z.literal("ready"), mediaType: z.string() }),
      ),
    });
    if (!PICTURE_TYPES.includes(result.data.mediaType)) {
      throw new Error(
        "This file is not a supported picture. Choose a PNG, JPEG, GIF, or WebP file.",
      );
    }
    return assetId;
  } catch (error) {
    // Unfinished uploads can be removed; finalized assets are retained by the server.
    void apiRequest(`/api/v1/assets/${encodeURIComponent(assetId)}`, {
      method: "DELETE",
      schema: successEnvelopeSchema(z.object({ ok: z.boolean() })),
    }).catch(() => undefined);
    throw error;
  }
}
