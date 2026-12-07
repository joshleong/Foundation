// Put the Short in General Engineering's Section 2 in the installed app (over WebView2's debug port): a press on
// the section's empty paper focuses it, then the link is pasted as a person would.
import { chromium } from "@playwright/test";
const browser = await chromium.connectOverCDP("http://127.0.0.1:19333");
try {
  const page = browser.contexts().flatMap((c) => c.pages()).find((p) => p.url().startsWith("http://localhost:31440"));
  const sec = page.locator('[data-section-id="sec_2_53mx4"]').first();
  const box = await sec.boundingBox();
  console.log("section box", box);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.8);
  await page.waitForTimeout(800);
  const made = await page.evaluate(async () => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "https://www.youtube.com/shorts/ftJtAOO8d1E");
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 3000));
    const card = document.querySelector(".yt-card");
    return card ? { title: card.querySelector("img")?.getAttribute("alt"), section: card.closest("[data-section-id]")?.getAttribute("data-section-id") } : null;
  });
  console.log(JSON.stringify(made));
} finally {
  await browser.close().catch(() => {});
}
