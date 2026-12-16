import { expect, test } from "@playwright/test";
import { CLIENT, frame, person, waitLive } from "./helpers";

for (const colorScheme of ["light", "dark"] as const) {
  test("Card paper updates open notes and tables, leaves photos alone and resets to grey in " + colorScheme, async ({ browser }) => {
    const { context, page } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme });
    try {
      const made = await context.request.post(CLIENT + "/api/boards", { data: { name: "Paper " + Date.now() } });
      expect(made.ok()).toBe(true);
      const { id } = await made.json();
      const tool = async (name: string, data: object) => {
        const response = await context.request.post(CLIENT + "/api/boards/" + id + "/tools/" + name, { data });
        expect(response.ok()).toBe(true);
      };
      const section = "Assembly review";
      await tool("rename_section", { section: "Section 1", name: section });
      await tool("add_note", {
        section, title: "Fit check",
        markdown: "## Fit check\n\nCheck the spacing between the bracket and the outer panel before assembly.",
      });
      await page.goto("/?board=" + id + "&rafshim");
      await waitLive(page);
      if (colorScheme === "dark") await expect(page.locator("html")).toHaveClass(/is-night/);
      else await expect(page.locator("html")).not.toHaveClass(/is-night/);
      const area = page.locator(".section-card").filter({ has: page.locator(".note-card") });
      const note = area.locator(".frame-anchor:has(.note-card)");
      const table = area.locator(".table-anchor");
      const photo = area.locator(".frame-anchor:has(.media-card)");
      const drawing = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 320;
        c.height = 200;
        const g = c.getContext("2d")!;
        g.fillStyle = "teal";
        g.fillRect(0, 0, 320, 200);
        g.fillStyle = "ivory";
        g.fillRect(54, 40, 28, 120);
        g.fillRect(82, 132, 184, 28);
        return c.toDataURL().split(",")[1];
      });
      await area.locator('input[type="file"]').first().setInputFiles({
        name: "Profile.png", mimeType: "image/png", buffer: Buffer.from(drawing, "base64"),
      });
      await expect(photo).toBeVisible();
      await tool("add_table", { section, name: "Parts", columns: ["Part", "Count"], rows: [["Bracket", 2], ["Panel", 1]] });
      await expect(table).toBeVisible();

      // Leave this Grid open to exercise the preference across windows.
      const settings = await context.newPage();
      await settings.goto("/?board=" + id + "#/settings/general");
      const group = settings.getByRole("radiogroup", { name: "Card paper" });
      const radio = (name: string) => group.getByRole("radio", { name, exact: true });
      await expect(radio("Grey")).toBeChecked();
      await frame(page, "section", (await area.getAttribute("data-section-id"))!);
      const faces = [note.locator(".note-card"), table.locator(".table-card")];
      const grey = await Promise.all(faces.map(face => face.evaluate(el => getComputedStyle(el).backgroundColor)));
      await expect(area.locator("[data-card-paper]")).toHaveCount(0);
      for (const [name, dye] of [["Deep blue", "blue"], ["Yellow", "yellow"], ["Grey", "grey"]] as const) {
        await radio(name).check();
        await expect(radio(name)).toBeChecked();
        if (dye === "grey") {
          await expect(area.locator("[data-card-paper]")).toHaveCount(0);
          for (const [i, face] of faces.entries()) await expect(face).toHaveCSS("background-color", grey[i]);
        } else {
          await expect(note).toHaveAttribute("data-card-paper", dye);
          await expect(table).toHaveAttribute("data-card-paper", dye);
          if (dye === "blue") {
            await settings.reload();
            await expect(radio(name)).toBeChecked();
          }
          await expect(area.locator("[data-card-paper]")).toHaveCount(2);
          const colors = await page.evaluate(color => {
            const swatch = document.createElement("i");
            swatch.style.backgroundColor = "var(--cad-" + color + ")";
            swatch.style.color = "var(--card-on-" + color + ")";
            document.body.appendChild(swatch);
            const css = getComputedStyle(swatch);
            const result = { paper: css.backgroundColor, ink: css.color };
            swatch.remove();
            return result;
          }, dye);
          for (const face of faces) await expect(face).toHaveCSS("background-color", colors.paper);
          await expect(note.locator(".rich-text")).toHaveCSS("color", colors.ink);
          await expect(table.locator(".cell").filter({ hasText: "Bracket" })).toHaveCSS("color", colors.ink);
        }
        await expect(photo).toBeVisible();
        await expect(photo).not.toHaveAttribute("data-card-paper");
        if (process.env.PAPER_SHOTS) {
          const path = process.env.PAPER_SHOTS + "/" + colorScheme + "-" + dye;
          await page.screenshot({ path: path + ".jpg", quality: 90 });
          if (dye === "blue") await settings.screenshot({ path: path + "-settings.jpg", quality: 90 });
        }
      }
    } finally {
      await context.close();
    }
  });
}
