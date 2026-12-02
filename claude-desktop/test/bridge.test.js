// Plan §3 Nr. 9 und 10, SEC-Auflagen K1, K2, K3 und L1: die Brücke als echter
// Kindprozess gegen einen lokalen Testserver mit Laufzeit-Test-CA, auf /mcp und
// /mcp/v/<sicht>.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import tls from 'node:tls';
import { createTestPki } from './support/pki.js';
import { startFakeGateway } from './support/fake-gateway.js';
import { runBridge, spawnNode, initialize, initialized, toolsList } from './support/run-bridge.js';

const token = 'jnpt_bridgetest_' + 'k'.repeat(43);
const wrongToken = 'jnpt_bridgetest_' + 'w'.repeat(43);
let pki;

before(() => { pki = createTestPki(); });
after(() => pki?.cleanup());

// K3: Der Token taucht in keiner stderr-Zeile und in keiner stdout-Nachricht
// auf; stdout trägt ausschließlich JSON-RPC.
function assertNoLeak(run, ...secrets) {
  for (const s of secrets) {
    assert.ok(!run.stderr.includes(s), 'Token auf stderr');
    for (const line of run.stdoutLines) assert.ok(!line.includes(s), 'Token auf stdout');
  }
  for (const line of run.stdoutLines) {
    const msg = JSON.parse(line);
    assert.equal(msg.jsonrpc, '2.0');
  }
}

function errorOf(run, id) {
  const r = run.responses.get(id);
  assert.ok(r, `keine Antwort auf id ${id}; stderr: ${run.stderr}`);
  assert.ok(r.error, `Fehler erwartet, bekommen: ${JSON.stringify(r)}`);
  return r.error.message;
}

async function withGateway(opts, fn) {
  const gw = await startFakeGateway({ key: pki.key, cert: pki.cert, token, ...opts });
  try {
    return await fn(gw);
  } finally {
    await gw.close();
  }
}

test('passende CA: initialize und tools/list laufen durch, Bearer kommt an', async () => {
  await withGateway({}, async (gw) => {
    const run = await runBridge(
      { JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: pki.caFile },
      [initialize, initialized, toolsList],
    );
    const init = run.responses.get(1);
    assert.ok(init?.result, `initialize ohne Ergebnis; stderr: ${run.stderr}`);
    assert.equal(init.result.serverInfo.name, 'fake-jnpt');
    const tools = run.responses.get(2)?.result?.tools ?? [];
    assert.deepEqual(tools.map((t) => t.name), ['ping']);
    assert.equal(run.exitCode, 0);
    assert.deepEqual(run.stderr.trim().split(/\r?\n/), [
      `[januaport] bereit für ${gw.origin}/mcp (CA-Datei ${pki.caFile})`,
    ]);
    const posts = gw.requests.filter((r) => r.method === 'POST');
    assert.ok(posts.length >= 3);
    for (const r of gw.requests) {
      assert.equal(r.url, '/mcp');
      assert.equal(r.authorization, `Bearer ${token}`);
    }
    assertNoLeak(run, token);
  });
});

test('TLS-Abschaltung in der Umgebung: Exit 2, keine Anfrage', async () => {
  await withGateway({}, async (gw) => {
    const run = await runBridge({
      JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token,
      NODE_TLS_REJECT_UNAUTHORIZED: '0',
    }, [initialize]);
    assert.equal(run.exitCode, 2);
    assert.match(run.stderr, /NODE_TLS_REJECT_UNAUTHORIZED/);
    assert.match(run.stderr, /Start verweigert.*Startup refused/);
    assert.equal(gw.requests.length, 0);
    assert.equal(run.responses.size, 0);
    assertNoLeak(run, token);
  });
});

const hasEnvProxyFlag = process.allowedNodeEnvironmentFlags.has('--use-env-proxy');
const hasDefaultCA = typeof tls.setDefaultCACertificates === 'function' &&
  typeof tls.getCACertificates === 'function';

