/* global document, window, URL, Blob, atob */
// Vite imports this file as text. Only the sandboxed document runs it.
(() => {
  const script = document.currentScript;
  const { channel, editorOrigin, current, anchor, paths, runtime } = JSON.parse(script.dataset.preview);
  const nonce = script.nonce;
  script.remove();
  const page = new URL(current);

  function scroll(hash) {
    if (!hash) return window.scrollTo(0, 0);
    try {
      const id = decodeURIComponent(hash.slice(1));
      (document.getElementById(id) || document.getElementsByName(id)[0])?.scrollIntoView();
    } catch { /* Ignore a malformed fragment. */ }
  }

  function navigate(event) {
    const link = event.target.closest?.("a,area");
    if (!link) return;
    const href = link.getAttribute("href");
    event.preventDefault();
    if (!href || event.type !== "click") return;
    const value = href === "#" ? link.getAttribute("data-preview-link") : href;
    if (!value) return;
    let url;
    try {
      url = new URL(value, page);
    } catch { return; }
    if (url.origin !== page.origin || url.username || url.password) return;
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (!paths.includes(path)) return;
    if (path === page.pathname) return scroll(url.hash);
    window.parent.postMessage({ type: "three-acts:preview-link", channel, path, hash: url.hash }, editorOrigin);
  }

  document.addEventListener("click", navigate, true);
  document.addEventListener("auxclick", navigate, true);
  document.addEventListener("submit", event => event.preventDefault(), true);
  // Wait for styles, the first layout and the anchor position before showing
  // this document. A slow external font must not block navigation indefinitely.
  document.addEventListener("DOMContentLoaded", async () => {
    await new Promise(resolve => window.requestAnimationFrame(resolve));
    await Promise.race([document.fonts.ready, new Promise(resolve => window.setTimeout(resolve, 600))]);
    if (anchor) scroll(anchor);
    window.requestAnimationFrame(() => {
      window.parent.postMessage({ type: "three-acts:preview-ready", channel }, editorOrigin);
    });
  }, { once: true });
  if (!runtime) return;

  // Resolve imports inside this frame. No scripts or draft data need a public URL.
  const imports = {};
  for (const [path, encoded] of Object.entries(runtime.modules)) {
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    imports["acts-preview:" + path.slice("/_astro/".length)] =
      URL.createObjectURL(new Blob([bytes], { type: "text/javascript" }));
  }
  function install(type, code) {
    const element = document.createElement("script");
    element.type = type;
    element.nonce = nonce;
    element.textContent = code;
    document.head.append(element);
  }
  install("importmap", JSON.stringify({ imports }));
  for (const source of runtime.scripts) install("text/javascript", source);
})();
