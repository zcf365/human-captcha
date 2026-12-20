import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLAY_DIR = path.resolve(__dirname, '..', '..', 'public', 'play');

const PLAY_FILES = ['index.html', 'styles.css', 'logic.js', 'app.js'];

function readPlayFile(name) {
  return fs.readFileSync(path.join(PLAY_DIR, name), 'utf8');
}

test('Static audit: all required public/play files exist and contain zero external CDN or remote assets', () => {
  for (const name of PLAY_FILES) {
    const full = path.join(PLAY_DIR, name);
    assert.ok(fs.existsSync(full), `Missing file: public/play/${name}`);
    const content = readPlayFile(name);

    // Allow only standard XML namespace for inline createElementNS SVG icons
    const stripped = content.replaceAll('http://www.w3.org/2000/svg', '');
    assert.equal(
      /https?:\/\//i.test(stripped),
      false,
      `External URL found in public/play/${name}`
    );
    assert.equal(
      /@import\s+url\s*\(/i.test(content),
      false,
      `CSS @import url() found in public/play/${name}`
    );
    assert.equal(
      /(?:src|href)\s*=\s*["']\/\//i.test(content),
      false,
      `Protocol-relative CDN link found in public/play/${name}`
    );
  }
});

test('Static audit (T03): zero innerHTML or dangerous HTML injection sinks across public/play', () => {
  const forbiddenPatterns = [
    /\binnerHTML\b/,
    /\bouterHTML\b/,
    /\binsertAdjacentHTML\b/,
    /\bdocument\.write\b/,
    /\beval\s*\(/,
    /\bnew\s+Function\b/,
  ];

  for (const name of PLAY_FILES) {
    const content = readPlayFile(name);
    for (const re of forbiddenPatterns) {
      assert.equal(
        re.test(content),
        false,
        `Forbidden pattern ${re} found in public/play/${name}`
      );
    }
  }

  // Confirm app.js renders text via textContent / createTextNode
  const appJs = readPlayFile('app.js');
  assert.ok(appJs.includes('.textContent ='), 'app.js must assign textContent');
});

test('Static audit (T02): zero token leaks to URL, console logs, or DOM attributes', () => {
  for (const name of ['logic.js', 'app.js']) {
    const content = readPlayFile(name);
    assert.equal(/console\.(log|info|debug|warn|error)\s*\([^)]*token/i.test(content), false);
    assert.equal(/searchParams\.set\s*\(\s*['"]token['"]/i.test(content), false);
    assert.equal(/data-token/i.test(content), false);
  }
});

test('Static audit: HTML routing, shared design tokens, mobile overflow safety & IME rules', () => {
  const html = readPlayFile('index.html');
  assert.ok(html.includes('href="/shared/tokens.css"'), 'Must include /shared/tokens.css');
  assert.ok(html.includes('href="/play/styles.css"'), 'Must use absolute /play/styles.css for /play?code= routes');
  assert.ok(html.includes('src="/play/app.js"'), 'Must use absolute /play/app.js for /play?code= routes');
  assert.ok(html.includes('viewport-fit=cover'), 'Must support mobile safe area viewport');

  const css = readPlayFile('styles.css');
  assert.ok(css.includes('overflow-x: hidden') || css.includes('overflow-x: clip'), 'Must prevent horizontal overflow on narrow phones');
  assert.ok(css.includes('overflow-wrap: anywhere'), 'Must wrap long strings safely without horizontal scroll');
  assert.ok(css.includes('env(safe-area-inset-bottom'), 'Bottom thumb dock must respect safe-area-inset-bottom');
  assert.ok(css.includes('prefers-reduced-motion: reduce'), 'Must respect reduced-motion preference');

  const appJs = readPlayFile('app.js');
  assert.ok(appJs.includes("from '../shared/api.js'"), 'app.js must import shared api.js');
  assert.ok(appJs.includes("from './logic.js'"), 'app.js must import pure logic.js');
  assert.ok(appJs.includes('compositionstart') && appJs.includes('compositionend'), 'Must handle Chinese IME composition events');
  assert.ok(appJs.includes("inputmode: 'numeric'"), 'Room code input must use inputmode=numeric');
});
