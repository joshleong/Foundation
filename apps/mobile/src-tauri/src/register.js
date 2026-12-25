// Run by the native side in the server's own page, once Foundation has loaded there signed in (lib.rs): put
// this phone on the team's list of devices for Send (apps/server/src/devices.ts), same-origin, with the
// person's own session. It carries only what Send needs to find the phone; nothing comes back.
(function (device) {
  fetch("/api/devices", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(device),
  }).catch(function () {});
})
