// node --test scripts/review-host.test.mjs
// Real loopback sockets. The Grid, HTTP responses and model are synthetic. No external
// traffic, real manifests, actual account, model process, or production ports.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocketServer } from "ws";
import { receipt } from "./review-recovery.mjs";

const seat = { name:"Rae", role:"builder", seatId:"seat", place:"section" };
const room = { board:"sample", portal:"panel", channel:"lab", agents:[seat] };
const ask = "Rae, write a test checklist.";
const prompt = { speaker:"Review prompt", source:"typed", peerId:"host", id:"hl_q", text:ask };
const answer = { speaker:seat.name, source:"agent", id:"hl_a", text:"Inspect fixture.", cardId:"tbl_sheet" };

test("a partial or ambiguous receipt cannot authorize a second Grid write", async () => {
  const dir = await mkdtemp(join(tmpdir(),"review-receipt-"));
  const journal = receipt(join(dir,"fixture"),"local",room,0);
  assert.equal(await journal.prior(ask,seat,[],[]),undefined);
  await assert.rejects(journal.prior(ask,seat,[{lines:[prompt]}],[]),/ambiguous/);
  await journal.claim(prompt.id);
  await assert.rejects(journal.claim(prompt.id),{code:"EEXIST"});
  await assert.rejects(journal.prior(ask,seat,[],[prompt]),/No verified/);
  const line = { ...answer, replyTo:prompt.id };
  assert.deepEqual(await journal.prior(ask,seat,[],[prompt,line]),{line,saved:false});
  await journal.answered(line.id);
  await assert.rejects(journal.prior("Different prompt",seat,[{lines:[prompt,answer]}],[]));
  assert.equal(await readFile(join(dir,(await readdir(dir))[0]),"utf8"),"hl_q\nhl_a");
});

