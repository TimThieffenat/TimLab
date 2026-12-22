// The style guide holds: colors and text sizes come from global.css, and every text stays readable.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const src = new URL('../src/', import.meta.url);
const read = (path) => readFileSync(new URL(path, src), 'utf8');
const guide = read('styles/global.css');

// The pieces of the Android apps keep the colors of the apps.
const files = readdirSync(src, { recursive: true })
  .map((path) => path.replaceAll('\\', '/'))
  .filter((path) => /\.(astro|css)$/.test(path) && path !== 'styles/global.css' && !path.startsWith('apps/'));

test('only the style guide sets colors and fluid text sizes', () => {
  for (const path of files) {
    const text = read(path);
    const styles = path.endsWith('.css') ? text : text.split('<style>')[1] ?? '';
    for (const line of styles.split('\n')) {
      const own = line.includes('--step-'); // the four greens of the training curves
      assert.ok(own || !/[:\s]#[0-9a-f]{3,8}\b/i.test(line), `${path}: use a color of global.css in "${line.trim()}"`);
      assert.ok(!/font(-size)?:[^;]*clamp/.test(line), `${path}: use a size of global.css in "${line.trim()}"`);
    }
  }
});

test('text stands out from its background', () => {
  const light = (name) => {
    const [r, g, b] = guide.match(new RegExp(`--${name}: #(\\w{6})`))[1].match(/../g)
      .map((pair) => parseInt(pair, 16) / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const [text, back] of [['ink', 'sky'], ['pine', 'sky'], ['ink', 'mist'], ['mist', 'ink'], ['mist', 'night'], ['sun', 'ink'], ['ink', 'sun']]) {
    const [dark, bright] = [light(text), light(back)].sort((a, b) => a - b);
    const contrast = (bright + 0.05) / (dark + 0.05);
    assert.ok(contrast >= 4.5, `${text} on ${back}: ${contrast.toFixed(2)}`);
  }
});
