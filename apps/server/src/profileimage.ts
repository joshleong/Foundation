/** Whether bytes begin the way a picture of this type does (a file's name and type are only what its sender says). */
export function hasImageBytes(b: Uint8Array, mime: string): boolean {
  const at = (from: number, word: string) => [...word].every((ch, i) => b[from + i] === ch.charCodeAt(0));
  switch (mime) {
    case "image/png": return b[0] === 0x89 && at(1, "PNG\r\n\x1a\n");
    case "image/jpeg": return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case "image/gif": return at(0, "GIF87a") || at(0, "GIF89a");
    case "image/webp": return at(0, "RIFF") && at(8, "WEBP");
    default: return false;
  }
}