test("rotation, interruption, lost echoes and restart keep one card and one ChatForm post", async t => {
  const server = new WebSocketServer({host:"127.0.0.1",port:0});
  await once(server,"listening");
  const base = "http://127.0.0.1:"+server.address().port;
  const file = join(await mkdtemp(join(tmpdir(),"review-host-")),"sample.json");
  const email = "sample@example.test";
  await writeFile(file,JSON.stringify({base,email,until:new Date(Date.now()+45_000),reviews:[{
    id:room.board,name:"Sample",brief:"Check fixture.",rows:[["Check"]],agents:[seat],files:[],
    rounds:[{ask:ask+" ",afterMinutes:0}],
  }]}));
  const original = process.argv;
  process.argv = [original[0],original[1],file,"--run"];
  const hooks = registerHooks({
    load(url,context,next) {
      if (url===new URL("./review-grid.mjs",import.meta.url).href) return {
        format:"module",shortCircuit:true,source:"export const prepareReviewGrid=async()=>("+JSON.stringify(room)+")",
      };
      return next(url,context);
    },
  });
  t.after(()=>{
    process.argv=original;
    hooks.deregister();
    for (const client of server.clients) client.terminate();
    server.close();
  });

  // Drive the 45s silence timer and shorten regular rotation. Keep real sockets.
  const leases = new Map();
  const schedule = globalThis.setTimeout, cancel = globalThis.clearTimeout;
  t.mock.method(globalThis,"setTimeout",(fn,delay,...args)=>{
    const timer = schedule(fn,delay===10000 ? 300 : delay,...args);
    if (delay===45000) leases.set(timer,fn);
    return timer;
  });
  t.mock.method(globalThis,"clearTimeout",timer=>{
    leases.delete(timer);
    cancel(timer);
  });
  const transcript=[], archive=[], chat=[], sends=[], history=[], chatIds=[];
  let identity;
  let connections=0, member, activeSocket, inferences=0, prompts=0, invitations=0;
  server.on("connection",(ws,req)=>{
    assert.ok(req.url.includes("review=1&instance="));
    const instance=new URL(req.url,base).searchParams.get("instance");
    if (member) assert.equal(instance,identity,"renewals must request the existing seat");
    else identity=instance;
    activeSocket=ws;
    const send = msg=>ws.send(JSON.stringify(msg));
    connections++;
    send({t:"welcome",you:"host",rotateAfterMs:connections===2 ? 10000 : -1, // Malformed intervals must not cause a loop.
      ...(connections===1 ? { leaseAfterMs:45000 } : {})});
    if (member) send({t:"agents",agents:[member]});
    ws.on("message",raw=>{
      const msg=JSON.parse(raw);
      if (msg.t==="invite-council") {
        invitations++;
        if (invitations===2) return; // Restart overlaps an expiring seat lease.
        member = {invitation:msg.request_id,council:msg.council,hostPeer:"host"};
        if (connections===1) {
          assert.equal(leases.size,1,"renewable seat watches for a silent socket");
          const initial = [...leases.keys()][0];
          send({t:"lease"});
          ws.once("message",()=>{
            assert.ok(!leases.has(initial),"confirmed seat renews the watchdog");
            assert.equal(leases.size,1);
            const [[timer,expire]] = leases;
            clearTimeout(timer);
            expire(); // No further leases, no close frame. The first socket still looks live.
          });
        }
        send({t:"agents",agents:[member]});
      } else if (msg.t==="line") {
        prompts++;
        assert.equal(msg.text,ask);
        transcript.push(prompt); // Drop the prompt echo during handoff.
      } else if (msg.t==="council-answer") {
        assert.equal(msg.invitation,member.invitation);
        sends.push(msg.request_id);
        if (sends.length===2) transcript.push({...answer,replyTo:msg.request_id}); // No echo.
      }
    });
  });

  const response = (data,status=200)=>Response.json(data,{status});
  t.mock.method(globalThis,"fetch",async (url,opts)=>{
    const body = opts.body && JSON.parse(opts.body);
    if (url==="http://127.0.0.1:31442/turn") {
      if (body.probe) return response({model:"fixture"});
      if (++inferences===1) {
        activeSocket.terminate(); // Network outage during inference.
        return response({},429);
      }
      return response({text:answer.text});
    }
    assert.ok(url.startsWith(base+"/"));
    switch (url.slice(base.length)) {
      case "/api/capabilities": return response({gridHuddleCouncil:true,gridHuddleHistory:true});
      case "/auth/dev": return response({session:"synthetic"});
      case "/api/me": return response({user:{email}});
      case "/auth/logout": return response({});
      case "/api/huddles/panel?board=sample": return response({sessions:[{lines:transcript}]});
      case "/api/grids/sample/huddle-history":
        if (!body) return response({sessions:archive});
        history.push(body.request_id);
        if (history.length===1) return response({},503);
        archive.push({huddle_id:"panel",lines:[prompt,answer]});
        return response({id:"kept"});
      case "/api/chat/channels/lab": return response({channel:{kind:"private",memberCount:1,me:{}}});
      case "/api/chat/channels/lab/messages?limit=200": return response({messages:chat});
      case "/api/chat/channels/lab/messages":
        if (body.request_id.endsWith("-brief")) {
          chat.push({id:"brief",text:body.text,channel:"lab"});
          return response({message:chat[0]});
        }
        chatIds.push(body.request_id);
        if (chatIds.length===1) {
          await writeFile(file+".stop","");
          return response({},403); // Stop after save but before ChatForm receipt.
        }
        if (chatIds.length===2) return response({},503);
        chat.push({id:"result",text:body.text,channel:"lab"});
        await writeFile(file+".stop","");
        return response({message:chat[1]});
      default: throw Error("Unexpected request");
    }
  });
  await import("./review-host.mjs?first");
  assert.deepEqual(sends,["hl_q","hl_q"]);
  assert.deepEqual(history,["hl_a","hl_a"]);
  assert.equal(connections,4,"silent replacement, regular rotation and interrupted inference");
  assert.equal(leases.size,0);
  assert.equal(invitations,1);
  assert.equal(chatIds.length,1);
  member=undefined;
  transcript.length=0;
  await unlink(file+".stop");
  await import("./review-host.mjs?restart");
  assert.equal(invitations,3);
  assert.equal(prompts,1);
  assert.equal(inferences,2);
  assert.equal(sends.length,2);
  assert.equal(archive.length,1);
  assert.deepEqual(chatIds,Array(3).fill("sample-review-0"));
  assert.equal(chat.length,2);
  assert.match(chat[1].text,/Grid table · tbl_sheet/);
});
