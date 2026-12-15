// Disposable ChatForm on :26555 with CHATFORM_GOOGLE_STANDIN=http://127.0.0.1:26556.
import {createServer} from "node:http";
import {strict as assert} from "node:assert";
import {createHash,randomUUID} from "node:crypto";
import {once} from "node:events";
const chat="http://localhost:26555";
const address="ada@normal.dev";
const scope="https://www.googleapis.com/auth/calendar.events.owned";
let email=address, challenge="", inserted=[];
const server=createServer(async (req,res)=>{
  let body="";
  for await (const part of req) body+=part;
  const out=value=>{res.writeHead(200,{"content-type":"application/json"});res.end(JSON.stringify(value))};
  if(req.url==="/token"){
    const proof=new URLSearchParams(body).get("code_verifier");
    assert.equal(createHash("sha256").update(proof).digest("base64url"),challenge);
    return out({access_token:"stand-in",scope});
  }
  assert.equal(req.headers.authorization,"Bearer stand-in");
  if(req.url==="/userinfo") return out({email,email_verified:true});
  assert.equal(req.url,"/events?sendUpdates=all");
  inserted.push(JSON.parse(body));
  out({ok:true});
});
server.listen(26556,"127.0.0.1");
await once(server,"listening");
try {
  let bearer="";
  async function post(path,data){
    return fetch(chat+path,{method:"POST",headers:{"Content-Type":"application/json",...(bearer?{authorization:"Bearer "+bearer}:{})},body:JSON.stringify(data)});
  }
  const me=await (await post("/auth/dev",{email:address,name:"Ada Test",bearer:true})).json();
  bearer=me.session;
  const path="/api/meet/calendar";
  const proposed={request_id:randomUUID(),link:chat+"/meet/"+me.user.id+"/"+randomUUID(),revision:randomUUID(),name:"Design review",
    agenda:"Review <blue> & choose a finish",startsAt:Date.parse("2090-03-25T18:30:00Z"),durationMinutes:30,attendees:["kai@normal.dev"],confirm:true};
  assert.equal((await post(path,{...proposed,agenda:"a".repeat(501)})).status,403);
  assert.equal((await post(path,{...proposed,confirm:false})).status,403);
  assert.equal((await post(path,{...proposed,link:"https://example.test/"})).status,403);
  for(const who of ["other@normal.dev",address]){
    email=who;
    const event={...proposed,request_id:randomUUID()};
    const start=await post(path,event);
    assert.equal(start.status,200);
    const u=new URL((await start.json()).url);
    assert.equal(u.origin,"http://127.0.0.1:26556");
    assert.ok(u.searchParams.get("scope").includes(scope));
    challenge=u.searchParams.get("code_challenge");
    const callback=chat+"/auth/google/callback?code=fixture&state="+encodeURIComponent(u.searchParams.get("state"));
    assert.equal((await post(path,event)).status,409);
    assert.equal((await fetch(callback)).status,200);
    assert.equal((await fetch(callback)).status,400);
    const result=await (await post(path+"/status",{request_id:event.request_id})).json();
    assert.equal(result.result,who===address?"sent":"wrong");
  }
  assert.equal(inserted.length,1);
  const e=inserted[0];
  assert.equal(e.location,proposed.link);
  assert.match(e.description,/^Review &lt;blue&gt; &amp; choose a finish/);
  assert.equal(e.start.dateTime,"2090-03-25T18:30:00Z");
  assert.equal(e.end.dateTime,"2090-03-25T19:00:00Z");
  assert.deepEqual(e.attendees,[{email:"kai@normal.dev"}]);
  console.log("Passed: one verified event, matching account, exact link, times and attendees, duplicate and replay refused.");
} finally { server.close(); }
