#!/usr/bin/env node
// controld binds 127.0.0.1 only (crates/controld/src/lib.rs, `listen`), and a port the engine
// publishes reaches a container's own interface, not its loopback. This passes the published port
// (7717, inside the machine) to controld on 127.0.0.1:7716, byte for byte. Control still checks the
// Host (a loopback name: the host's 127.0.0.1 forward keeps one) and its token on every /api call.
//
//   node forward.mjs [LISTEN_PORT=7717] [CONTROL_PORT=7716]
import { connect, createServer } from "node:net";

const [listen = "7717", target = "7716"] = process.argv.slice(2);
createServer((client) => {
  const upstream = connect(Number(target), "127.0.0.1");
  client.pipe(upstream).pipe(client);
  const drop = () => { client.destroy(); upstream.destroy(); };
  client.on("error", drop);
  upstream.on("error", drop);
}).listen(Number(listen), "0.0.0.0", () => console.log(`forward 0.0.0.0:${listen} -> 127.0.0.1:${target}`));
