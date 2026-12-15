import { expect, type Page } from "@playwright/test";

/** Exercise the same drag on the headless and GPU boards. */
export async function dragNote(page: Page, id: string, engine: "web" | "rune" = "web") {
  const anchor = page.locator(`[data-obj-id="${id}"] .frame-anchor`);
  const web = engine === "web";
  let box;
  if (web) {
    // Framing a note only moves the camera. Select it so the bar rises even
    // when the pointer was already over the centre of the note during zoom.
    await anchor.locator(".frame-card").click();
    const grip = anchor.locator(".frame-header .grip");
    await expect(grip, "selecting the note reveals its drag handle").toBeVisible();
    await grip.hover();
    box = (await grip.boundingBox())!;
  } else {
    // A Rune card starts a drag from its face. Use its actual centre after zoom.
    await expect(anchor, "Rune owns the measured note").toHaveCount(0);
    box = await page.evaluate((id) => {
      const rune = (window as unknown as { __foundationRune: {
        camera: { left: number; top: number; x: number; y: number; scale: number };
        scene(): import("../src/rune/scene").Scene;
      } }).__foundationRune;
      const card = rune.scene().cards.find((c) => c.id === id);
      if (!card) throw new Error(`Rune did not draw note ${id}`);
      const c = rune.camera;
      return { x: c.left + c.x + card.x * c.scale, y: c.top + c.y + card.y * c.scale, width: card.w * card.s * c.scale, height: card.h * card.s * c.scale };
    }, id);
  }
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const start = web ? await anchor.evaluate((el) => (el as HTMLElement).style.transform) : null;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    for (let i = 0; i < 120; i++) {
      await page.mouse.move(x + Math.sin(i / 12) * 220, y + Math.cos(i / 15) * 140);
      await page.waitForTimeout(16);
      if (web && i === 12) {
        const held = await anchor.evaluate((el) => ({
          dragging: el.classList.contains("dragging"),
          transform: (el as HTMLElement).style.transform,
        }));
        expect(held.dragging, "the bar captured the pointer").toBe(true);
        expect(held.transform, "the note followed the pointer").not.toBe(start);
      }
    }
  } finally {
    await page.mouse.up();
  }
  if (web) await expect(anchor).not.toHaveClass(/\bdragging\b/);
}
