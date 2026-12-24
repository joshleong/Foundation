import assert from "node:assert/strict";
import { ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { HttpError } from "../src/http.ts";
import { windowTypes } from "../src/voiceWindowBridge.ts";

process.env.FOUNDATION_ROOT = mkdtempSync(join(tmpdir(), "foundation-window-"));
const { childOptions, execFileText, setChildDeps } = await import("../src/child.ts");
const { voiceWindows } = await import("../src/voiceWindows.ts");

test("a window step reaches one fixed helper through stdin, without inheriting secrets or exposing failed output", async (t) => {
  const native = voiceWindows.available;
  const commands: unknown[] = [];
  const calls: (readonly string[])[] = [];
  const target = { id: "42-123", title: "Editor" };
  const frame = { title: target.title, image: "data:image/jpeg;base64,/9j/AAAA", stamp: "F".repeat(64), width: 640, height: 480 };
  const step = { kind: "type", text: "O'Neil $(a name) – 東京" } as const;
  const unexpected = "private diagnostic";
  let output = JSON.stringify([target]);
  const restore = setChildDeps({
    spawn(file, args, options) {
      assert.match(file, /powershell\.exe$/i);
      assert.equal(options.env?.WINDOW_TEST_TOKEN, undefined);
      assert.equal(options.windowsHide, true);
      assert.deepEqual(options.stdio, ["pipe", "pipe", "ignore"]);
      assert.ok(!options.shell);
      calls.push(args);
      const stdin = new PassThrough();
      const stdout = new PassThrough();
      stdin.on("data", data => {
        commands.push(JSON.parse(data.toString()));
        const reply = output;
        setImmediate(() => {
          stdout.write(reply.slice(0, 4));
          stdout.write(reply.slice(4) + "\r\n");
        });
      });
      return Object.assign(new ChildProcess(), { stdin, stdout, kill: () => true });
    },
  });
  t.after(() => {
    restore();
    voiceWindows.available = native;
    delete process.env.WINDOW_TEST_TOKEN;
  });
  process.env.WINDOW_TEST_TOKEN = "fixture";
  voiceWindows.available = false;
  await assert.rejects(voiceWindows.list(), { status: 503 });
  assert.equal(commands.length, 0);
  voiceWindows.available = true;
  const listing = voiceWindows.list();
  await assert.rejects(voiceWindows.list(), { status: 409 });
  assert.deepEqual(await listing, [target]);
  output = JSON.stringify(frame);
  assert.deepEqual(await voiceWindows.capture(target.id), frame);
  output = '"ok"';
  await voiceWindows.act(target.id, frame.stamp, step);
  assert.deepEqual(commands, [{ op: "list" }, { op: "capture", id: target.id }, { op: "act", id: target.id, stamp: frame.stamp, step }]);
  const bounds = { x: 22, y: 28, width: 640, height: 480 };
  const identity = "A".repeat(64);
  output = JSON.stringify(identity);
  assert.equal(await voiceWindows.act(target.id, frame.stamp, step, bounds), identity);
  assert.equal(commands.length, 4);
  const fresh = { ...frame, stamp: "B".repeat(64) };
  output = JSON.stringify(fresh);
  assert.deepEqual(await voiceWindows.refresh(target.id, identity, bounds), fresh);
  assert.deepEqual(commands.slice(3), [
    { op: "act", id: target.id, stamp: frame.stamp, step, bounds },
    { op: "refresh", id: target.id, stamp: identity, bounds },
  ]);
  output = '"changed"';
  await assert.rejects(voiceWindows.refresh(target.id, identity, bounds), { status: 409 });
  assert.equal(calls.length, 1, "a single helper handles successive commands");
  assert.ok(!calls[0].join("").includes(step.text));


  for (const code of ["changed", "blocked", "field"]) {
    output = JSON.stringify(code);
    await assert.rejects(voiceWindows.act(target.id, frame.stamp, step), { status: 409 });
  }
  for (const bad of [unexpected, JSON.stringify({ ...frame, image: unexpected }), "null"]) {
    output = bad;
    await assert.rejects(voiceWindows.capture(target.id), e => e instanceof HttpError && e.status === 503 && !e.message.includes(unexpected));
  }
  assert.equal(calls.length, 3, "invalid responses retire the helper");
  for (const args of calls) assert.deepEqual(args, calls[0]);
});

test("Windows compiles the helper and checks synthetic pixels, field text and coordinates without opening any windows", {
  skip: !voiceWindows.available,
}, async () => {
  const script = windowTypes + `
$bitmap = [Drawing.Bitmap]::new(1536, 768, [Drawing.Imaging.PixelFormat]::Format24bppRgb)
if ([VoiceWindow]::Stamp($bitmap, 'blank')) { throw 'empty capture' }
$bitmap.SetPixel(0, 0, [Drawing.Color]::Red)
$stamp = [VoiceWindow]::Stamp($bitmap, '42-123:0:Editor')
$view = [VoiceWindow]::Preview($bitmap, 'Editor', $stamp)
$point = [VoiceWindow]::Pixel($bitmap.Size, 0.75, 0.5)
if ($stamp -ne [VoiceWindow]::Stamp($bitmap, '42-123:0:Editor')) { throw 'unstable' }
if ($stamp -eq [VoiceWindow]::Stamp($bitmap, '42-123:1:Editor')) { throw 'focus' }
$bitmap.SetPixel(0, 0, [Drawing.Color]::Blue)
if ($stamp -eq [VoiceWindow]::Stamp($bitmap, '42-123:0:Editor')) { throw 'pixel' }
$child = 0x40000000
if ([VoiceWindow]::CanType('Edit', $child, 'X' * 257) -or [VoiceWindow]::CanType('Edit', $child, 'one' + [char]13 + 'two')) { throw 'unsafe text' }
if ([VoiceWindow]::CanType('Edit', $child + 32, 'text')) { throw 'password' }
if ([VoiceWindow]::CanType('Edit', $child + 2048, 'text')) { throw 'read only' }
if ([VoiceWindow]::CanType('Other', $child, 'text')) { throw 'wrong control' }
if (-not [VoiceWindow]::CanType('Edit', $child, 'two words')) { throw 'literal' }
$refused = $false
try { [void][VoiceWindow]::Pixel($bitmap.Size, -0.1, 0.5) } catch { $refused = $true }
if (-not $refused) { throw 'outside' }
$crop = [VoiceWindow]::Crop([Drawing.Size]::new(1921,1081), [Drawing.Size]::new(1280,720), [Drawing.Rectangle]::new(100,90,800,300))
if ($crop.Left -ne 151 -or $crop.Top -ne 136 -or $crop.Right -ne 1350 -or $crop.Bottom -ne 585) { throw 'region rounded outwards' }
$outside = [VoiceWindow]::Crop($bitmap.Size, [Drawing.Size]::new(1280,640), [Drawing.Rectangle]::new(1220,60,61,108))
if (-not $outside.IsEmpty) { throw 'region extends beyond the captured window' }
$box = [Drawing.Rectangle]::new(10,20,64,48)
$name = 'Editor' + ('a' * 320)
$identity = [VoiceWindow]::AreaIdentity('42-123', $name, $bitmap.Size, $box)
if ($identity -eq [VoiceWindow]::AreaIdentity('42-124', $name, $bitmap.Size, $box)) { throw 'handle changed' }
if ($identity -eq [VoiceWindow]::AreaIdentity('43-123', $name, $bitmap.Size, $box)) { throw 'process changed' }
if ($identity -eq [VoiceWindow]::AreaIdentity('42-123', $name+'b', $bitmap.Size, $box)) { throw 'title changed beyond display limit' }
if ($identity -eq [VoiceWindow]::AreaIdentity('42-123', $name, [Drawing.Size]::new(1536,769), $box)) { throw 'resized' }
if ($identity -eq [VoiceWindow]::AreaIdentity('42-123', $name, $bitmap.Size, [Drawing.Rectangle]::new(11,20,64,48))) { throw 'shifted' }
$before = [VoiceWindow]::AreaPreview($bitmap, $box, $name, $stamp)
if ($before.width -ne 64 -or $before.height -ne 48) { throw 'outside area' }
$bitmap.SetPixel(9,20,[Drawing.Color]::White)
if ($before.image -ne [VoiceWindow]::AreaPreview($bitmap, $box, $name, $stamp).image) { throw 'outside pixel' }
$bitmap.SetPixel(10,20,[Drawing.Color]::White)
if ($before.image -eq [VoiceWindow]::AreaPreview($bitmap, $box, $name, $stamp).image) { throw 'missing new pixel' }
if ($identity -ne [VoiceWindow]::AreaIdentity('42-123', $name, $bitmap.Size, $box)) { throw 'pixels changed area identity' }
@($view.width, $view.height, $view.image.Substring(0, 27), $point.X, $point.Y) | ConvertTo-Json -Compress
`;
  const file = join(process.env.SystemRoot!, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const { stdout } = await execFileText(file, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
    childOptions({ extras: [] }, { windowsHide: true, timeout: 30_000 }));
  assert.deepEqual(JSON.parse(stdout), [1280, 640, "data:image/jpeg;base64,/9j/", 1152, 384]);
});
