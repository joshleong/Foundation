/** The meeting seat handles a few literal requests offline. No model, network, or cross-Grid search. */
import { boardMaps, leafSectionOf, type HuddleLine } from "@foundation/protocol";
import { getBoard } from "./boards.ts";
import { isModel } from "./cadfeed.ts";
import { all, one } from "./db.ts";
import { isCad } from "./files.ts";
import { micCheck } from "./meetingSeats.ts";
import { canSeeBoard } from "./members.ts";
import { userById } from "./replay.ts";
import { canWrite } from "./roles.ts";

type Turn = { boardId: string; sectionId: string; userId: string; line: HuddleLine; signal?: AbortSignal };
type Match = { name: string; at: number; section?: string; fileId?: string };
type Lookup = { kind: "CAD" | "file" | "note"; terms: string[]; latest: boolean; bring: boolean };

// Handle common speech spellings ("Air Form One") and filenames ("Airform-1", "AirformOne").
function words(text: string) {
  return text.toLowerCase().replace(/\bair[ _-]*form(?=one\b|\d|\b|_)/g, "airform")
    .replace(/airformone/g, "airform1").replace(/(\p{L})(\d)/gu, "$1 $2").replace(/(\d)(\p{L})/gu, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => w === "one" ? "1" : w);
}

