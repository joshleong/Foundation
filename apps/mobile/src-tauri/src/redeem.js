/*
 * Sign-in, run once inside the server's own page (lib.rs evaluates it there, after checking the page's origin).
 * The exchange is same-origin, so the server's HttpOnly cookie is set for the server's origin by the server
 * itself: the invitation is never in a URL, and the session never reaches the app's own page or its Rust side.
 * The body is exactly what POST /auth/invite takes (apps/server/src/network.ts redeemInvite), without `bearer`.
 * `page` is the window; the test passes a stand-in (test/invitation.test.ts).
 */
(async function (invitation, page) {
  var says = "";
  try {
    page.document.body.textContent = "Signing in to Foundation";
    page.document.body.style.cssText = "margin:0;padding:96px 16px;font:16px/1.5 system-ui,sans-serif;background:Canvas;color:CanvasText";
  } catch (e) {}
  try {
    var answer = await page.fetch("/auth/invite", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(invitation),
    });
    if (answer.ok) {
      page.location.replace("/");
      return;
    }
    try {
      says = String((await answer.json()).error || "");
    } catch (e) {}
    if (!says) says = "The server refused the invitation (" + answer.status + ").";
  } catch (e) {
    says = "The server did not answer the invitation.";
  }
  // back to the app's Sign in screen with the server's words; lib.rs stops this navigation and reads it
  page.location.replace("http://connect.foundation-phone.invalid/?says=" + encodeURIComponent(says.slice(0, 300)));
})
