import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMeetingBrief } from "../src/shell/meetingBrief.ts";

test("an existing Calendar event previews the guest list without sharing arbitrary fields", () => {
  const event = {
    title:"Design review", start:"2026-12-14T16:45:00-10:00", end:"2026-12-14T17:00:00-10:00",
    location:"https://foundation-chatserver.vercel.app/grid/company/meetings",
    url:"https://www.google.com/calendar/event?eid=YXNkZmdoaWo", organizer:"a@example.test", notified:true,
    guests:[{email:"B@example.test",response:"needsAction"}],
  };
  const parse = (patch: object) => parseMeetingBrief(JSON.stringify({ event: {...event, ...patch}, title:"Ignore this", extra:"ignore" }));
  const linked = parse({description:"unrelated"});
  assert.equal(linked.title, event.title);
  assert.deepEqual(linked.event?.guests, [{ email:"b@example.test", response:"needsAction" }]);
  assert.doesNotMatch(JSON.stringify(linked), /unrelated|ignore/i);
  for (const patch of [{url:event.url+"&next=bad"}, {location:event.location+"/other"}, {end:event.start},
    {organizer:"b@example.test"}, {guests:[...event.guests,...event.guests]}, {notified:"yes"}]) assert.throws(()=>parse(patch));
});
test("selected work keeps source, section and the exact checks, without changing the source project", () => {
  const brief = {title:"Review", section:"Design", agenda:"Which samples?", source:"Test board", checks:["Ask for samples."]};
  assert.deepEqual(parseMeetingBrief(JSON.stringify(brief)), brief);
  assert.throws(()=>parseMeetingBrief(JSON.stringify({...brief, source:""})));
  assert.throws(()=>parseMeetingBrief(JSON.stringify({...brief, checks:["broken\nline"]})));
});
