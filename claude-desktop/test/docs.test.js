// SEC-Auflage L4, AUTH-IN (c) und Root-Invarianten: Was die Doku zusagt, steht
// an allen Stellen gleich da. Der Wortlaut der Sicht-Grenze ist verbindlich.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..');
// Markdown bricht Zeilen um; der Satz zählt über Zeilenumbrüche hinweg.
const read = (...parts) => readFileSync(join(repo, ...parts), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ');

const viewSentence = 'Die Sicht filtert nur, was der Client sieht, sie ist keine Rechtegrenze';
const smallestToken = /kleinsten Token, der reicht/;

const docs = [
  { name: 'README des Bundles', text: () => read('claude-desktop', 'README.md') },
  { name: 'Manifest', text: () => read('claude-desktop', 'manifest.json') },
  { name: 'claude-code-desktop/README.md', text: () => read('claude-code-desktop', 'README.md') },
];

for (const d of docs) {
  test(`L4: ${d.name} nennt die Sicht-Grenze im Wortlaut`, () => {
    assert.ok(flat(d.text()).includes(viewSentence), `Satz fehlt in ${d.name}`);
  });
}

for (const d of docs.filter((x) => x.name !== 'Manifest')) {
  test(`L4: ${d.name} empfiehlt den kleinsten Token`, () => {
    assert.match(flat(d.text()), smallestToken);
  });
}

test('L4: Manifest nennt dieselbe Grenze auf Englisch und empfiehlt den kleinsten Token', () => {
  const m = JSON.parse(read('claude-desktop', 'manifest.json'));
  const text = `${m.long_description} ${m.user_config.view.description}`;
  assert.match(text, /only filters what the client sees.*not a permission boundary/is);
  assert.match(text, /smallest token that is enough/i);
});

test('Invariante: Token nie auf stdout oder stderr, in der README des Bundles benannt', () => {
  assert.match(read('claude-desktop', 'README.md'), /nie mit dem\s+Token/);
});

test('Invariante: kein OAuth, ein 401 bleibt ein 401, in README und Manifest', () => {
  assert.match(read('claude-desktop', 'README.md'), /Kein OAuth/);
  assert.match(read('claude-desktop', 'manifest.json'), /No OAuth flow: a 401 remains a 401/);
});

test('Invariante: http nur für Loopback steht beim Werkzeug-Bundle, das Admin-Bundle bleibt nur https', () => {
  assert.match(read('claude-desktop', 'README.md'), /localhost.*127\.0\.0\.1.*\[::1\]/s);
  const adminReadme = read('claude-desktop-admin', 'README.md');
  assert.match(adminReadme, /nur `https:\/\/`|nur https/i);
  assert.doesNotMatch(adminReadme, /127\.0\.0\.1/);
});

test('Tag-Schema: README des Bundles nennt claude-desktop/vX.Y.Z, die des Admin-Bundles claude-desktop-admin/vX.Y.Z', () => {
  assert.match(read('claude-desktop', 'README.md'), /claude-desktop\/vX\.Y\.Z/);
  assert.match(read('claude-desktop-admin', 'README.md'), /claude-desktop-admin\/vX\.Y\.Z/);
});

test('AUTH-IN (c): mcp-remote bleibt „nicht empfohlen“, das Bundle steht als eigener Punkt „gebaut, nicht belegt“', () => {
  const text = read('claude-code-desktop', 'README.md');
  assert.match(text, /mcp-remote[\s\S]*nicht empfohlen/);
  assert.match(text, /\| Claude Desktop, MCP-Bundle „JanuaPort“ \| gebaut, nicht belegt/);
  assert.match(text, /\[`claude-desktop\/`\]\(\.\.\/claude-desktop\/\)/);
});

test('Das Admin-Bundle verweist unter „Grenzen“ auf das Werkzeug-Bundle', () => {
  const text = read('claude-desktop-admin', 'README.md');
  const limits = text.slice(text.indexOf('## Grenzen'), text.indexOf('## Status'));
  assert.match(limits, /\.\.\/claude-desktop\//);
});

test('Beide Root-READMEs führen das Bundle in der Inhaltstabelle', () => {
  for (const file of ['README.md', 'README.de.md']) {
    const text = read(file);
    assert.match(text, /\[`claude-desktop\/`\]\(claude-desktop\/\)/, file);
    assert.match(text, /\[`claude-desktop-admin\/`\]\(claude-desktop-admin\/\)/, file);
  }
});
