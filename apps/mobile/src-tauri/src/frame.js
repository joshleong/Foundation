/*
 * The phone's frame around a server's page. Tauri runs this at the start of every page in the app's webview;
 * it does nothing on the app's own page. On a server's page it:
 *  - lays the page out inside the phone's safe areas and above the keyboard, with no rubber-band scroll;
 *  - adds one small control on the left edge that goes back to the app's Connect screen.
 * Colours and type are the page's own tokens (packages/ui/src/tokens.css) where it has them.
 *
 * Tauri also puts `__TAURI_INTERNALS__` on a server's page, and it cannot be taken off (the property is not
 * configurable). The page can call nothing with it: no capability names a remote origin, so every command is
 * refused there.
 */
(function () {
  var host = location.hostname;
  // the app's own page: tauri://localhost on iOS, tauri.localhost elsewhere, localhost in development.
  // A server is never at a loopback name (address.rs refuses them), so localhost is always the app.
  if (location.protocol === "tauri:" || host === "tauri.localhost" || host === "localhost" || window.top !== window) return;

  var BACK = "http://connect.foundation-phone.invalid/";
  var CSS =
    "html{height:100%!important;overscroll-behavior:none;-webkit-text-size-adjust:100%;background:var(--color-void,Canvas)}" +
    "body{position:fixed!important;margin:0!important;width:auto!important;height:auto!important;overscroll-behavior:none;" +
    "top:env(safe-area-inset-top,0px);right:env(safe-area-inset-right,0px);left:env(safe-area-inset-left,0px);" +
    "bottom:max(env(safe-area-inset-bottom,0px),var(--phone-keyboard,0px))}";
  var HANDLE =
    ":host{position:fixed;z-index:2147483647;left:0;top:50%;transform:translateY(-50%);font:600 13px/1 var(--font-sans,system-ui,sans-serif);-webkit-tap-highlight-color:transparent}" +
    "button{all:unset;box-sizing:border-box;display:flex;align-items:center;cursor:pointer;touch-action:manipulation}" +
    /* at rest: a 4 px bar in a 24 x 56 target, on the edge */
    ".grip{width:24px;height:56px;padding-left:env(safe-area-inset-left,0px)}" +
    ".grip::before{content:'';width:4px;height:40px;margin-left:4px;border-radius:2px;background:var(--color-dim,#6f6a5d);opacity:.55}" +
    ".back{height:44px;padding:0 16px;margin-left:calc(8px + env(safe-area-inset-left,0px));border-radius:8px;border:1px solid var(--color-line-strong,rgb(32 30 25 / .26));background:var(--color-raise,#fff);color:var(--color-frost,#201e19);box-shadow:var(--shadow-sheet,0 4px 12px -6px rgb(15 18 22 / .12))}" +
    "[hidden]{display:none!important}";

  function install() {
    var head = document.head || document.documentElement;
    var meta = document.querySelector('meta[name="viewport"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "viewport";
      head.appendChild(meta);
    }
    meta.content = "width=device-width, initial-scale=1, viewport-fit=cover";
    var style = document.createElement("style");
    style.textContent = CSS;
    head.appendChild(style);

    // iOS lays the page out under the keyboard and scrolls it; keep the page still and end it at the keyboard
    var view = window.visualViewport;
    function fit() {
      var keyboard = view ? Math.max(0, window.innerHeight - view.height - view.offsetTop) : 0;
      document.documentElement.style.setProperty("--phone-keyboard", Math.round(keyboard) + "px");
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    }
    if (view) {
      view.addEventListener("resize", fit);
      view.addEventListener("scroll", fit);
    }
    fit();

    var el = document.createElement("div");
    el.setAttribute("data-foundation-phone", "return");
    var root = el.attachShadow({ mode: "open" });
    var sheet = document.createElement("style");
    sheet.textContent = HANDLE;
    var grip = document.createElement("button");
    grip.className = "grip";
    grip.setAttribute("aria-label", "Show the way back to Connect");
    var back = document.createElement("button");
    back.className = "back";
    back.textContent = "Back to Connect";
    back.hidden = true;
    var timer = 0;
    // two presses, so a stray touch on the edge never leaves the page
    grip.addEventListener("click", function () {
      grip.hidden = true;
      back.hidden = false;
      clearTimeout(timer);
      timer = setTimeout(function () {
        back.hidden = true;
        grip.hidden = false;
      }, 4000);
    });
    back.addEventListener("click", function () {
      location.href = BACK;
    });
    root.appendChild(sheet);
    root.appendChild(grip);
    root.appendChild(back);
    document.documentElement.appendChild(el);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
})();