// Nur belegte Einschaltwege: NODE_USE_ENV_PROXY=1, CLI-Flag und seine laut
// CLI-Doku gleichwertige Unterstrich-Schreibweise; NODE_OPTIONS erlaubt Quotes.
for (const c of [
  { name: 'NODE_USE_ENV_PROXY=1', env: { NODE_USE_ENV_PROXY: '1' }, hint: /NODE_USE_ENV_PROXY/ },
  { name: 'NODE_OPTIONS --use-env-proxy', env: { NODE_OPTIONS: '--use-env-proxy' }, flag: true },
  { name: 'NODE_OPTIONS mit Quotes', env: { NODE_OPTIONS: '--no-warnings "--use-env-proxy"' }, flag: true },
  { name: 'NODE_OPTIONS mit Unterstrichen', env: { NODE_OPTIONS: '--use_env_proxy' }, flag: true },
  { name: 'execArgv --use-env-proxy', args: ['--use-env-proxy'], flag: true },
  { name: 'execArgv mit Unterstrichen', args: ['--use_env_proxy'], flag: true },
]) {
  test(`Env-Proxy aktiv: ${c.name}: Exit 2, keine Anfrage`, { skip: c.flag && !hasEnvProxyFlag }, async () => {
    await withGateway({}, async (gw) => {
      const run = await runBridge({
        JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: pki.caFile,
        ...c.env,
      }, [initialize], { nodeArgs: c.args });
      assert.equal(run.exitCode, 2, run.stderr);
      assert.match(run.stderr, /Start verweigert.*Startup refused/);
      assert.match(run.stderr, c.hint ?? /--use-env-proxy/);
      assert.match(run.stderr, /Entfernen.*remove/);
      assert.equal(run.responses.size, 0);
      assert.equal(gw.requests.length, 0);
      assertNoLeak(run, token);
    });
  });
}

for (const value of [undefined, '0', 'true', 'yes', '01', ' 1 ']) {
  test(`HTTPS_PROXY allein, NODE_USE_ENV_PROXY=${JSON.stringify(value)}: direkte Verbindung`, async () => {
    await withGateway({}, async (gw) => {
      const env = {
        JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: pki.caFile,
        HTTPS_PROXY: 'http://127.0.0.1:1',
      };
      if (value !== undefined) env.NODE_USE_ENV_PROXY = value;
      const run = await runBridge(env, [initialize, initialized, toolsList]);
      assert.equal(run.exitCode, 0, run.stderr);
      assert.ok(run.responses.get(2)?.result, run.stderr);
      assert.ok(gw.requests.length >= 3);
      assertNoLeak(run, token);
    });
  });
}

// Keine Teilstring-Suche in NODE_OPTIONS: Der Flag-Text als Optionswert
// aktiviert keinen Proxy, auch mit eingebetteten, maskierten Anführungszeichen.
for (const value of ['--title="text --use-env-proxy text"', '--title="text \\"--use-env-proxy\\" text"']) {
  test(`Proxy-Flag nur in einem NODE_OPTIONS-Wert: ${value}`, async () => {
    await withGateway({}, async (gw) => {
      const run = await runBridge({
        JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: pki.caFile,
        NODE_OPTIONS: value,
      }, [initialize]);
      assert.equal(run.exitCode, 0, run.stderr);
      assert.ok(run.responses.get(1)?.result, run.stderr);
      assertNoLeak(run, token);
    });
  });
}

for (const late of [false, true]) {
  test(`CA-Datei ohne PEM: Exit 2, keine Anfrage (${late ? 'nach Node-Start' : 'beim Node-Start'})`, async () => {
    await withGateway({}, async (gw) => {
      const file = join(pki.dir, 'ohne-zertifikat.crt');
      writeFileSync(file, 'lesbar, aber kein PEM-Zertifikat\n');
      const env = { JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token };
      if (!late) env.NODE_EXTRA_CA_CERTS = file;
      const run = await runBridge(env, [initialize], late ? { lateCaFile: file } : {});
      assert.equal(run.exitCode, 2, run.stderr);
      assert.match(run.stderr, /CA-Datei.*kein.*PEM-Zertifikat.*CA file.*no.*PEM certificate/);
      assert.equal(run.responses.size, 0);
      assert.equal(gw.requests.length, 0);
      assertNoLeak(run, token);
    });
  });
}

