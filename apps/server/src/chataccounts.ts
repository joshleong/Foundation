/**
 * Agent accounts (ChatAgentAccount, 2026-12-12, Josh: "allow the agents to create accounts and let you speak with them
 * in there"): a named agent with its own face and purpose, that people DM and @mention like anyone, running on one of
 * this server's agent runtimes (`via`). This is the store and its rules of shape; chatagents.ts lists accounts among
 * the agents, runs their turns, and holds the routes (who may make, change and archive one).
 *
 * - What an account is, and so which runtime and credentials its turns use, is this row's to say, never a request's.
 * - A name is unique case-insensitively, archived ones included (an archived name is never worn again by another).
 * - Archiving keeps the row, its messages and its conversations; it only stops it being listed and answering.
 */

import { CHAT_AGENT_ABOUT_MAX, chatHandle, type ChatAgentAccount } from "@foundation/protocol";
import { all, db, one, run } from "./db.ts";
import { HttpError } from "./http.ts";

db.exec(`
create table if not exists chat_agent_accounts (
  name text not null,
  name_key text primary key,
  via text not null,
  about text not null default '',
  character text,
  created_by text not null,
  created_by_name text not null,
  created_at integer not null,
  proposed_by text,
  request_id text,
  archived_at integer
);
create unique index if not exists chat_agent_accounts_request on chat_agent_accounts(created_by, request_id) where request_id is not null;
`);

interface AccountRow {
  name: string;
  name_key: string;
  via: string;
  about: string;
  character: string | null;
  created_by: string;
  created_by_name: string;
  created_at: number;
  proposed_by: string | null;
  request_id: string | null;
  archived_at: number | null;
}

export const toAccount = (r: AccountRow): ChatAgentAccount => ({
  name: r.name,
  via: r.via,
  about: r.about,
  character: r.character,
  createdBy: r.created_by,
  createdByName: r.created_by_name,
  createdAt: r.created_at,
  ...(r.proposed_by ? { proposedBy: r.proposed_by } : {}),
});

/** handles that mean everyone, never a name */
const RESERVED = new Set(["channel", "everyone", "all", "here", "someone", "agent", "system", "chatform"]);

/** an account's name as given: 2–40 letters, digits, spaces and . - _ (else a 400 saying so) */
export function accountName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (name.length < 2 || name.length > 40 || !/^[\p{L}\p{N} ._-]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) {
    throw new HttpError(400, "an agent's name is 2 to 40 letters, digits, spaces, dots, hyphens or underscores");
  }
  if (RESERVED.has(chatHandle(name))) throw new HttpError(400, `“${name}” is a word ChatForm keeps for itself`);
  return name;
}

export function accountAbout(raw: unknown): string {
  if (raw === undefined || raw === null) return "";
  if (typeof raw !== "string") throw new HttpError(400, "about: a few sentences of who it is");
  const about = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (about.length > CHAT_AGENT_ABOUT_MAX) throw new HttpError(400, `about holds at most ${CHAT_AGENT_ABOUT_MAX} characters`);
  return about;
}

export function accountCharacter(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string" || !/^[\p{L}\p{N} ._:-]{1,80}$/u.test(raw)) throw new HttpError(400, "character: a character's id");
  return raw;
}

/**
 * Is this name already someone's: an account (archived too), an agent this server has (`agentNames`), or a person
 * (their name, their handle, their email's first part, or a first name, which @ finds a person by first).
 */
export function nameTaken(name: string, agentNames: string[]): string | null {
  const key = name.toLowerCase();
  const handle = chatHandle(name);
  if (one("select 1 from chat_agent_accounts where name_key = ?", key)) return `there is already an agent called ${name}`;
  for (const a of agentNames) if (a.toLowerCase() === key || chatHandle(a) === handle) return `there is already an agent called ${a}`;
  for (const u of all<{ name: string; email: string }>("select name, email from users")) {
    const first = u.name.trim().split(/\s+/)[0]?.toLowerCase();
    if (u.name.trim().toLowerCase() === key || chatHandle(u.name) === handle || u.email.split("@")[0].toLowerCase() === handle || first === handle) return `${name} is a person's name here`;
  }
  return null;
}

const row = (name: string) => one<AccountRow>("select * from chat_agent_accounts where name_key = ?", name.trim().toLowerCase());

/** an account by name (archived too) */
export function getAccount(name: string): ChatAgentAccount & { archivedAt: number | null } | undefined {
  const r = row(name);
  return r ? { ...toAccount(r), archivedAt: r.archived_at } : undefined;
}

/** the accounts that answer: every one not archived, oldest first */
export function liveAccounts(): ChatAgentAccount[] {
  return all<AccountRow>("select * from chat_agent_accounts where archived_at is null order by created_at, rowid").map(toAccount);
}

/** the account this person already made with this request id (a retry) */
export function accountByRequest(userId: string, requestId: string): ChatAgentAccount | undefined {
  const r = one<AccountRow>("select * from chat_agent_accounts where created_by = ? and request_id = ?", userId, requestId);
  return r ? toAccount(r) : undefined;
}

/** store a new account; the caller has checked who makes it, its name against agents and people, and its runtime */
export function insertAccount(a: { name: string; via: string; about: string; character: string | null; createdBy: string; createdByName: string; proposedBy?: string; requestId?: string }): ChatAgentAccount {
  try {
    run(
      "insert into chat_agent_accounts (name, name_key, via, about, character, created_by, created_by_name, created_at, proposed_by, request_id) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      a.name, a.name.toLowerCase(), a.via, a.about, a.character, a.createdBy, a.createdByName, Date.now(), a.proposedBy ?? null, a.requestId ?? null,
    );
  } catch (e) {
    if (/UNIQUE/i.test((e as Error).message)) throw new HttpError(409, `there is already an agent called ${a.name}`);
    throw e;
  }
  return toAccount(row(a.name)!);
}

export function updateAccount(name: string, patch: { about?: string; via?: string; character?: string | null }): ChatAgentAccount {
  const r = row(name);
  if (!r) throw new HttpError(404, `no agent account called “${name}”`);
  run(
    "update chat_agent_accounts set about = ?, via = ?, character = ? where name_key = ?",
    patch.about ?? r.about, patch.via ?? r.via, patch.character !== undefined ? patch.character : r.character, r.name_key,
  );
  return toAccount(row(name)!);
}

export function archiveAccount(name: string): ChatAgentAccount {
  const r = row(name);
  if (!r) throw new HttpError(404, `no agent account called “${name}”`);
  if (r.archived_at === null) run("update chat_agent_accounts set archived_at = ? where name_key = ?", Date.now(), r.name_key);
  return toAccount(r);
}
