// Property test for pasting into the body editor: whatever HTML arrives, every
// visible word and every number or label must still be there, in order, with
// each label directly in front of its item, after the paste is stored and read
// back. Runs the app's own modules in the page (dev server), with a fixed seed.
// A Word list whose numbering can't all be list numbering reads as text throughout.
// Widen with `pasteSeed` / `pasteRuns` on the env. Creates no data.
async page => {
  const env = page.cmsAuditEnv ?? globalThis.CMS_AUDIT_ENV;
  const ctx = await page.context().browser().newContext();
  page = await ctx.newPage();
  try {
    await page.goto(env.cms);
    const outcome = await page.evaluate(async ({ seed, runs }) => {
      const load = (name) => import(`/src/components/rich-text/${name}.ts`);
      const [{ normalizePastedHtml }, { bodyExtensions }, { docToBody, bodyToDoc }] = await Promise.all(['paste', 'extensions', 'convert'].map(load));
      // The editor library, from wherever the dev server serves it to the app.
      const source = await (await fetch('/src/components/rich-text/extensions.ts')).text();
      const { Editor } = await import(/from "([^"]*@tiptap_core[^"]*)"/.exec(source)[1]);
      const editor = new Editor({ element: document.createElement('div'), extensions: bodyExtensions(), editorProps: { transformPastedHTML: (html) => normalizePastedHtml(html) } });

      let state = seed;
      const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
      const chance = (p) => random() < p;
      const pick = (list) => list[Math.floor(random() * list.length)];
      const upTo = (n) => 1 + Math.floor(random() * n);

      /** One random clipboard: its HTML and what a reader sees in it, as [label, word] pairs. */
      function sample() {
        const seen = [];
        let count = 0;
        const words = (label) => {
          const made = Array.from({ length: upTo(3) }, () => `w${++count}x`);
          made.forEach((word, index) => seen.push([index ? null : label, word]));
          if (made.length > 1 && chance(0.2)) made[0] = `<strong>${made[0]}</strong>`;
          return made.join(' ');
        };
        const paragraph = (label) => `<p>${words(label)}</p>`;
        const list = (depth) => {
          const ordered = chance(0.6);
          let number = ordered && chance(0.4) ? (chance(0.2) ? 0 : upTo(8) + 1) : 1;
          let html = `<${ordered ? 'ol' : 'ul'}${number !== 1 ? ` start="${number}"` : ''}>`;
          for (let item = upTo(3); item > 0; item--) {
            const value = ordered && chance(0.05) ? ` value="${(number += 2)}"` : '';
            const label = ordered ? `${number++}.` : null;
            // Now and then an item holds only a table, whose rows each become a paragraph.
            let body = chance(0.08) ? `<table><tbody><tr><td>${words(label)}</td></tr><tr><td>${words(null)}</td></tr></tbody></table>`
              : chance(0.4) ? paragraph(label) : words(label);
            while (chance(0.15)) body += paragraph(null);
            if (chance(0.05)) body += `<pre>${words(null)}</pre>`;
            let sibling = '';
            if (depth < 2 && chance(0.25)) {
              if (chance(0.4)) sibling = list(depth + 1);
              else {
                body += chance(0.2) ? `<div>${list(depth + 1)}</div>` : list(depth + 1);
                if (chance(0.2) && !body.endsWith('</pre>')) body += words(null);
              }
            }
            html += `\n  <li${value}>${body}</li>${sibling}`;
            // Loose text after a code block runs into it in the editor itself, list or no list.
            if (chance(0.05)) html += chance(0.5) || body.includes('<pre>') ? paragraph(null) : words(null);
          }
          return `${html}\n</${ordered ? 'ol' : 'ul'}>`;
        };
        const table = () => {
          const columns = upTo(3);
          let html = '<table><tbody>';
          for (let row = upTo(3); row > 0; row--) {
            html += '<tr>';
            for (let cell = 0; cell < columns; cell++) html += `<td>${chance(0.1) ? list(2) : chance(0.3) ? paragraph(null) : words(null)}</td>`;
            html += '</tr>';
          }
          return `${html}</tbody></table>`;
        };
        const word = () => {
          const series = {
            bullet: () => pick(['·', 'o', '§', '•']), number: (n) => `${n}.`, paren: (n) => `${n})`, letter: (n) => `${'abcdefgh'[n % 8]})`,
            upper: (n) => `${'CDEFGHIJ'[n % 8]}.`, roman: (n) => `${['i', 'ii', 'iii', 'iv', 'v', 'vi'][n % 6]}.`,
            nested: (n) => `1.${n}.`, article: (n) => `Article ${n}.`, question: (n) => `Q${n}:`
          };
          let html = '';
          let kind = pick(Object.keys(series));
          let number = chance(0.7) ? 1 : upTo(5) + 1;
          for (let item = upTo(5); item > 0; item--) {
            if (chance(0.3)) kind = pick(Object.keys(series));
            if (chance(0.1)) number = 1;
            const level = chance(0.3) ? 2 : 1;
            const marker = series[kind](number++);
            const bullet = kind === 'bullet';
            const before = seen.length;
            const text = words(null);
            if (!bullet) seen.splice(before, 0, ...marker.split(' ').map((part) => [null, part]));
            html += `<p class=MsoListParagraph style='mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='mso-list:Ignore'>${marker}<span>&nbsp;&nbsp; </span></span><![endif]>${text}</p>\n`;
          }
          return html;
        };
        let html = '';
        for (let block = upTo(4); block > 0; block--) html += pick([() => paragraph(null), () => list(0), () => list(0), () => list(0), table, word])();
        return { html, seen };
      }

      /** What the stored body shows a reader: words, plus the number each ordered item gets. */
      const read = (node, out) => {
        if (node.type === 'text') out.text += node.text;
        else if (node.type === 'hardBreak') out.text += ' ';
        else (node.content ?? []).forEach((child, index) => {
          if (node.type === 'orderedList') out.text += ` ${index + 1}. `;
          read(child, out);
          if (child.type !== 'text' && child.type !== 'hardBreak') out.text += ' ';
        });
        return out;
      };
      const problemWith = (seen, tokens) => {
        let at = -1;
        for (const [label, word] of seen) {
          const next = tokens.indexOf(word, at + 1);
          if (next < 0) return `lost or moved ${word}`;
          if (label && tokens[next - 1] !== label) return `${word} lost its label ${label}`;
          at = next;
        }
        const extra = tokens.filter((token) => /^w\d+x$/.test(token)).length - seen.filter(([, word]) => /^w\d+x$/.test(word)).length;
        return extra ? `${extra} words repeated` : null;
      };
      const failures = [];
      for (let run = 0; run < runs; run++) {
        state = (seed + run * 7919) >>> 0;
        const { html, seen } = sample();
        editor.commands.setContent('<p></p>');
        editor.view.pasteHTML(html);
        const body = docToBody(editor.getJSON());
        const tokens = read(bodyToDoc(body), { text: '' }).text.split(/\s+/).filter(Boolean);
        const problem = problemWith(seen, tokens);
        if (problem) failures.push({ run, problem, html, body });
      }
      const paste = (html) => {
        editor.commands.setContent('<p></p>');
        editor.view.pasteHTML(html);
        return bodyToDoc(docToBody(editor.getJSON()));
      };
      const item = (marker, text, level = 1) => `<p class=MsoListParagraph style='mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='mso-list:Ignore'>${marker}<span>&nbsp;&nbsp; </span></span><![endif]>${text}</p>\n`;
      const textOf = (node) => node.text ?? (node.content ?? []).map(textOf).join('');
      const shape = (doc) => (doc.content ?? []).map((node) => `${node.type}: ${node.type === 'orderedList' ? node.content.map(textOf).join(' / ') : textOf(node)}`).filter((line) => line !== 'paragraph: ').join('; ');

      // Outlines: numbered lines with other lines between or under them.
      for (let run = 0; run < runs; run++) {
        state = (seed + run * 104729) >>> 0;
        const seen = [];
        let html = '';
        let number = 1;
        for (let line = 0, lines = 1 + upTo(5); line < lines; line++) {
          const under = line && chance(0.5);
          const marker = under ? pick(['a.', 'b)', `1.${line}.`, 'ii.', '·', '1.']) : `${number++}.`;
          const word = `w${line}x`;
          if (marker !== '·') seen.push([null, marker]);
          seen.push([null, word]);
          html += item(marker, word, under ? 2 : 1);
        }
        const doc = paste(html);
        const spelled = doc.content.some((node) => node.type === 'paragraph' && /^(?!w\d+x)\S+ w\d+x$/.test(textOf(node)));
        const listed = doc.content.some((node) => node.type === 'orderedList');
        const tokens = read(doc, { text: '' }).text.split(/\s+/).filter(Boolean);
        const problem = problemWith(seen, tokens) ?? (spelled && listed ? 'numbers partly a list, partly text' : null);
        if (problem) failures.push({ run, problem, html, body: shape(doc) });
      }

      const expect = (name, html, wanted) => {
        const got = shape(paste(html));
        if (got !== wanted) failures.push({ run: name, problem: `expected ${wanted}`, html, body: got });
      };
      expect('outline', item('1.', 'Buy') + item('a.', 'Red', 2) + item('b.', 'Blue', 2) + item('2.', 'Mix') + item('3.', 'Apply'),
        'paragraph: 1. Buy; paragraph: a. Red; paragraph: b. Blue; paragraph: 2. Mix; paragraph: 3. Apply');
      expect('steps with a paragraph between', item('1.', 'Open') + '<p class=MsoNormal>Detail</p>' + item('2.', 'Close'),
        'orderedList: Open; paragraph: Detail; paragraph: 2. Close');
      expect('a list from 0', '<ol start="0"><li>a</li><li>b</li></ol>', 'paragraph: 0. a; paragraph: 1. b');
      expect('an item holding only a table', '<ol><li>one</li><li><table><tbody><tr><td>two</td></tr><tr><td>more</td></tr></tbody></table></li><li>three</li></ol>',
        'paragraph: 1. one; paragraph: 2. two; paragraph: more; paragraph: 3. three');
      expect('plain list', item('1.', 'one') + item('2.', 'two'), 'orderedList: one / two');

      editor.destroy();
      failures.sort((a, b) => a.html.length - b.html.length);
      return { failed: failures.length, smallest: failures.slice(0, 3) };
    }, { seed: env.pasteSeed ?? 20261223, runs: env.pasteRuns ?? 400 });
    const line = `${outcome.failed ? 'FAIL' : 'PASS'} random pastes keep every word and label in order${outcome.failed ? `: ${outcome.failed} failed, ${JSON.stringify(outcome.smallest)}` : ''}`;
    return { results: [line], failed: outcome.failed };
  } finally {
    await ctx.close();
  }
}
