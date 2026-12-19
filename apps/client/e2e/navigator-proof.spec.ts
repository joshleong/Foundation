import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { CLIENT, person, waitLive, settle } from "./helpers";

let existing: { id: string; note: string } | undefined;
test.describe.configure({ mode: "serial" });
for (const scheme of ["light", "dark"] as const) test("Navigator proof " + scheme, async ({browser}) => {
  const {context,page} = await person(browser, "Ada Test", "ada-proof-" + scheme + "@normal.dev", "company",
    {colorScheme: scheme, deviceScaleFactor: 1, extraHTTPHeaders:{origin:CLIENT}});
  try {
    const api = context.request;
    const board = async (name:string, kind="grid") => {
      const r = await api.post(CLIENT+"/api/boards", { data: {name,kind}});
      expect(r.ok(), await r.text()).toBeTruthy();
      return (await r.json()).id as string;
    };
    if (!existing) {
    const id = await board("Material library");
    const child = await board("Colour studies");
    await api.post(CLIENT+"/api/boards/"+child, {data:{parent:id}});
    await board("Assembly");
    await board("Studio");
    await board("Winter collection","deck");
    const tool = async (name:string, data:object) => {
      const r = await api.post(CLIENT+"/api/boards/"+id+"/tools/"+name,{data:{...data,request_id:randomUUID()}});
      expect(r.ok(),await r.text()).toBeTruthy();
      return (await r.json()).result.id;
    };
    const section = await tool("add_section",{name:"Workshop"});
    const note = await tool("add_note",{title:"Finish samples",section,markdown:"## Birch and ash\n\nCompare both samples in daylight. Check the end grain against the original panel.\n\n- Sand one offcut from each board\n- Photograph both finishes side by side\n- Mark the preferred finish on the back"});
    await tool("add_table",{section,name:"Sample register",columns:["Finish","Wood","Coats"],rows:[["Natural","Ash",2],["Clear","Birch",1]]});
    existing = {id, note};
    }
    const { id, note } = existing;
    await page.goto("/?board="+id+"&rafshim");
    await waitLive(page);
    const find = page.getByRole("combobox",{name:"Find in grids"});
    if (!await find.isVisible()) await page.getByRole("button",{name:"Open side menu"}).click();
    const reveal = page.locator('[data-grid-reveal="'+id+'"]');
    await expect(reveal).toHaveText("2",{timeout:15000});
    await reveal.click();
    await page.evaluate(id => (window as any).__foundation.setState({snapRequest:{kind:"object",id,nonce:Math.random()}}),note);
    await settle(page,1800);
    await page.locator('[data-rich-note="'+note+'"]').first().click();
    await page.mouse.move(500,40);
    await settle(page,500);
    const pane = page.locator(".side-pane").first();
    const face = page.locator('[data-obj-id="'+note+'"] .note-card').first();
    await expect(face.locator(".card-pill")).toBeVisible();
    const box=(await face.boundingBox())!;
    const x=Math.max(0,box.x-48), y=Math.max(0,box.y-48);
    const record = (name:string, image:Buffer) => {
      const encoded = image.toString("base64");
      for(let i=0;i<encoded.length;i+=6000) console.log("UI_PROOF_"+scheme+"_"+name+" "+encoded.slice(i,i+6000));
    };
    record("tools",await page.screenshot({clip:{x,y,width:Math.min(box.width+96,1440-x),height:Math.min(box.height+130,900-y)}}));
    record("tree",await pane.screenshot());
    await find.fill("workshop");
    await expect(page.getByRole("option")).toHaveCount(2);
    await find.press("ArrowDown");
    record("find",await pane.screenshot());
  } finally {await context.close()}
});
