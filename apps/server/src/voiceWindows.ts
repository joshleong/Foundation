import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { DesktopStep } from "@foundation/protocol";
import { childOptions, spawnChild } from "./child.ts";
import { HttpError } from "./http.ts";
import { windowBridge } from "./voiceWindowBridge.ts";

const powershell = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
export const voiceWindowId = z.string().regex(/^[1-9]\d{0,9}-[1-9]\d{0,9}$/);
const target = z.object({ id: voiceWindowId, title: z.string().min(1).max(320) });
const side = z.number().int().min(1).max(1280);
const frame = z.object({
  title: target.shape.title,
  stamp: z.string().regex(/^[0-9A-F]{64}$/),
  image: z.string().startsWith("data:image/jpeg;base64,/9j/"),
  width: side,
  height: side,
});

type Command = { op: "list" } | { op: "capture"; id: string } | { op: "act"; id: string; stamp: string; step: DesktopStep };

export const voiceWindows = {
  available: process.platform === "win32" && existsSync(powershell),
  list: () => run({ op: "list" }, target.array()),
  capture: (id: string) => run({ op: "capture", id }, frame),
  async act(id: string, stamp: string, step: DesktopStep): Promise<void> {
    await run({ op: "act", id, stamp, step }, z.literal("ok"));
  },
};

// Compile once on the first window request. Keep the helper only between nearby
// presses. It blocks on stdin and never polls the desktop or repeats an input.
let warm: ReturnType<typeof startBridge> | undefined;

function startBridge() {
  const child = spawnChild(
    powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", windowBridge],
    childOptions({ extras: [] }, { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] }),
  );
  let pending: { resolve(value: unknown): void; reject(reason: Error): void } | undefined;
  let timer: NodeJS.Timeout;
  let output = "";
  function stop() {
    if (warm?.stop !== stop) return;
    warm = undefined;
    clearTimeout(timer);
    child.kill();
    pending?.reject(failed());
    pending = undefined;
    output = "";
  }
  child.once("error", stop);
  child.once("exit", stop);
  child.stdin!.on("error", stop);
  child.stdout!.on("error", stop);
  child.stdout!.setEncoding("utf8").on("data", (chunk: string) => {
    if (!pending || output.length + chunk.length > 4 * 1024 * 1024) return stop();
    output += chunk;
    if (!output.endsWith("\n")) return;
    try {
      pending.resolve(JSON.parse(output));
    } catch {
      return stop();
    }
    output = "";
    pending = undefined;
    clearTimeout(timer);
    timer = setTimeout(stop, 45_000).unref();
  });
  function send(command: Command) {
    if (pending) throw new HttpError(409, "Wait for the current window step to finish.");
    clearTimeout(timer);
    timer = setTimeout(stop, 8000).unref();
    return new Promise<unknown>((resolve, reject) => {
      pending = { resolve, reject };
      child.stdin!.write(JSON.stringify(command) + "\n");
    });
  }
  return { send, stop };
}

const failed = () => new HttpError(503, "The window did not respond. Check the app before trying again.");

async function run<T>(command: Command, schema: z.ZodType<T>): Promise<T> {
  if (!voiceWindows.available) throw new HttpError(503, "Choose a window on a Windows server with Windows PowerShell.");
  const bridge = warm ??= startBridge();
  const value = await bridge.send(command);
  if (value === "changed") throw new HttpError(409, "The window changed. Preview it again before acting.");
  if (value === "blocked") throw new HttpError(409, "Choose another visible window. This app cannot share its contents.");
  if (value === "field") throw new HttpError(409, "Click a writable Windows text field and preview again. Password fields are excluded.");
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    bridge.stop();
    throw failed();
  }
  return parsed.data;
}
