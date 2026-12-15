// Keep the scroll line visible for the same 700 ms as Foundation's lib/scrollbars.ts.
{
  const lines = document.getElementById("lines");
  let timer;
  lines.addEventListener("scroll", () => {
    lines.classList.add("is-scrolling");
    clearTimeout(timer);
    timer = setTimeout(() => lines.classList.remove("is-scrolling"), 700);
  }, { passive: true });
}