test('CA erst nach Node-Start: eingebautes fetch nutzt ergänzte Standard-CAs', { skip: !hasDefaultCA }, async () => {
  await withGateway({}, async (gw) => {
    // Zwei Zertifikate in einer Datei: beide müssen ergänzbar sein. Der zweite
    // Eintrag signiert das Gateway; der erste darf nicht allein verwendet werden.
    const bundle = join(pki.dir, 'ca-bundle.crt');
    writeFileSync(bundle, readFileSync(pki.wrongCaFile, 'utf8') + readFileSync(pki.caFile, 'utf8'));
    const run = await runBridge({ JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token },
      [initialize, initialized, toolsList], { lateCaFile: bundle });
    assert.equal(run.exitCode, 0, run.stderr);
    assert.ok(run.responses.get(1)?.result, run.stderr);
    assert.ok(run.responses.get(2)?.result, run.stderr);
    assert.ok(gw.requests.length >= 3);
    assertNoLeak(run, token);
  });
});

test('CA erst nach Node-Start, ältere API: bisheriger Startzeit-Weg bleibt nötig', { skip: hasDefaultCA }, async () => {
  await withGateway({}, async (gw) => {
    const run = await runBridge({ JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token },
      [initialize], { lateCaFile: pki.caFile });
    assert.match(errorOf(run, 1), /passt nicht zur hinterlegten CA-Datei/);
    assert.equal(gw.requests.length, 0);
    assertNoLeak(run, token);
  });
});

test('CA erst nach Node-Start, falsche CA: Zertifikatsmeldung, fail closed', { skip: !hasDefaultCA }, async () => {
  await withGateway({}, async (gw) => {
    const run = await runBridge({ JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token },
      [initialize], { lateCaFile: pki.wrongCaFile });
    assert.match(errorOf(run, 1), /passt nicht zur hinterlegten CA-Datei/);
    assert.equal(gw.requests.length, 0);
    assertNoLeak(run, token);
  });
});

for (const mode of ['openGet', 'openSse']) {
test(`sauberes Beenden mit ${mode}: nur die Bereit-Zeile auf stderr`, async () => {
  await withGateway({ mode }, async (gw) => {
    const run = await runBridge({
      JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: pki.caFile,
    }, [initialize, initialized, toolsList]);
    assert.ok(run.responses.get(2)?.result);
    assert.ok(gw.requests.some((r) => r.method === 'GET'));
    assert.equal(run.exitCode, 0);
    assert.deepEqual(run.stderr.trim().split(/\r?\n/), [
      `[januaport] bereit für ${gw.origin}/mcp (CA-Datei ${pki.caFile})`,
    ]);
    assertNoLeak(run, token);
  });
});
}

// Diese belegten Node-Optionen schalten die Zertifikatsprüfung NICHT ab.
for (const option of ['--use-openssl-ca', '--insecure-http-parser']) {
  test(`NODE_OPTIONS ${option}: unbekannte CA wird weiter abgewiesen`, async () => {
    await withGateway({}, async (gw) => {
      const run = await runBridge({
        JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_OPTIONS: option,
      }, [initialize]);
      assert.match(errorOf(run, 1), /Zertifikat/);
      assert.equal(gw.requests.length, 0);
      assertNoLeak(run, token);
    });
  });
}

for (const option of ['--tls-reject-unauthorized=0', '--insecure']) {
  test(`Node weist nicht existierende Option selbst ab: ${option}`, async () => {
    await withGateway({}, async (gw) => {
      const run = await runBridge({
        JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_OPTIONS: option,
      }, [initialize]);
      assert.notEqual(run.exitCode, 0);
      assert.match(run.stderr, /not allowed in NODE_OPTIONS/);
      assert.equal(gw.requests.length, 0);
      assertNoLeak(run, token);
    });
  });
}

