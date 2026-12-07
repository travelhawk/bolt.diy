/*
 * Room tasks (FR-17): limits and image type detection shared by client and
 * server. No runtime imports, so the client can pre-check uploads with the
 * same rules the server enforces.
 */

export const TASK_LIMITS = {
  titleMaxChars: 80,
  bodyMaxChars: 4000,
  tasksPerRoom: 20,
  imagesPerTask: 3,
  imageMaxBytes: 3 * 1024 * 1024,
} as const;

export type TaskImageMime = 'image/png' | 'image/jpeg' | 'image/webp';

export const TASK_IMAGE_MIMES: readonly TaskImageMime[] = ['image/png', 'image/jpeg', 'image/webp'];

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) {
    return false;
  }

  return signature.every((value, index) => bytes[offset + index] === value);
}

/**
 * Image type from the file's magic bytes, or null for anything else. File
 * name and declared MIME type are never trusted.
 */
export function detectTaskImageMime(bytes: Uint8Array): TaskImageMime | null {
  if (startsWith(bytes, PNG)) {
    return 'image/png';
  }

  if (startsWith(bytes, JPEG)) {
    return 'image/jpeg';
  }

  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) {
    return 'image/webp';
  }

  return null;
}
