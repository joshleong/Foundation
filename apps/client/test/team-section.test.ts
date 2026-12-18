import { test } from "node:test";
import assert from "node:assert/strict";
import { localTeamWindow, sectionPath, sectionRequest, teamPicture, teamStatus, type SectionSnapshot } from "../src/panels/teamSection.ts";

test("the team frame has only its room and one-use signaling tickets", () => {
  for (const path of ["/api/me", "/auth/app", "../", "/presence/../notes", "/notes?token=x", "/profiles", "https://example.net", "/send"]) {
    assert.equal(sectionRequest({id:1,path,data:{}}),null);
  }
  assert.equal(sectionRequest({id:"1", path:""}),null);
  assert.equal(sectionRequest({id:3,path:"/presence"}),null);
  assert.deepEqual(sectionRequest({id:3,path:"/ticket",data:{path:"/other"}}),{id:3,path:"/api/ws-ticket",json:{path:"/chat"}});
  assert.deepEqual(sectionRequest({id:4,path:"/notes",data:{text:"OK"}}),{id:4,path:sectionPath+"/notes",json:{text:"OK"}});
  assert.equal(sectionRequest({id:5,path:""})?.path,sectionPath);
  assert.equal(teamPicture("https://lh3.googleusercontent.com.other.invalid/x"),undefined);
  assert.equal(teamPicture("https://lh3.googleusercontent.com/a/x"),"https://lh3.googleusercontent.com/a/x");
});

test("a browser seat appears on the Grid without a second publish", () => {
  const me = {id:"1",name:"Ari"};
  const feed: SectionSnapshot = {me,peers:[],lines:[]};
  assert.equal(teamStatus(feed),"Room open");
  feed.peers.push({...me,clientId:"browser",mic:false,cam:true});
  assert.match(teamStatus(feed),/another window/);
  assert.match(teamStatus(feed,"browser"),/connected here/);
  assert.match(teamStatus(feed,"desktop"),/another window/);
  feed.me = {id:"2",name:"Chris"};
  assert.equal(teamStatus(feed),"Ari is here");
});

test("only the loopback origins accepted by the meeting embed open it in this window", () => {
  for (const origin of ["http://localhost:1430", "http://127.0.0.1:31440"]) assert.equal(localTeamWindow(origin), true);
  for (const origin of ["http://localhost", "https://localhost:1430", "http://localhost.example:1430", "http://example.com:1430", "http://[::1]:1430"]) {
    assert.equal(localTeamWindow(origin), false);
  }
});
