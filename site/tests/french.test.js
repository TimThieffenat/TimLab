// French texts follow French typography, and each one translates something.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import french from '../src/french.js';

test('French texts use French punctuation', () => {
  for (const [english, text] of Object.entries(french)) {
    assert.ok(text.trim(), `no translation for "${english}"`);
    assert.doesNotMatch(text, /[^\u00a0][:;!?%»](\s|$)|«[^\u00a0]|'/, `needs \\u00a0 before : ; ! ? %, or a curly apostrophe: ${text}`);
  }
});

// The drawings of a game go with its titles in order, so the French text needs as many titles.
test('French project texts have the same parts as the English ones', () => {
  const titles = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').match(/^## /gm)?.length ?? 0;
  for (const file of readdirSync(new URL('../src/content/french/projects/', import.meta.url))) {
    assert.equal(titles(`../src/content/french/projects/${file}`), titles(`../src/content/projects/${file}`), file);
  }
});
