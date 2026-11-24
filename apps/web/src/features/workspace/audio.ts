import { successEnvelopeSchema } from "@renote/contracts";
import { z } from "zod";
import { apiRequest } from "../../lib/api/client";

export const MAX_AUDIO_SIZE = 20 * 1024 * 1024;
export const RECORDING_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];
export const AUDIO_TYPES = ["audio/webm", "audio/mp4", "audio/ogg"];

export function audioUrl(assetId: string) {
  return `/api/v1/assets/${encodeURIComponent(assetId)}/content`;
}

export function formatRecordingTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export async function uploadRecording(pageId: string, blob: Blob, signal?: AbortSignal) {
  const mediaType = blob.type.split(";")[0]!;
  if (!AUDIO_TYPES.includes(mediaType)) throw new Error("This recording format is not supported.");
  if (!blob.size || blob.size > MAX_AUDIO_SIZE)
    throw new Error("Recordings must be between 1 byte and 20 MB. Try a shorter recording.");
  const extension = mediaType === "audio/mp4" ? "m4a" : mediaType.split("/")[1];
  const reservation = await apiRequest(`/api/v1/pages/${encodeURIComponent(pageId)}/assets`, {
    method: "POST",
    body: { filename: `Recording-${Date.now()}.${extension}`, mediaType, size: blob.size },
    signal,
    schema: successEnvelopeSchema(
      z.object({ id: z.string().min(1), state: z.literal("reserved") }),
    ),
  });
  const assetId = reservation.data.id;
  try {
    await apiRequest(audioUrl(assetId), {
      method: "PUT",
      body: blob,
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
    if (!AUDIO_TYPES.includes(result.data.mediaType))
      throw new Error("The recording could not be verified. Please record again.");
    return assetId;
  } catch (error) {
    void apiRequest(`/api/v1/assets/${encodeURIComponent(assetId)}`, {
      method: "DELETE",
      schema: successEnvelopeSchema(z.object({ ok: z.boolean() })),
    }).catch(() => undefined);
    throw error;
  }
}