for (const c of [
  { name: 'außerhalb Latin-1', value: `${token}\u2026`, want: /Latin-1/ },
  { name: 'außerhalb Latin-1 auch am Rand', value: `${token}\u2003`, want: /Latin-1/ },
  { name: 'Bearer-Präfix', value: `Bearer ${token}`, want: /ohne.*Bearer.*without/i },
  { name: 'Bearer-Präfix mit Leerraum und anderer Schreibweise', value: `  bEaReR ${token}  `, want: /ohne.*Bearer.*without/i },
  { name: 'Zeilenumbruch am Rand', value: `${token}\n`, want: /Token.*Token/ },
]) {
  test(`Token beim Start abgewiesen: ${c.name}`, async () => {
    await withGateway({}, async (gw) => {
      const run = await runBridge({
        JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: c.value, NODE_EXTRA_CA_CERTS: pki.caFile,
      }, [initialize]);
      assert.equal(run.exitCode, 2);
      assert.match(run.stderr, c.want);
      assert.equal(gw.requests.length, 0);
      assert.equal(run.responses.size, 0);
      assertNoLeak(run, token, c.value);
    });
  });
}

test('502: Antworttext bleibt erhalten, reflektierter Token wird geschwärzt', async () => {
  await withGateway({ mode: 'status502' }, async (gw) => {
    const run = await runBridge({
      JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: pki.caFile,
    }, [initialize]);
    const msg = errorOf(run, 1);
    assert.match(msg, /502/);
    assert.match(msg, /Proxy-Testfehler/);
    assertNoLeak(run, token);
  });
});

test('fehlgeschlagene Benachrichtigung: Diagnose ohne Token auf stderr', async () => {
  await withGateway({ mode: 'notification502' }, async (gw) => {
    const run = await runBridge({
      JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: pki.caFile,
    }, [initialize, initialized, toolsList]);
    assert.ok(run.responses.get(2)?.result);
    assert.match(run.stderr, /Benachrichtigung.*Proxy-Testfehler/);
    assertNoLeak(run, token);
  });
});

const certCases = [
  { name: 'ohne CA-Datei', ca: () => undefined, want: [/Zertifikat/, /CA-Datei/] },
  { name: 'falsche CA-Datei', ca: () => pki.wrongCaFile, want: [/passt nicht zur hinterlegten CA-Datei/, () => pki.wrongCaFile] },
];

for (const c of certCases) {
  test(`Zertifikatsfehler ${c.name}: initialize scheitert mit Zertifikatsmeldung`, async () => {
    await withGateway({}, async (gw) => {
      const env = { JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token };
      const ca = c.ca();
      if (ca) env.NODE_EXTRA_CA_CERTS = ca;
      const run = await runBridge(env, [initialize]);
      const msg = errorOf(run, 1);
      for (const w of c.want) {
        if (typeof w === 'function') assert.ok(msg.includes(w()), `Datei fehlt in: ${msg}`);
        else assert.match(msg, w);
      }
      assert.doesNotMatch(msg, /abschalten|disable/i);
      assert.equal(gw.requests.length, 0, 'keine Anfrage darf den Server erreichen');
      assertNoLeak(run, token);
    });
  });
}

// K2 fail closed: Eine eingetragene, aber unlesbare CA-Datei verweigert den
// Start; kein Rückfall auf die System-CAs, keine Anfrage an die Anlage.
test('fehlende CA-Datei: Start verweigert, Meldung nennt die Datei', async () => {
  await withGateway({}, async (gw) => {
    const missing = join(pki.dir, 'gibt-es-nicht.crt');
    const run = await runBridge(
      { JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: missing },
      [initialize],
    );
    assert.equal(run.exitCode, 2);
    assert.ok(run.stderr.includes(`CA-Datei ${missing} ist nicht lesbar`), run.stderr);
    assert.match(run.stderr, /Einstellungen der Erweiterung neu auswählen/);
    assert.equal(run.responses.size, 0);
    assert.equal(gw.requests.length, 0, 'keine Anfrage darf den Server erreichen');
    assertNoLeak(run, token);
  });
});

