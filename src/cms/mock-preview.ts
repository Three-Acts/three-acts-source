/**
 * The mock backend has no built site to frame, so its preview is a wireframe
 * of a home page with the site's name: the same placeholder blocks the design
 * uses for the preview canvas. It's only loaded with the mock backend.
 */
export function mockPreviewDocument(siteName: string): string {
  const name = escapeHtml(siteName);
  const image = `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 16 16" fill="none"><path d="M13.5 2.5h-11a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1Zm0 1v6.42l-1.63-1.63a1 1 0 0 0-1.41 0l-1.25 1.25-2.75-2.75a1 1 0 0 0-1.42 0L2.5 9.34V3.5h11Zm-11 7.25L5.75 7.5l5 5H2.5v-1.75Zm11 1.75h-1.34l-2.25-2.25L11.16 9l2.34 2.34v1.16ZM9 6.25a.75.75 0 1 1 1.5 0 .75.75 0 0 1-1.5 0Z" fill="currentColor"/></svg>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #232323; color: #efefee; font: 13px/1.55 Inter, "Avenir Next", system-ui, sans-serif; }
  header { display: flex; align-items: center; justify-content: space-between; height: 60px; padding: 0 80px; border-bottom: 1px solid #373736; }
  header strong { font-weight: 600; }
  nav { display: flex; align-items: center; gap: 24px; color: #a8a8a7; }
  .menu { display: none; color: #a8a8a7; }
  main { padding: 72px 80px; }
  .eyebrow { margin: 0 0 12px; font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: #a8a8a7; }
  h1 { margin: 0 0 16px; max-width: 640px; font: 600 28px/1.2 Fraunces, Georgia, serif; }
  p.lead { margin: 0 0 20px; max-width: 620px; color: #a8a8a7; }
  .actions { display: flex; gap: 8px; margin-bottom: 40px; }
  .button { padding: 8px 10px; border-radius: 4px; background: #2e2e2d; }
  .button.primary { background: #2064ec; color: #fff; }
  .block { display: grid; place-items: center; border-radius: 8px; background: #2e2e2d; color: #9a9a98; }
  .hero { height: 360px; margin-bottom: 40px; }
  .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
  .cards .block { height: 200px; }
  @media (max-width: 720px) {
    header { padding: 0 20px; }
    nav { display: none; }
    .menu { display: block; }
    main { padding: 40px 20px; }
    h1 { font: 600 16px/1.4 Inter, system-ui, sans-serif; }
    .actions { flex-direction: column; }
    .button { text-align: center; }
    .hero { height: 200px; margin-bottom: 24px; }
    .cards { grid-template-columns: 1fr; }
    .cards .block { height: 180px; }
  }
</style>
</head>
<body>
  <header><strong>${name}</strong><nav><span>Work</span><span>Shop</span><span>Journal</span><span>Contact</span><span class="button primary">Get in touch</span></nav><span class="menu">☰</span></header>
  <main>
    <p class="eyebrow">Home</p>
    <h1>${name}</h1>
    <p class="lead">Placeholder copy where the page’s introduction sits.</p>
    <div class="actions"><span class="button primary">Primary action</span><span class="button">Secondary action</span></div>
    <div class="block hero">${image}</div>
    <div class="cards"><div class="block">${image}</div><div class="block">${image}</div><div class="block">${image}</div></div>
  </main>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}
