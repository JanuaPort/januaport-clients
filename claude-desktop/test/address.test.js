// Plan §3 T1 bis T7 und SEC-Auflage L1: Die Adresse der Anlage ist https, ohne
// Pfad, Query, Fragment oder Zugangsdaten; http gilt nur für Loopback, geprüft
// am normalisierten Hostnamen. Der Zielpfad ist /mcp oder /mcp/v/<sicht>.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAddress } from '../server/bridge.js';

const accepted = [
  { name: 'https ohne Schlussschrägstrich', raw: 'https://box.example.com', want: 'https://box.example.com/mcp' },
  { name: 'Schlussschrägstrich normalisiert', raw: 'https://box.example.com/', want: 'https://box.example.com/mcp' },
  { name: 'mit Port', raw: 'https://box.example.com:8443', want: 'https://box.example.com:8443/mcp' },
  { name: 'Leerraum außen', raw: '  https://box.local  ', want: 'https://box.local/mcp' },
  { name: 'IP-Adresse', raw: 'https://192.0.2.10', want: 'https://192.0.2.10/mcp' },
  // T3 und L1: http nur für Loopback.
  { name: 'http localhost mit Port', raw: 'http://localhost:8484', want: 'http://localhost:8484/mcp' },
  { name: 'http localhost ohne Port', raw: 'http://localhost', want: 'http://localhost/mcp' },
  { name: 'http 127.0.0.1', raw: 'http://127.0.0.1:8484', want: 'http://127.0.0.1:8484/mcp' },
  { name: 'http [::1]', raw: 'http://[::1]:8484', want: 'http://[::1]:8484/mcp' },
  { name: 'http 127.1 (URL normalisiert auf 127.0.0.1)', raw: 'http://127.1', want: 'http://127.0.0.1/mcp' },
  { name: 'große Buchstaben (URL normalisiert)', raw: 'HTTP://LOCALHOST:8484', want: 'http://localhost:8484/mcp' },
];

for (const c of accepted) {
  test(`parseAddress nimmt an: ${c.name}`, () => {
    assert.equal(parseAddress(c.raw), c.want);
  });
}

const rejected = [
  { name: 'http (T2)', raw: 'http://box.local', hint: /https/ },
  { name: 'http mit privater IP (T2)', raw: 'http://192.168.1.5', hint: /https/ },
  { name: 'Hostname beginnt mit localhost (T4)', raw: 'http://localhost.evil.example', hint: /https/ },
  { name: '127.0.0.1 als Teil eines Hostnamens (T4)', raw: 'http://127.0.0.1.nip.io', hint: /https/ },
  { name: 'localhost mit Punkt am Ende (L1)', raw: 'http://localhost.:8484', hint: /https/ },
  { name: 'IPv4 in IPv6 (L1)', raw: 'http://[::ffff:7f00:1]', hint: /https/ },
  { name: 'IPv4 in IPv6, Punktschreibweise', raw: 'http://[::ffff:127.0.0.1]', hint: /https/ },
  { name: '0.0.0.0', raw: 'http://0.0.0.0:8484', hint: /https/ },
  { name: 'localhost nur als Benutzername', raw: 'http://localhost@evil.example.com', hint: /https/ },
  { name: 'localhost nur im Fragment', raw: 'http://evil.example#@localhost', hint: /https/ },
  { name: 'Rückschrägstrich vor localhost', raw: 'http://evil.example\\@localhost', hint: /https/ },
  { name: 'ohne Schema', raw: 'box.local', hint: /https/ },
  { name: 'localhost mit Port, aber ohne Schema', raw: 'localhost:8484', hint: /https/ },
  { name: 'fremdes Schema', raw: 'ftp://box.local', hint: /https/ },
  // T5: Pfad, Query, Fragment, Zugangsdaten.
  { name: 'Pfad /mcp selbst', raw: 'https://box.local/mcp', hint: /Pfad/ },
  { name: 'Pfad /mcp/v/team', raw: 'https://box.local/mcp/v/team', hint: /Pfad/ },
  { name: 'Pfad bei Loopback-http', raw: 'http://localhost:8484/mcp', hint: /Pfad/ },
  { name: 'Query', raw: 'https://box.local/?x=1', hint: /Pfad|Query/ },
  { name: 'Query ohne Schrägstrich', raw: 'https://box.local?x=1', hint: /Pfad|Query/ },
  { name: 'Fragment', raw: 'https://box.local/#a', hint: /Pfad|Query/ },
  { name: 'Zugangsdaten in der Adresse', raw: 'https://user:pw@box.example.com', hint: /Zugangsdaten/ },
  { name: 'Zugangsdaten bei Loopback-http', raw: 'http://user:pw@localhost:8484', hint: /Zugangsdaten/ },
  { name: 'leer', raw: '', hint: /Adresse/ },
];

