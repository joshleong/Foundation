/**
 * A file as an email someone sends themselves: a draft (.eml) with the file attached, which the computer's own mail
 * program opens ready to address and send. Nothing is sent from here.
 */
const b64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/.{1,76}/g, "$&\r\n").trimEnd();
};
const word = (s: string) => `=?utf-8?B?${b64(new TextEncoder().encode(s)).replace(/\r\n/g, "")}?=`;
/** nothing in a name may start a header of its own */
const flat = (s: string) => s.replace(/[\r\n"\\]+/g, " ").trim();

export async function draftMail(subject: string, files: readonly File[], text = ""): Promise<Blob> {
  const edge = "foundation-drawing-7f3a1c";
  const parts = await Promise.all(files.map(async (f) => `--${edge}\r\nContent-Type: ${f.type || "application/octet-stream"}; name="${word(flat(f.name))}"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${word(flat(f.name))}"\r\n\r\n${b64(new Uint8Array(await f.arrayBuffer()))}\r\n`));
  const said = `--${edge}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(new TextEncoder().encode(text))}\r\n`;
  // X-Unsent opens it to be written on, not read
  return new Blob([`To: \r\nSubject: ${word(flat(subject))}\r\nX-Unsent: 1\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="${edge}"\r\n\r\n${said}${parts.join("")}--${edge}--\r\n`], { type: "message/rfc822" });
}
