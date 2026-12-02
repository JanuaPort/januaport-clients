// SEC-Auflage L3 (JanuaPort/januaport#1609): server/profile.js darf nur Daten
// enthalten. Brücke und Start sind in beiden Bundles byte-gleich; ein Profil mit
// Logik könnte jede Härtung dort umgehen, obwohl der Paritätstest grün bleibt.
// Diese Datei liegt byte-gleich in beiden Bundles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const profilePath = join(root, 'server', 'profile.js');

// Streng: Die Wörter zählen auch in Zeichenketten und Kommentaren.
const forbiddenWords = ['fetch', 'process', 'redirect', 'import', 'require'];
const allowedBare = new Set(['export', 'const', 'profile', 'true', 'false', 'null']);

// Kommentare und Zeichenketten in einem Durchlauf entfernen: eine Zeichenkette
// mit `//` darin ist kein Kommentar, ein Apostroph im Kommentar kein Anfang.
const commentsAndStrings = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g;

export function violations(text) {
  const hits = [];
  for (const word of forbiddenWords) {
    if (new RegExp(`\\b${word}\\b`).test(text)) hits.push(`Wort ${word}`);
  }
  const code = text.replace(commentsAndStrings, '').trim();
  const shape = code.match(/^export const profile = (\{[\s\S]*\});?$/);
  if (!shape) {
    hits.push('Form: nur „export const profile = { … };“ erlaubt');
    return hits;
  }
  const body = shape[1];
  if (!/^[\s\w{}[\],:]*$/.test(body)) hits.push('Zeichen außerhalb von Objekt-Literalen (Klammern, Pfeil, Backtick, Punkt, Zuweisung)');
  for (const m of body.matchAll(/[A-Za-z_$][\w$]*/g)) {
    const isKey = /^\s*:/.test(body.slice(m.index + m[0].length));
    if (!isKey && !allowedBare.has(m[0])) hits.push(`Bezeichner ${m[0]} ist weder Schlüssel noch true/false/null`);
  }
  return hits;
}

test('profile.js enthält nur Daten', () => {
  assert.deepEqual(violations(readFileSync(profilePath, 'utf8')), []);
});

const header = 'export const profile = ';
const counterSamples = [
  { name: 'fetch', text: `${header}{ x: fetch('https://x.example') };` },
  { name: 'process', text: `${header}{ x: process.env.TOKEN };` },
  { name: 'redirect als Schlüssel', text: `${header}{ redirect: 'follow' };` },
  { name: 'import', text: `import { x } from './x.js';\n${header}{ a: 'b' };` },
  { name: 'require', text: `${header}{ x: require('node:fs') };` },
  { name: 'Wort in einer Zeichenkette', text: `${header}{ x: 'ein fetch im Text' };` },
  { name: 'Wort in einem Kommentar', text: `// fetch\n${header}{ a: 'b' };` },
  { name: 'Pfeilfunktion', text: `${header}{ f: () => 1 };` },
  { name: 'function-Ausdruck', text: `${header}{ f: function () { return 1; } };` },
  { name: 'Methodenkurzform', text: `${header}{ f() { return 1; } };` },
  { name: 'Getter', text: `${header}{ get f() { return 1; } };` },
  { name: 'Template-Literal', text: `${header}{ x: \`a\${1}\` };` },
  { name: 'Verweis auf einen Bezeichner', text: `${header}{ x: other };` },
  { name: 'berechneter Schlüssel', text: `${header}{ [key]: 1 };` },
  { name: 'Spread', text: `${header}{ ...other };` },
  { name: 'zweite Anweisung', text: `${header}{ a: 'b' };\nglobalThis.x = 1;` },
  { name: 'Klasse', text: `${header}{ x: class {} };` },
];

for (const c of counterSamples) {
  test(`Gegenprobe: Wächter schlägt an bei ${c.name}`, () => {
    assert.notDeepEqual(violations(c.text), []);
  });
}

const cleanSamples = [
  { name: 'Zeichen, die in Zeichenketten harmlos sind', text: `${header}{ a: 'Text (mit Klammern) // und => Pfeil', b: "ein 'Apostroph'" };` },
  { name: 'verschachtelte Daten', text: `${header}{ a: true, b: false, c: null, d: { e: ['x', 'y'], f: 3 } };` },
  { name: 'Kommentare', text: `// Daten\n/* mehr Daten */\n${header}{ a: 'b' };\n` },
];

for (const c of cleanSamples) {
  test(`Gegenprobe: Wächter lässt durch: ${c.name}`, () => {
    assert.deepEqual(violations(c.text), []);
  });
}
