// Das Profil dieses Bundles (server/profile.js) und seine Wirkung im gemeinsamen
// Kern: Werkzeug-MCP auf /mcp, http nur für Loopback (SEC-Auflage L1), Sicht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profile } from '../server/profile.js';

test('Werkzeug-Profil: Pfad, Sicht-Präfix, Umgebungsnamen und Log-Präfix', () => {
  assert.equal(profile.path, '/mcp');
  assert.equal(profile.viewPathPrefix, '/mcp/v/');
  assert.equal(profile.logPrefix, 'januaport');
  assert.deepEqual(profile.env, {
    address: 'JNPT_MCP_ADDRESS',
    token: 'JNPT_MCP_TOKEN',
    view: 'JNPT_MCP_VIEW',
  });
});

test('Werkzeug-Profil schaltet Loopback-http ein (L1) und sonst nichts', () => {
  assert.equal(profile.allowLoopbackHttp, true);
  assert.deepEqual(Object.keys(profile).sort(), ['allowLoopbackHttp', 'env', 'logPrefix', 'path', 'texts', 'viewPathPrefix']);
});

test('Werkzeug-Profil: genau die erwarteten Texte, nur Zeichenketten', () => {
  assert.deepEqual(Object.keys(profile.texts).sort(), [
    'credentialsInAddress', 'notFound', 'notFoundView', 'tokenBearer', 'tokenInvalid', 'tokenLatin1',
    'unauthorized', 'viewInvalid',
  ]);
  for (const text of Object.values(profile.texts)) assert.equal(typeof text, 'string');
});

test('Die 404-Meldung mit Sicht hat einen Platzhalter für den Namen', () => {
  assert.match(profile.texts.notFoundView, /\{view\}/);
});

test('Die Sichtmeldung nennt das erlaubte Muster', () => {
  assert.match(profile.texts.viewInvalid, /Kleinbuchstaben/);
  assert.match(profile.texts.viewInvalid, /Sicht/);
});
