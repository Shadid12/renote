// Browser MediaRecorder containers. Do not trust an audio Content-Type without
// checking its container signature; unknown files retain download-only behavior.
export function recordingMediaType(data: Uint8Array, declared: string): string | null {
  const type = declared.split(';')[0]!.toLowerCase();
  const header = new TextDecoder().decode(data.slice(0, 4096));
  if (type === 'audio/webm' && data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3 && header.includes('webm')) return type;
  if (type === 'audio/ogg' && header.startsWith('OggS') && header.includes('OpusHead')) return type;
  if (type === 'audio/mp4' && data.length >= 12 && header.slice(4, 8) === 'ftyp' && ['M4A ', 'isom', 'iso5', 'iso6', 'mp41', 'mp42'].includes(header.slice(8, 12))) return type;
  return null;
}

export function audioRange(header: string, size: number): { offset: number; length: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) return null;
  return { offset: start, length: end - start + 1 };
}