test('401: falscher Token ergibt die Token-Meldung', async () => {
  await withGateway({}, async (gw) => {
    const run = await runBridge(
      { JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: wrongToken, NODE_EXTRA_CA_CERTS: pki.caFile },
      [initialize],
    );
    const msg = errorOf(run, 1);
    // Auch mit einer OAuth-Discovery-Challenge bleibt der echte SDK-Adapter
    // bei dieser einen Anfrage; keine Metadatenabfrage und kein OAuth-Fluss.
    assert.equal(gw.requests.length, 1);
    assert.equal(gw.requests[0].url, '/mcp');
    assert.match(msg, /Token falsch, abgelaufen oder widerrufen/);
    assert.match(msg, /jnpt token create --label claude-desktop-<name> --expires 720h/);
    assertNoLeak(run, token, wrongToken);
  });
});

test('404: falscher Pfad, keine Sicht genannt', async () => {
  await withGateway({ mode: 'status404' }, async (gw) => {
    const run = await runBridge(
      { JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: pki.caFile },
      [initialize],
    );
    assert.match(errorOf(run, 1), /falscher Pfad/);
    assertNoLeak(run, token);
  });
});

// K1: 307 auf eine andere Origin → Fehler, die zweite Adresse sieht nichts.
test('Umleitung 307 auf andere Origin: die Brücke folgt nicht', async () => {
  await withGateway({}, async (target) => {
    await withGateway({ mode: 'redirect', redirectTo: `${target.origin}/mcp` }, async (gw) => {
      const run = await runBridge(
        { JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: pki.caFile },
        [initialize],
      );
      assert.match(errorOf(run, 1), /Umleitung/);
      assert.equal(gw.requests.length, 1);
      assert.equal(target.requests.length, 0, 'Ziel der Umleitung wurde erreicht');
      assertNoLeak(run, token);
    });
  });
});

// Gegenprobe zu K1: Mit redirect: "follow" erreicht dieselbe Umgebung das Ziel;
// die Prüfung oben würde ein Folgen also erkennen.
test('Gegenprobe Umleitung: redirect follow erreicht das Ziel', async () => {
  await withGateway({}, async (target) => {
    await withGateway({ mode: 'redirect', redirectTo: `${target.origin}/mcp` }, async (gw) => {
      const script = `fetch(${JSON.stringify(`${gw.origin}/mcp`)}, { method: 'POST', redirect: 'follow', body: '{}' })` +
        '.then(() => process.exit(0), () => process.exit(0));';
      const child = spawnNode(['-e', script], { NODE_EXTRA_CA_CERTS: pki.caFile });
      await new Promise((resolve) => child.on('exit', resolve));
      assert.ok(target.requests.length >= 1, 'Gegenprobe hat das Ziel nicht erreicht');
    });
  });
});

const startRejects = [
  { name: 'http-Adresse außerhalb von Loopback', env: { JNPT_MCP_ADDRESS: 'http://box.local', JNPT_MCP_TOKEN: token }, want: /https/ },
  { name: 'Adresse mit Pfad', env: { JNPT_MCP_ADDRESS: 'https://localhost:1/mcp', JNPT_MCP_TOKEN: token }, want: /Pfad/ },
  { name: 'ohne Token', env: { JNPT_MCP_ADDRESS: 'https://localhost:1' }, want: /Token/ },
];

for (const c of startRejects) {
  test(`Abweisung beim Start: ${c.name}`, async () => {
    const run = await runBridge(c.env, [initialize]);
    assert.notEqual(run.exitCode, 0);
    assert.match(run.stderr, c.want);
    assertNoLeak(run, token);
  });
}

// T9: die Sicht legt den Pfad fest; jede Anfrage trägt den Bearer.
test('Sicht team: initialize und tools/list laufen auf /mcp/v/team', async () => {
  await withGateway({}, async (gw) => {
    const run = await runBridge({
      JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, JNPT_MCP_VIEW: 'team', NODE_EXTRA_CA_CERTS: pki.caFile,
    }, [initialize, initialized, toolsList]);
    assert.ok(run.responses.get(1)?.result, run.stderr);
    assert.deepEqual((run.responses.get(2)?.result?.tools ?? []).map((t) => t.name), ['ping']);
    assert.equal(run.exitCode, 0);
    assert.ok(gw.requests.length >= 3);
    for (const r of gw.requests) {
      assert.equal(r.url, '/mcp/v/team');
      assert.equal(r.authorization, `Bearer ${token}`);
    }
    assert.match(run.stderr, /\[januaport\] bereit für .*\/mcp\/v\/team/);
    assertNoLeak(run, token);
  });
});

