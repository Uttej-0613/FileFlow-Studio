import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('v2 homepage is generated from the build source', async () => {
  const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.match(html, /Every file task\./);
  assert.match(html, /One focused workspace\./);
  assert.match(html, /trust-strip/);
  assert.match(html, /Start in three steps/);
  assert.match(html, /tokens\.css/);
});

test('v2 design tokens are available to generated pages', async () => {
  const css = await readFile(new URL('../site/tokens.css', import.meta.url), 'utf8');
  assert.match(css, /--ff-accent/);
  assert.match(css, /data-theme="dark"/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /max-width:720px/);
});

test('service worker precaches the v2 design tokens', async () => {
  const sw = await readFile(new URL('../site/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /tokens\.css/);
});
