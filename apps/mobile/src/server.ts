/**
 * What a server says it is. `GET /api/server` answers anyone with its name, version, kind and how one signs in
 * (apps/server/src/network.ts serverInfo). The phone reads that answer and nothing else before a person signs in.
 */

export interface ServerSays {
  name: string;
  version: string;
  kind: "local" | "network" | "hosted";
  you: "this-computer" | "network" | "elsewhere";
  invite: boolean;
}

/** what came back from the address: an HTTP answer, or the reason there was none */
export type Answer = { status: number; body: string } | { failed: "unreachable" | "not-private" };

export type Checked = { ok: true; says: ServerSays } | { ok: false; why: "unreachable" | "not-private" | "not-foundation" | "refused"; says: string };

const KINDS = ["local", "network", "hosted"] as const;
const WHERE = ["this-computer", "network", "elsewhere"] as const;

function json(body: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(body);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** read the answer to GET /api/server: the server's own words when it is a Foundation, a plain sentence when not */
export function readAnswer(answer: Answer, host: string): Checked {
  if ("failed" in answer) {
    return answer.failed === "not-private"
      ? { ok: false, why: "not-private", says: `${host} is not on a private network from here. This app is for a server on your own network.` }
      : { ok: false, why: "unreachable", says: `${host} did not answer. Check the address, that the server is open to its network, and that this phone is on the same Wi-Fi or tailnet.` };
  }
  const body = json(answer.body);
  if (answer.status === 200 && body) {
    const { name, version, kind, you, signIn } = body;
    const doors = signIn && typeof signIn === "object" ? (signIn as Record<string, unknown>) : null;
    if (name === "Foundation" && typeof version === "string" && KINDS.includes(kind as never) && WHERE.includes(you as never) && doors) {
      return { ok: true, says: { name, version: version.slice(0, 40), kind: kind as ServerSays["kind"], you: you as ServerSays["you"], invite: doors.invite === true } };
    }
  }
  // a Foundation that refuses says why in { error } (a name it does not answer to is a 421): pass its words on
  if (answer.status >= 400 && body && typeof body.error === "string" && /Foundation/.test(body.error)) {
    return { ok: false, why: "refused", says: body.error.slice(0, 300) };
  }
  return { ok: false, why: "not-foundation", says: `${host} answered, but not as a Foundation server.` };
}

/** the server's kind, as its own server panel words it (docs/server.md) */
export const KIND_WORDS: Record<ServerSays["kind"], string> = {
  local: "This computer only",
  network: "Open to its network",
  hosted: "Hosted",
};

export const WHERE_WORDS: Record<ServerSays["you"], string> = {
  "this-computer": "At the server's computer",
  network: "On its network",
  elsewhere: "Outside its network",
};
