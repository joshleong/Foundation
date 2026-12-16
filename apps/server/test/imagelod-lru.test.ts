import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeJpeg } from "./fixtures/noiseImage.ts";

// Uploads warm other image levels in the background. Give eviction its own cache and exactly two variants.
test("LRU disk cache pruning stays within FOUNDATION_IMAGE_CACHE_MB budget", async () => {
  const prevBudget = process.env.FOUNDATION_IMAGE_CACHE_MB;
  const tmp = mkdtempSync(join(tmpdir(), "foundation-imagelod-lru-"));
  process.env.FOUNDATION_DATA_DIR = join(tmp, "data");
  try {
    const { getImageVariant, imageCacheStats } = await import("../src/imagelod.ts");
    const img1 = makeJpeg(800, 600, 92);
    const sha1 = createHash("sha256").update(img1).digest("hex");
    const p1 = join(tmp, "lru1.jpg");
    writeFileSync(p1, img1);
    const v1 = await getImageVariant(sha1, p1, "image/jpeg", 256);
    assert.ok(v1);
    // Make v1 strictly older
    const oldTime = new Date(Date.now() - 60_000);
    utimesSync(v1.path, oldTime, oldTime);

    const img2 = makeJpeg(800, 600, 88);
    const sha2 = createHash("sha256").update(img2).digest("hex");
    const p2 = join(tmp, "lru2.jpg");
    writeFileSync(p2, img2);

    // Budget fits one 256px variant comfortably, but NOT two!
    process.env.FOUNDATION_IMAGE_CACHE_MB = String((v1.size + 4096) / (1024 * 1024));
    const v2 = await getImageVariant(sha2, p2, "image/jpeg", 256);
    assert.ok(v2);

    const stats = imageCacheStats();
    assert.ok(stats.bytes <= stats.budgetBytes, `cache bytes (${stats.bytes}) exceeded budget (${stats.budgetBytes})`);
    assert.equal(existsSync(v1.path), false, "oldest variant was evicted by LRU");
    assert.equal(existsSync(v2.path), true, "newest variant remains in cache");
  } finally {
    if (prevBudget === undefined) delete process.env.FOUNDATION_IMAGE_CACHE_MB;
    else process.env.FOUNDATION_IMAGE_CACHE_MB = prevBudget;
    rmSync(tmp, { recursive: true, force: true });
  }
});