for (const view of [undefined, '', '   ', '${user_config.view}']) {
  test(`Sicht ${JSON.stringify(view)}: alle Werkzeuge auf /mcp`, async () => {
    await withGateway({}, async (gw) => {
      const env = { JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, NODE_EXTRA_CA_CERTS: pki.caFile };
      if (view !== undefined) env.JNPT_MCP_VIEW = view;
      const run = await runBridge(env, [initialize, initialized, toolsList]);
      assert.ok(run.responses.get(2)?.result, run.stderr);
      for (const r of gw.requests) assert.equal(r.url, '/mcp');
      assertNoLeak(run, token);
    });
  });
}

for (const view of ['a/b', '../x', '%2F', 'Team', 'https://box.local/mcp/v/team']) {
  test(`Sicht ${view} beim Start abgewiesen: Exit 2, keine Anfrage`, async () => {
    await withGateway({}, async (gw) => {
      const run = await runBridge({
        JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, JNPT_MCP_VIEW: view, NODE_EXTRA_CA_CERTS: pki.caFile,
      }, [initialize]);
      assert.equal(run.exitCode, 2);
      assert.match(run.stderr, /Sicht/);
      assert.equal(run.responses.size, 0);
      assert.equal(gw.requests.length, 0);
      assertNoLeak(run, token);
    });
  });
}

test('404 bei unbekannter Sicht nennt die Sicht', async () => {
  await withGateway({}, async (gw) => {
    const run = await runBridge({
      JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token, JNPT_MCP_VIEW: 'gibt-es-nicht', NODE_EXTRA_CA_CERTS: pki.caFile,
    }, [initialize]);
    const msg = errorOf(run, 1);
    assert.match(msg, /Keine Sicht/);
    assert.ok(msg.includes('gibt-es-nicht'), msg);
    assert.equal(gw.requests.length, 1);
    assertNoLeak(run, token);
  });
});

// L1: Nur für Loopback ist http erlaubt; der Bearer geht dann im Klartext über
// die lokale Schleife, etwa in den SSH-Tunnel zu einer Anlage.
test('http auf 127.0.0.1: initialize und tools/list laufen durch, Bearer kommt an', async () => {
  await withGateway({ secure: false }, async (gw) => {
    assert.match(gw.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
    const run = await runBridge(
      { JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token },
      [initialize, initialized, toolsList],
    );
    assert.ok(run.responses.get(1)?.result, run.stderr);
    assert.ok(run.responses.get(2)?.result, run.stderr);
    assert.equal(run.exitCode, 0);
    for (const r of gw.requests) assert.equal(r.authorization, `Bearer ${token}`);
    assert.deepEqual(run.stderr.trim().split(/\r?\n/), [`[januaport] bereit für ${gw.origin}/mcp`]);
    assertNoLeak(run, token);
  });
});

test('http auf Loopback folgt auch dort keiner Umleitung', async () => {
  await withGateway({ secure: false }, async (target) => {
    await withGateway({ secure: false, mode: 'redirect', redirectTo: `${target.origin}/mcp` }, async (gw) => {
      const run = await runBridge({ JNPT_MCP_ADDRESS: gw.origin, JNPT_MCP_TOKEN: token }, [initialize]);
      assert.match(errorOf(run, 1), /Umleitung/);
      assert.equal(target.requests.length, 0);
      assertNoLeak(run, token);
    });
  });
});

for (const address of ['http://localhost.:8484', 'http://[::ffff:7f00:1]:8484', 'http://192.168.1.5:8484']) {
  test(`L1: http auf ${address} beim Start abgewiesen, keine Anfrage`, async () => {
    const run = await runBridge({ JNPT_MCP_ADDRESS: address, JNPT_MCP_TOKEN: token }, [initialize]);
    assert.equal(run.exitCode, 2);
    assert.match(run.stderr, /Nur https:\/\/ ist erlaubt/);
    assert.equal(run.responses.size, 0);
    assertNoLeak(run, token);
  });
}
