// Run against the real API with PRIVATE_MEDIA_LOCAL=1 and disposable CMS_DATA_DIR.
async page => {
  const env = page.cmsAuditEnv;
  const context = await page.context().browser().newContext({ viewport: { width: 1100, height: 820 }, acceptDownloads: true });
  const editor = await context.newPage();
  const sample = { name: "Private résumé.txt", mimeType: "text/plain", buffer: Buffer.from("An editor-only media fixture.\n") };
  const nav = editor.getByRole("navigation", { name: "Assets", exact: true });
  const privateFiles = nav.getByRole("button", { name: "Private files", exact: true });
  const section = editor.getByRole("region", { name: "Private files", exact: true });
  const results = [];
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
    results.push(`PASS ${message}`);
  };
  try {
    await env.signIn(editor);
    await env.openSection(editor, "Assets");
    await privateFiles.waitFor();
    await privateFiles.focus();
    await editor.keyboard.press("Enter");
    await section.getByText("No private files yet.", { exact: true }).waitFor();
    check(await section.isVisible(), "private files open from the existing Assets panel with the keyboard");

    await section.locator('input[type="file"]').setInputFiles(sample);
    const downloadButton = section.getByRole("button", { name: `Download ${sample.name}`, exact: true });
    await downloadButton.waitFor();
    const downloadPromise = editor.waitForEvent("download");
    await downloadButton.click();
    const download = await downloadPromise;
    check(download.suggestedFilename() === sample.name, "private attachment keeps its UTF-8 filename");
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    check(Buffer.concat(chunks).equals(sample.buffer), "private attachment downloads the original bytes");
    await editor.screenshot({ path: `${env.out}/${env.tag}-private-media-files.png` });

    const assetRequest = "**/api/cms/media/private/*";
    let requestStarted;
    let allowRequest;
    const held = new Promise((resolve) => { requestStarted = resolve; });
    const release = new Promise((resolve) => { allowRequest = resolve; });
    let lateDownload = false;
    editor.once("download", () => { lateDownload = true; });
    await editor.route(assetRequest, async (route) => {
      requestStarted();
      await release;
      await route.continue().catch(() => {});
    });
    try {
      await downloadButton.click();
      await held;
      await nav.getByRole("button", { name: /^All assets(?:\s+\d+)?$/ }).click();
      await section.waitFor({ state: "hidden" });
    } finally {
      allowRequest();
      await editor.unrouteAll({ behavior: "wait" });
    }
    check(!lateDownload, "leaving private files cancels an in-flight download");
    check(await editor.getByText(sample.name, { exact: true }).count() === 0, "uploaded private file is absent from the public library");

    await privateFiles.click();
    await section.getByRole("button", { name: `Delete ${sample.name}`, exact: true }).click();
    const confirm = editor.getByRole("alertdialog", { name: "Delete private file?", exact: true });
    await confirm.waitFor();
    await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
    check(await downloadButton.isVisible(), "cancel leaves the private file available");
    await section.getByRole("button", { name: `Delete ${sample.name}`, exact: true }).click();
    await confirm.getByRole("button", { name: "Delete", exact: true }).click();
    await section.getByText("No private files yet.", { exact: true }).waitFor();
    check(await downloadButton.count() === 0, "confirmed deletion removes the file from the private list");
  } finally {
    await context.close();
  }
  return { results };
}
