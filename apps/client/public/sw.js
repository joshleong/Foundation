/**
 * What tells this device while Foundation is closed (docs/reach.md), and nothing else: it keeps no pages and
 * answers no requests, so it can never serve an old Foundation.
 *
 * A push carries no words. Woken, this asks its own server, as the person signed in here, what is waiting; signed
 * out, or with the server out of reach, it says only that something is. A browser takes the permission away from a
 * page that is woken and shows nothing, so something is always shown.
 */
const ASK = "/api/chat/reach/waiting";
const show = (title, o) => self.registration.showNotification(title, { icon: "/icons/foundation-192.png", badge: "/icons/mark-96.png", ...o });

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function told() {
  let notes = null, trying = false;
  try {
    const res = await fetch(ASK, { credentials: "include", cache: "no-store" });
    if (res.ok) ({ notes, trying } = await res.json());
  } catch {
    /* out of reach: said below */
  }
  if (!Array.isArray(notes)) return show("ChatForm", { body: "Someone is trying to reach you. Open Foundation to see.", tag: "chatform", data: { url: "/#/chat" } });
  // read somewhere else in the moment between
  if (!notes.length && !trying) return show("ChatForm", { body: "You've seen everything.", tag: "chatform", silent: true, data: { url: "/#/chat" } });
  if (!notes.length) return show("Foundation can reach you here", { body: "Mentions, direct messages and huddles show like this.", tag: "chatform-try", data: { url: "/#/chat" } });
  const up = new Set((await self.registration.getNotifications()).map((n) => n.tag));
  // oldest first, so the newest ends on top; one already on the screen is left as it is
  const fresh = notes.filter((n) => !up.has(`chatform:${n.id}`)).reverse();
  for (const n of fresh.length ? fresh : notes.slice(0, 1)) {
    const call = n.why === "huddle";
    await show(n.title, { body: n.body, tag: `chatform:${n.id}`, timestamp: n.at, data: { url: n.url }, requireInteraction: call, ...(call ? { vibrate: [200, 100, 200], actions: [{ action: "open", title: "Join" }] } : {}) });
  }
}
self.addEventListener("push", (e) => e.waitUntil(told()));

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url ?? "/#/chat", self.location.origin);
  e.waitUntil(
    (async () => {
      if (url.origin !== self.location.origin) return;
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const chat = url.hash.startsWith("#/chat") && windows.find((c) => new URL(c.url).pathname === "/chatform/index.html");
      const open = windows.filter((c) => new URL(c.url).pathname === "/");
      const c = chat || open.find((x) => x.focused) || open[0];
      if (!c) return self.clients.openWindow(url.href);
      c.postMessage({ t: "foundation:open", url: url.href });
      return c.focus();
    })(),
  );
});