for (const c of rejected) {
  test(`parseAddress weist ab: ${c.name}`, () => {
    assert.throws(() => parseAddress(c.raw), c.hint);
  });
}

test('parseAddress weist fehlende Adresse ab', () => {
  assert.throws(() => parseAddress(undefined), /Adresse/);
});

test('Der Pfad-Hinweis nennt /mcp, das die Brücke selbst anhängt', () => {
  assert.throws(() => parseAddress('https://box.local/mcp'), /ohne Pfad.*\/mcp.*hängt die Brücke selbst an/);
});

test('Die https-Meldung nennt die Loopback-Ausnahme', () => {
  assert.throws(() => parseAddress('http://box.local'), /localhost, 127\.0\.0\.1 und \[::1\]/);
});

// T6: die optionale Sicht.
const views = [
  { name: 'nicht gesetzt', view: undefined, want: '/mcp' },
  { name: 'leer', view: '', want: '/mcp' },
  { name: 'nur Leerraum', view: '   ', want: '/mcp' },
  { name: 'nicht ersetzter Platzhalter', view: '${user_config.view}', want: '/mcp' },
  { name: 'Team-Slug', view: 'buchhaltung', want: '/mcp/v/buchhaltung' },
  { name: 'Integrations-Sicht mit Unterstrich', view: 'demo_erp', want: '/mcp/v/demo_erp' },
  { name: 'mit Bindestrich und Ziffer', view: 'team-1', want: '/mcp/v/team-1' },
  { name: 'ein Zeichen', view: 'a', want: '/mcp/v/a' },
  { name: 'Leerraum außen', view: ' team ', want: '/mcp/v/team' },
  { name: '63 Zeichen', view: `a${'b'.repeat(62)}`, want: `/mcp/v/a${'b'.repeat(62)}` },
];

for (const c of views) {
  test(`Sicht nimmt an: ${c.name}`, () => {
    assert.equal(parseAddress('https://box.local', c.view), `https://box.local${c.want}`);
  });
}

test('Sicht gilt auch bei Loopback-http', () => {
  assert.equal(parseAddress('http://localhost:8484', 'team'), 'http://localhost:8484/mcp/v/team');
});

// T7: alles, was den Pfad verlassen oder umdeuten könnte, wird abgewiesen.
const badViews = [
  { name: 'Schrägstrich', view: 'a/b' },
  { name: 'Pfad nach oben', view: '../x' },
  { name: 'kodierter Schrägstrich', view: '%2F' },
  { name: 'kodierter Punkt', view: '%2e%2e' },
  { name: 'Großbuchstaben', view: 'Team' },
  { name: 'ganze URL', view: 'https://box.local/mcp/v/team' },
  { name: 'führender Bindestrich', view: '-team' },
  { name: 'führender Unterstrich', view: '_team' },
  { name: 'Leerzeichen innen', view: 'a b' },
  { name: 'Fragezeichen', view: 'a?b' },
  { name: 'Raute', view: 'a#b' },
  { name: 'Umlaut', view: 'büro' },
  { name: 'Punkt', view: 'a.b' },
  { name: 'Zeilenumbruch', view: 'a\nb' },
  { name: '64 Zeichen', view: `a${'b'.repeat(63)}` },
];

for (const c of badViews) {
  test(`Sicht weist ab: ${c.name}`, () => {
    assert.throws(() => parseAddress('https://box.local', c.view), /Sicht/);
  });
}

test('Die Sichtmeldung wiederholt die Eingabe nicht', () => {
  const secret = 'jnpt_Geheim_im_falschen_Feld';
  assert.throws(() => parseAddress('https://box.local', secret), (err) => !err.message.includes(secret) && /Sicht/.test(err.message));
});
