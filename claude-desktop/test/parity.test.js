// Plan §3 T12 und SEC-Auflage L3: Der Kern dieses Bundles ist byte-gleich zum
// Admin-Bundle, damit eine Härtung dort nicht in diesem Bundle fehlt (und
// umgekehrt). Zeilenenden zählen nicht: Git legt sie je nach Einstellung
// verschieden ab. Nur server/profile.js und die Tests der Bundle-Daten
// unterscheiden sich.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const admin = join(here, '..', 'claude-desktop-admin');

export const sharedFiles = [
  'server/bridge.js',
  'server/index.js',
  'test/support/pki.js',
  'test/support/run-bridge.js',
  'test/guard.test.js',
  'test/profile-guard.test.js',
];

function digest(file) {
  return createHash('sha256').update(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex');
}

function differing(left, right, files = sharedFiles) {
  return files.filter((f) => !existsSync(join(left, f)) || !existsSync(join(right, f)) ||
    digest(join(left, f)) !== digest(join(right, f)));
}

test('Kern und Wächter sind byte-gleich zum Admin-Bundle', () => {
  assert.deepEqual(differing(here, admin), []);
});

test('Die Profile unterscheiden sich (sonst wäre das Bundle ein Klon)', () => {
  assert.notEqual(digest(join(here, 'server', 'profile.js')), digest(join(admin, 'server', 'profile.js')));
});

function twoTrees(change) {
  const dir = mkdtempSync(join(tmpdir(), 'jnpt-parity-'));
  const trees = ['a', 'b'].map((name) => join(dir, name));
  for (const tree of trees) {
    for (const f of sharedFiles) {
      mkdirSync(dirname(join(tree, f)), { recursive: true });
      writeFileSync(join(tree, f), `// ${f}\nconst x = 1;\n`);
    }
  }
  change?.(trees[1]);
  return { dir, left: trees[0], right: trees[1] };
}

const counterSamples = [
  { name: 'ein Zeichen in bridge.js', change: (t) => writeFileSync(join(t, 'server/bridge.js'), '// server/bridge.js\nconst x = 2;\n'), want: ['server/bridge.js'] },
  { name: 'ein Zeichen im Wächter', change: (t) => writeFileSync(join(t, 'test/guard.test.js'), '// test/guard.test.js\nconst x = 1; \n'), want: ['test/guard.test.js'] },
  { name: 'fehlende Datei', change: (t) => rmSync(join(t, 'server/index.js')), want: ['server/index.js'] },
];

for (const c of counterSamples) {
  test(`Gegenprobe: Paritätsprüfung schlägt an bei ${c.name}`, () => {
    const { dir, left, right } = twoTrees(c.change);
    try {
      assert.deepEqual(differing(left, right), c.want);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test('Gegenprobe: gleiche Dateien, nur andere Zeilenenden, sind gleich', () => {
  const { dir, left, right } = twoTrees((t) => writeFileSync(join(t, 'server/bridge.js'), '// server/bridge.js\r\nconst x = 1;\r\n'));
  try {
    assert.deepEqual(differing(left, right), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
