import { z } from "zod";
import type { UserInfo } from "@foundation/protocol";
import { review } from "./meetings.ts";
import { HttpError, readJson, type Req, type Router } from "./http.ts";
import { config } from "./config.ts";
import { db, one, run } from "./db.ts";
import { requireWriter } from "./roles.ts";
import * as chat from "./chat.ts";
import { channelInfo, postMessage, isSlackPerson, slackPeople, SlackError } from "./slack.ts";
import { audit } from "./audit.ts";

const approval = z.object({
  kind: z.enum(["person", "channel", "slack", "slack-person"]),
  id: z.string().min(1).max(120),
  revision: z.string().uuid(),
  text: z.string().min(1).max(2048),
  confirm: z.literal(true),
  request_id: z.string().min(1).max(100),
});

// One server-rendered message for preview and delivery. Never interpret a title from a draft
// as mentions, mrkdwn, a second join link or a bidirectional override.
function invitation(req: Req) {
  const { user, board, portal, draft, link, gridName, sectionName, shareable } = review(req);
  if (!draft) throw new HttpError(409, "Save the meeting first.");
  if (draft.private) throw new HttpError(403, "Invite private meeting guests by email from Calendar.");
  const local = config.devLogin && /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\//.test(link);
  if (!shareable && !local) throw new HttpError(409, "Set a shared HTTPS client address before inviting people.");
  const slackDemo = config.devLogin && /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(process.env.SLACK_API_BASE ?? "");
  const plain = (value: string) => value.replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+/gi, "").replace(/[<>@&|\u0060*_~\[\]\\\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
  const title = plain(draft.name) || "Grid meeting";
  let when: string;
  try {
    when = new Date(draft.startsAt).toLocaleString("en-US", {
      timeZone: req.query.get("zone") || "UTC", timeZoneName: "short", year: "numeric",
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    });
  } catch {
    throw new HttpError(400, "Choose a valid time zone.");
  }
  const guest = new URL(link).pathname.startsWith("/meet/");
  const location = guest ? "Join the call in ChatForm · host approval required" :
    [plain(gridName).slice(0, 120), plain(sectionName).slice(0, 120), "Grid access required"].filter(Boolean).join("  /  ");
  const text = [title, when + " · " + draft.durationMinutes + " min", plain(draft.agenda ?? ""), location, link].filter(Boolean).join("\n");
  return { user, board, portal, preview: { text, link, gridName, sectionName, revision: draft.revision, shareable, slackDemo } };
}

// Slack does not make retries safe. Reserve the request before posting and keep an
// uncertain result reserved across restarts. Only a definite rejection permits retry.
db.exec(`create table if not exists meeting_slack_posts (
  actor text, request_id text, revision text not null, destination text not null, status text not null,
  primary key(actor, request_id)
)`);

async function sendSlack(req: Req, input: z.infer<typeof approval>) {
  const { user, board, portal, preview } = invitation(req);
  if (!preview.shareable && !preview.slackDemo) throw new HttpError(409, "Set a shared HTTPS client address before inviting Slack.");
  const direct = input.kind === "slack-person";
  if (direct ? !/^U[A-Z0-9]{5,30}$/.test(input.id) : !/^[CG][A-Z0-9]{4,30}$/.test(input.id))
    throw new HttpError(400, "Choose a person or channel in Slack.");
  const key = [user.id, input.request_id];
  if (!run(`insert into meeting_slack_posts values (?, ?, ?, ?, 'pending')
      on conflict(actor, request_id) do update set status='pending'
      where status='rejected' and revision=excluded.revision and destination=excluded.destination`,
      ...key, input.revision, input.id).changes) {
    const prior = one<{ status: string }>("select status from meeting_slack_posts where actor=? and request_id=? and revision=? and destination=?", ...key, input.revision, input.id);
    if (prior?.status === "sent") return { sent: true };
    throw new HttpError(409, "Check Slack for the previous invitation before sending another.");
  }
  let status = "rejected";
  try {
    if (direct) {
      if (!await isSlackPerson(input.id)) throw new HttpError(409, "Choose an active Slack teammate.");
    } else {
      const channel = await channelInfo(input.id, true);
      if (!channel.member || channel.id !== input.id) throw new HttpError(409, "Add Foundation to that Slack channel first.");
    }
    checkPreview(invitation(req).preview, input);
    status = "pending";
    const { ts } = await postMessage(input.id, preview.text, user, {}, { join: false, asBot: true });
    if (!ts) throw new HttpError(502, "Check Slack for the invitation before retrying.");
    status = "sent";
    return { sent: true };
  } catch (e) {
    if (e instanceof SlackError) {
      status = "rejected";
      throw new HttpError(502, e.message);
    }
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, "No confirmation received. Check Slack for the invitation before retrying.");
  } finally {
    run("update meeting_slack_posts set status=? where actor=? and request_id=?", status, ...key);
    audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, board_id: board, door: "route", action: "meeting.slack", target: portal, approved_by: user.id, decision: "allowed", service: "Slack", provenance: "external", result: status === "sent" ? "ok" : "error" });
  }
}

function checkPreview(preview: ReturnType<typeof invitation>["preview"], input: z.infer<typeof approval>) {
  if (preview.revision !== input.revision || preview.text !== input.text)
    throw new HttpError(409, "This meeting changed. Reopen Schedule to review it.");
}

export function meetingInviteRoutes(r: Router) {
  const path = "/api/boards/:id/meetings/:portal/invite";
  r.get(path, (req) => invitation(req).preview);
  r.get(path + "/slack-people", async (req) => {
    const { preview } = invitation(req);
    if (!preview.shareable && !preview.slackDemo) throw new HttpError(409, "Create a shared link first.");
    try { return { people: await slackPeople() }; }
    catch (e) { throw new HttpError(502, e instanceof SlackError ? e.message : "Slack could not load the people list."); }
  });
  r.post(path, async (req) => {
    const parsed = approval.safeParse(await readJson(req));
    if (!parsed.success) throw new HttpError(400, "Choose who to invite and confirm the message.");
    const input = parsed.data;
    const { user, board, portal, preview } = invitation(req);
    checkPreview(preview, input);
    if (input.kind === "slack" || input.kind === "slack-person") return sendSlack(req, input);

    requireWriter(user);
    const by = chat.personParty(user);
    let channel;
    if (input.kind === "person") {
      const other = one<Pick<UserInfo, "id" | "name" | "color">>("select id,name,color from users where id=?", input.id);
      if (!other || other.id === user.id) throw new HttpError(404, "Choose another person in ChatForm.");
      channel = chat.openDirect([by, chat.personParty(other)]);
    } else {
      channel = chat.requireChannel(user, input.id);
    }
    if (channel.archivedAt || channel.origin || channel.kind === "portal" || channel.kind === "agent" ||
        (channel.kind === "dm" || channel.kind === "group") && channel.members?.some((m) => m.kind !== "person"))
      throw new HttpError(409, "Choose an active ChatForm conversation without a bridge.");
    // Send a navigation target only. Sharing a card snapshot could also attach its files.
    chat.postMessage(channel.id, by, { text: preview.text, requestId: "meeting:" + input.request_id, place: { board, object: portal, label: "Join meeting" } });
    return { sent: true };
  });
}
