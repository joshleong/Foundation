/** An agent's reply is heard as it is written (lib/sharedCouncil.ts spokenTurn, lib/sharedVoice.ts openSharedVoice). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spokenTurn } from "../src/lib/sharedCouncil.ts";
import { openSharedVoice, sentences } from "../src/lib/sharedVoice.ts";

test("a reply is spoken a sentence at a time, and an abbreviation or a number ends none", () => {
  assert.deepEqual(sentences("Check the mounts, e.g. the left one. Then call Sam! Is it 2.5 mm?"), ["Check the mounts, e.g. the left one.", "Then call Sam!", "Is it 2.5 mm?"]);
  assert.deepEqual(sentences("No full stop"), ["No full stop"]);
  assert.deepEqual(sentences("  "), []);
});

test("each sentence is handed over as it arrives, however the network cuts the lines", async () => {
  const said: string[] = [];
  let wire!: ReadableStreamDefaultController<Uint8Array>;
  const send = (text: string) => wire.enqueue(new TextEncoder().encode(text));
  const settle = () => new Promise((r) => setTimeout(r, 5));
  const turn = spokenTurn(new Response(new ReadableStream({ start(c) { wire = c; } })), (s) => said.push(s));
  send('{"say":"Fir');
  await settle();
  assert.deepEqual(said, []);
  send('st."}\n{"say":"Sec');
  await settle();
  assert.deepEqual(said, ["First."], "said while the second is still being written");
  send('ond."}\n{"text":"First. Second."}\n');
  wire.close();
  assert.deepEqual(await turn, { text: "First. Second." });
  assert.deepEqual(said, ["First.", "Second."]);
});

test("the next sentence is made while this one is heard, and it ends once, after the last", async (t) => {
  const original = { location: globalThis.location, Audio: globalThis.Audio };
  t.after(() => { Object.assign(globalThis, original); });
  const playing: Array<{ onended?: (() => void) | null }> = [];
  Object.assign(globalThis, {
    location: { origin: "http://localhost:31440" },
    Audio: class { onended = null; async play() { playing.push(this); } pause() {} removeAttribute() {} },
  });
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.probe) return Response.json({ kokoro: true });
    asked.push(body.text);
    return new Response(new Uint8Array(8), { headers: { "Content-Type": "audio/wav" } });
  });
  const settle = () => new Promise((r) => setTimeout(r, 15));
  let ended = 0;
  const voice = openSharedVoice("Mira", () => ended++);
  voice.say("One.");
  await settle();
  assert.equal(playing.length, 1);
  voice.say("Two. Three.");
  await settle();
  assert.deepEqual(asked, ["One.", "Two."], "only the next one is made ahead");
  playing[0].onended?.();
  await settle();
  assert.deepEqual(asked, ["One.", "Two.", "Three."]);
  playing[1].onended?.();
  await settle();
  playing[2].onended?.();
  await settle();
  assert.equal(ended, 0, "more may still come");
  voice.finish();
  assert.equal(ended, 1);
  voice.say("Late.");
  await settle();
  assert.equal(playing.length, 3);
});
