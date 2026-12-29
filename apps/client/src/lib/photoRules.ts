/** What a profile photo may be, before it is sent (the server says the same, apps/server/src/profile.ts). */
export const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const PHOTO_MAX = 8 * 1024 * 1024;

/** what is wrong with a file as a photo, in a sentence; null when it can go */
export function photoProblem(file: { type: string; size: number }): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return "A photo is a PNG, JPEG, WebP or GIF picture.";
  if (file.size > PHOTO_MAX) return "That picture is over 8 MB. Choose a smaller one.";
  if (!file.size) return "That file is empty.";
  return null;
}
