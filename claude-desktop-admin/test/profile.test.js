// Das Profil dieses Bundles (server/profile.js) und seine Wirkung im gemeinsamen
// Kern: Admin-MCP, nur https (SEC-Auflage L1), keine Sicht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profile } from '../server/profile.js';
import { parseAddress, endpointPath, describeError } from '../server/bridge.js';
import { StreamableHTTPError } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

test('Admin-Profil: Pfad, Umgebungsnamen und Log-Präfix', () => {
  assert.equal(profile.path, '/admin/mcp');
  assert.equal(profile.logPrefix, 'januaport-admin');
  assert.deepEqual(profile.env, { address: 'JNPT_ADMIN_ADDRESS', token: 'JNPT_ADMIN_TOKEN' });
});

test('Admin-Profil hat keine Sicht und erlaubt kein http (L1)', () => {
  assert.equal(profile.allowLoopbackHttp, false);
  assert.equal(profile.viewPathPrefix, undefined);
  assert.equal(profile.env.view, undefined);
});

test('Admin-Profil: genau die erwarteten Texte, nur Zeichenketten', () => {
  assert.deepEqual(Object.keys(profile.texts).sort(),
    ['credentialsInAddress', 'notFound', 'tokenBearer', 'tokenInvalid', 'tokenLatin1', 'unauthorized']);
  for (const text of Object.values(profile.texts)) assert.equal(typeof text, 'string');
});

test('Admin-Profil: die 401-Meldung nennt den Ablauf 720h', () => {
  assert.match(profile.texts.unauthorized, /--expires 720h/);
});

const looped = ['http://localhost:8484', 'http://127.0.0.1:8484', 'http://[::1]:8484', 'http://127.1'];
for (const raw of looped) {
  test(`L1: Admin weist http auch für Loopback ab: ${raw}`, () => {
    assert.throws(() => parseAddress(raw), /Nur https:\/\/ ist erlaubt/);
  });
}

test('Admin: eine Sicht ändert den Pfad nie', () => {
  assert.equal(endpointPath('team'), '/admin/mcp');
  assert.equal(parseAddress('https://box.local', 'team'), 'https://box.local/admin/mcp');
});

test('Admin: 404 mit Sicht im Kontext nennt weiter den Admin-MCP', () => {
  const msg = describeError(new StreamableHTTPError(404, 'nicht gefunden'), { view: 'team' });
  assert.match(msg, /keinen Admin-MCP/);
});