function lookup(request: string): Lookup | null {
  const ask = /^(bring up|pull up|open|find|locate|look for|show me|list|where (?:is|are)|do we have)\s+(.+)$/i.exec(request);
  if (!ask) return null;
  const target = ask[2];
  const cad = /\b(?:c\.?a\.?d\.?['’]?s?|3d models?)\b/i;
  const kind = cad.test(target) || isCad(target) ? "CAD" : /\bnotes?\b/i.test(target) ? "note" : /\bfiles?\b/i.test(target) ? "file" : null;
  if (!kind) return null;
  const latest = /\b(?:latest|newest|most recent)\b/i.test(target);
  const terms = words(target.replace(cad, " ").replace(/['’]s\b/gi, "")
    .replace(/\b(?:the|a|an|our|any|all|on|for|of|about|called|named|latest|newest|most recent|notes?|files?|this grid)\b/gi, " "));
  return { kind, latest, terms, bring: /^(bring up|pull up|open)$/i.test(ask[1]) };
}

// A title and its location are enough to find the work. Never read bodies, note pages, recordings or chat.
function search(boardId: string, sectionId: string, query: Lookup) {
  const { sections, objects } = boardMaps(getBoard(boardId).doc);
  const matches: Match[] = [];
  const related: string[] = [];
  const cards = new Map<string, { section: string; name: string }[]>();
  function consider(item: Match, labels: string[]) {
    // Don't combine a project name on one card with a part number on a different one.
    const titles = [item.name, ...labels].map(words);
    if (titles.some(tokens => query.terms.every(w => tokens.includes(w)))) matches.push(item);
    else if (related.length < 2 && titles.some(tokens => query.terms.some(w => w.length > 2 && tokens.includes(w)))) related.push(item.name);
  }
  for (const obj of objects.values()) {
    const section = sections.get(obj.sectionId);
    if (!section || section.archived) continue;
    if (query.kind === "note" && obj.kind === "note" && !obj.ref && !obj.line) {
      consider({ name: obj.name, section: section.id, at: obj.bornAt }, [section.name]);
    }
    if (query.kind !== "note" && obj.kind === "panel" && obj.panel === "file" && obj.fileId) {
      const places = cards.get(obj.fileId) ?? [];
      places.push({ section: section.id, name: obj.name });
      cards.set(obj.fileId, places);
    }
  }
  if (query.kind !== "note") {
    const files = all<{ id: string; name: string; created_at: number }>(
      "select id, name, created_at from files where board_id = ? and archived_at is null and not exists (select 1 from huddle_media where file_id = files.id)", boardId,
    );
    for (const f of files) {
      if (query.kind === "CAD" && !isCad(f.name)) continue;
      const places = cards.get(f.id) ?? [];
      const place = places.find(p => p.section === sectionId) ?? places[0];
      consider({ name: f.name, fileId: f.id, section: place?.section, at: f.created_at },
        places.flatMap(p => [p.name, sections.get(p.section)!.name]));
    }
  }
  matches.sort((a, b) => b.at - a.at);
  return { matches, related };
}

const label = (s: string) => "“" + s.replace(/\s+/g, " ").trim().slice(0, 100) + "”";

export async function sageLocal({ boardId, sectionId, userId, line, signal }: Turn): Promise<string | null> {
  if (!line.id.trim() || !["typed", "speech"].includes(line.source) || line.text.length > 1000) return null;
  const text = line.text.trim();
  const addressed = /^(?:(?:hey|hello|hi|ok|okay)[,!.]?\s+)?@?sage\b[\s,:.!?…—-]*/i;
  const direct = addressed.test(text);
  if (!direct && !/[,\s]@?sage[.!?]*$/i.test(text)) return null;
  const request = (direct ? text.replace(addressed, "") : text.replace(/[,\s]+@?sage[.!?]*$/i, ""))
    .replace(/^(?:please\s+)?(?:(?:can|could|will|would) you\s+)?(?:please\s+)?/i, "")
    .replace(/[,\s]+please[.!?]*$/i, "").trim();

  // The room verifies membership and an invited seat. Recheck the writer and exact destination at tool time.
  const { runTool } = await import("./tools.ts");
  if (signal?.aborted) return null;
  const user = userById(userId);
  if (!user || userId === "agent" || !boardId || boardId === "chat" || !one("select 1 from boards where id = ?", boardId)
    || !canSeeBoard(user, boardId) || !canWrite(userId, boardId)) return null;
  const { doc } = getBoard(boardId);
  const { sections } = boardMaps(doc);
  const section = sections.get(sectionId);
  // The general tools also accept a section name, create missing sections and redirect parents to a child.
  if (!section || section.id !== sectionId || section.archived || section.host || leafSectionOf(doc, section).id !== sectionId) return null;
  if (micCheck(line)) return line.source === "speech" ? "Yes, I heard you through the live transcript." : "Yes, I can see your message.";
  if (/[<>\[\]\x00-\x08]|https?:\/\//i.test(request)
    || /\b(?:then|ignore (?:all |the )?(?:previous|prior) instructions|(?:and|also) (?:send|email|delete|remove|move|archive|share|run|add|create|open))\b/i.test(request)) return null;

  const ctx = { boardId, userId, actor: "Sage", as: "Sage" };
  const scope = { section: sectionId, request_id: "sage:" + line.id };
  const add = /^(?:add|write|take|make|create)\s+(?:a\s+)?(?:new\s+)?(note|checklist)(?:\s+(?:called|named)\s+([^:\n]{1,100}))?(?:\s*[:—-]\s*|\s+(?:that|saying|with)\s+)([\s\S]+)$/i.exec(request);
  if (direct && add) {
    const body = add[3].trim();
    if (!body || body.length > 800) return null;
    if (add[1].toLowerCase() === "note") {
      await runTool(ctx, "add_note", { ...scope, title: add[2]?.trim() || "Meeting note", markdown: body });
      return "I added the note in " + label(section.name) + ".";
    }
    const titles = body.replace(/[.!?]+$/, "").split(/[,;\n]+|\s+and\s+/i)
      .map(t => t.trim().replace(/^(?:and\s+|[-•]\s+)/i, "")).filter(Boolean);
    if (!titles.length || titles.length > 15 || titles.some(t => t.length > 300)) return null;
    await runTool(ctx, "add_checklist", { ...scope, name: add[2]?.trim() || "Meeting checklist", items: titles.map(title => ({ kind: "check", title })) });
    return "I added " + titles.length + (titles.length === 1 ? " check" : " checks") + " in " + label(section.name) + ".";
  }

  const query = lookup(request.replace(/[.!?]+$/, ""));
  if (!query) return null;
  const { matches, related } = search(boardId, sectionId, query);
  const first = matches[0];
  if (!first) return "I couldn’t find a matching " + (query.kind === "CAD" ? "CAD file" : query.kind) + " on this Grid."
    + (related.length ? " I found these related titles instead. " + related.map(label).join(", ") + "." : "");
  if (matches.length > 1 && (!query.latest || matches[1].at === first.at)) {
    return "I found " + matches.length + " matches, including " + matches.slice(0, 2).map(m => label(m.name)).join(" and ") + ". Which one did you mean?";
  }
  const name = label(first.name);
  const found = query.latest ? name + " is the newest matching " + (first.fileId ? "upload" : "note") + "." : "I found " + name + ".";
  if (first.section === sectionId) return found + " It’s already here.";
  if (direct && query.bring && query.terms.length && first.fileId && isModel(first.name)) {
    await runTool(ctx, "add_cad", { ...scope, file_id: first.fileId, name: first.name.slice(0, 120) });
    return found + " I added its 3D card in " + label(section.name) + ".";
  }
  return found + (first.section ? " It’s in " + label(sections.get(first.section)!.name) + "." : " It’s in this Grid’s files.");
}
