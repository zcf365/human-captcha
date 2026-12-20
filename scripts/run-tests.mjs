import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from 'node:test';
import { spec } from 'node:test/reporters';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_TEST_ROOT = path.join(PROJECT_ROOT, 'tests');

function collectTestFiles(targetPath, out = []) {
  if (!fs.existsSync(targetPath)) return out;
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    if (targetPath.endsWith('.test.mjs')) out.push(targetPath);
    return out;
  }
  if (!stat.isDirectory()) return out;
  const entries = fs.readdirSync(targetPath, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(targetPath, entry.name);
    if (entry.isDirectory()) {
      collectTestFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.test.mjs')) {
      out.push(full);
    }
  }
  return out;
}

const rawArgs = process.argv.slice(2).filter((arg) => arg && !arg.startsWith('--'));
const targets = rawArgs.length > 0
  ? rawArgs.map((arg) => path.resolve(PROJECT_ROOT, arg))
  : [DEFAULT_TEST_ROOT];

const filesSet = new Set();
for (const target of targets) {
  for (const f of collectTestFiles(target)) {
    filesSet.add(f);
  }
}

const files = [...filesSet].sort();
if (files.length === 0) {
  console.error(`[test-runner] ERROR: 0 test files matched for targets: ${targets.join(', ')}`);
  process.exit(1);
}

console.log(`[test-runner] Discovered ${files.length} test file(s):`);
for (const f of files) {
  console.log(`  - ${path.relative(PROJECT_ROOT, f)}`);
}

let topLevelPassed = 0;
let topLevelFailed = 0;
let anyFailed = false;
let anyExecuted = false;

const stream = run({ files });
stream.on('test:pass', (evt) => {
  anyExecuted = true;
  if (evt.nesting === 0) topLevelPassed += 1;
});
stream.on('test:fail', (evt) => {
  anyExecuted = true;
  anyFailed = true;
  if (evt.nesting === 0) topLevelFailed += 1;
});

stream.compose(spec).pipe(process.stdout);

stream.on('end', () => {
  if (!anyExecuted || (topLevelPassed === 0 && topLevelFailed === 0)) {
    console.error('[test-runner] ERROR: 0 tests executed. Refusing silent green exit.');
    process.exit(1);
  }
  if (anyFailed || topLevelFailed > 0) {
    process.exit(1);
  }
  process.exit(0);
});
