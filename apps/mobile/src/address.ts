/**
 * Which server addresses this phone accepts. The app is for a Foundation server on a person's own network, so
 * an address is accepted only when it names one: a private LAN address, a tailnet address, or a name that only
 * resolves on such a network. The same rule is in Rust (src-tauri/src/address.rs), which is the one that opens
 * the page; both read test/address-cases.json, so they cannot drift.
 *
 * A name is judged by how it is written. What it resolves to is checked where the connection is made (the
 * native side's Check refuses a name that resolves to anything but a private address).
 */

export type AddressKind = "lan" | "tailnet";

export type Refusal = "empty" | "malformed" | "scheme" | "credentials" | "loopback" | "link-local" | "public";

export type Parsed = { ok: true; origin: string; host: string; kind: AddressKind } | { ok: false; why: Refusal; says: string };

const SAYS: Record<Refusal, string> = {
  empty: "Type the server's address, as its server panel shows it under On your network.",
  malformed: "That is not an address. It looks like http://192.168.1.20:4410.",
  scheme: "An address starts with http:// or https://.",
  credentials: "An address carries no user name or password.",
  loopback: "That address is this phone itself. Type the address of the computer the server runs on.",
  "link-local": "That address works only between two devices on one cable or hotspot. Use the server's Wi-Fi or tailnet address.",
  public: "That address is on the public internet. This app is for a server on your own network: a Wi-Fi or tailnet address.",
};

const refuse = (why: Refusal): Parsed => ({ ok: false, why, says: SAYS[why] });

function v4Kind(a: number, b: number): AddressKind | Refusal {
  if (a === 127 || a === 0) return "loopback";
  if (a === 169 && b === 254) return "link-local";
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return "lan";
  // 100.64.0.0/10: carrier-grade NAT space, which is where Tailscale puts a tailnet
  if (a === 100 && b >= 64 && b <= 127) return "tailnet";
  return "public";
}

function v6Kind(host: string): AddressKind | Refusal {
  const h = host.toLowerCase();
  if (h === "::1" || h === "::") return "loopback";
  if (/^fe[89ab][0-9a-f]:/.test(h)) return "link-local";
  // Tailscale's own unique-local prefix, then the rest of fc00::/7
  if (h.startsWith("fd7a:115c:a1e0:")) return "tailnet";
  if (/^f[cd][0-9a-f]{2}:/.test(h)) return "lan";
  return "public";
}

function nameKind(name: string): AddressKind | Refusal {
  if (name === "localhost" || name.endsWith(".localhost")) return "loopback";
  if (name.endsWith(".ts.net")) return "tailnet";
  // a computer's own name on a LAN: one label (OFFICE-PC), or its mDNS name (office-pc.local)
  if (!name.includes(".") || name.endsWith(".local")) return "lan";
  return "public";
}

/** the origin a typed address names, if this phone accepts it; otherwise why not, in a sentence */
export function parseAddress(input: string): Parsed {
  const typed = input.trim();
  if (!typed) return refuse("empty");
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `http://${typed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return refuse("malformed");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return refuse("scheme");
  if (url.username || url.password) return refuse("credentials");
  // the URL parser has already normalised the host: 0x7f.1 and 2130706433 arrive here as 127.0.0.1
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return refuse("malformed");
  let kind: AddressKind | Refusal;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) kind = v4Kind(Number(v4[1]), Number(v4[2]));
  else if (host.startsWith("[")) kind = v6Kind(host.slice(1, -1));
  else kind = nameKind(host);
  if (kind !== "lan" && kind !== "tailnet") return refuse(kind);
  return { ok: true, origin: url.origin, host: url.host, kind };
}
