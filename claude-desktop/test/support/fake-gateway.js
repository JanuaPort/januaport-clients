// Ein minimaler Stand-in für /mcp und /mcp/v/<sicht> einer Anlage: HTTPS (oder
// für den Loopback-Fall http), Bearer-Prüfung, zustandslos, beide Protokoll-Ären
// (initialize → tools/list). Er zeichnet jede Anfrage mit Methode, Pfad und
// Authorization-Kopf auf. Unbekannte Pfade antworten wie das Gateway mit 404,
// noch vor der Anmeldung.
import http from 'node:http';
import https from 'node:https';

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => resolve(body));
  });
}

function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function answer(msg) {
  switch (msg.method) {
    case 'initialize':
      return {
        jsonrpc: '2.0', id: msg.id, result: {
          protocolVersion: msg.params?.protocolVersion ?? '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'fake-jnpt', version: '0.0.0' },
        },
      };
    case 'tools/list':
      return {
        jsonrpc: '2.0', id: msg.id, result: {
          tools: [{ name: 'ping', description: 'Lebenszeichen', inputSchema: { type: 'object', properties: {} } }],
        },
      };
    default:
      return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'method not found' } };
  }
}

export const defaultPaths = ['/mcp', '/mcp/v/team'];

// mode: 'ok' | 'status404' | 'status502' | 'notification502' | 'openGet' | 'openSse' | 'redirect'
// secure: false startet einen http-Server (nur für den Loopback-Test).
export async function startFakeGateway({ key, cert, token, mode = 'ok', redirectTo, paths = defaultPaths, secure = true }) {
  const requests = [];
  let gotGet;
  const getStarted = new Promise((resolve) => { gotGet = resolve; });
  const handler = async (req, res) => {
    requests.push({ method: req.method, url: req.url, authorization: req.headers.authorization });
    const body = await readBody(req);
    if (mode === 'redirect') {
      res.writeHead(307, { location: redirectTo });
      return res.end();
    }
    if (mode === 'status404' || !paths.includes(req.url)) return json(res, 404, { error: 'not found' });
    if (mode === 'status502') return json(res, 502, { error: `Proxy-Testfehler ${token}` });
    if (req.headers.authorization !== `Bearer ${token}`) {
      res.setHeader('www-authenticate', `Bearer resource_metadata="https://${req.headers.host}/.well-known/oauth-protected-resource"`);
      return json(res, 401, { error: 'unauthorized' });
    }
    if (req.method !== 'POST') {
      if (['openGet', 'openSse'].includes(mode) && req.method === 'GET') {
        if (mode === 'openSse') {
          res.writeHead(200, { 'content-type': 'text/event-stream' });
          res.write(': ready\n\n');
        }
        gotGet();
        return; // Offene GET-Anfrage wird erst vom echten Transport abgebrochen.
      }
      res.writeHead(405, { allow: 'POST' });
      return res.end();
    }
    const msg = JSON.parse(body);
    if (['openGet', 'openSse'].includes(mode) && msg.method === 'tools/list') await getStarted;
    if (msg.id === undefined) {
      if (mode === 'notification502') return json(res, 502, { error: `Proxy-Testfehler ${token}` });
      res.writeHead(202);
      return res.end();
    }
    return json(res, 200, answer(msg));
  };
  const server = secure ? https.createServer({ key, cert }, handler) : http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return {
    origin: secure ? `https://localhost:${port}` : `http://127.0.0.1:${port}`,
    requests,
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }),
  };
}
