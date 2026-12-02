// Bausteine der Brücke: Adresse prüfen, Kopfzeile bauen, Fehler für Menschen
// übersetzen. Kein Zustand, keine Ein- und Ausgabe; die Verdrahtung macht
// index.js.
import { StreamableHTTPError } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { profile } from './profile.js';

// L1: exakter Vergleich mit dem normalisierten Hostnamen, nie mit dem Rohtext.
// `localhost.` (Punkt am Ende) und IPv4-in-IPv6 gehören bewusst nicht dazu.
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const VIEW_PATTERN = /^[a-z0-9][a-z0-9_-]{0,62}$/;

// Claude Desktop ersetzt ein leer gelassenes optionales Feld nicht, sondern
// lässt den Platzhalter stehen (Referenz-Implementierung in mcpb, Stand 09/2026).
function unsetToUndefined(value) {
  if (!value || value.trim() === '' || /^\$\{user_config\.[^}]*\}$/.test(value.trim())) return undefined;
  return value;
}

export function caFileFromEnv(value) {
  return unsetToUndefined(value);
}

// Der Name der Sicht ohne Leerraum, oder undefined, wenn das Feld leer blieb.
export function viewFromEnv(value) {
  return unsetToUndefined(value)?.trim();
}

// Ohne viewPathPrefix im Profil gibt es keine Sicht; dann zählt nur profile.path.
export function endpointPath(view) {
  const name = viewFromEnv(view);
  if (name === undefined || !profile.viewPathPrefix) return profile.path;
  if (!VIEW_PATTERN.test(name)) throw new Error(profile.texts.viewInvalid);
  return `${profile.viewPathPrefix}${name}`;
}

export function parseAddress(raw, view) {
  const text = (raw ?? '').trim();
  if (text === '') {
    throw new Error('Adresse der Anlage fehlt. / Address of the installation is missing.');
  }
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`Adresse muss mit https:// beginnen, z. B. https://box.local. / Address must start with https://.`);
  }
  const loopbackHttp = profile.allowLoopbackHttp === true && url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !loopbackHttp) {
    const loopbackHint = profile.allowLoopbackHttp === true
      ? ' http:// gilt nur für localhost, 127.0.0.1 und [::1]. / http:// is only accepted for localhost, 127.0.0.1 and [::1].'
      : '';
    throw new Error(`Nur https:// ist erlaubt, z. B. https://box.local. / Only https:// is allowed.${loopbackHint}`);
  }
  if (url.username || url.password) {
    throw new Error(profile.texts.credentialsInAddress);
  }
  if (url.pathname !== '/' || url.search || url.hash || /[?#]/.test(text)) {
    throw new Error(`Nur die Basisadresse ohne Pfad oder Query angeben, z. B. https://box.local; ${profile.path} hängt die Brücke selbst an. / Base address only, no path or query.`);
  }
  return `${url.origin}${endpointPath(view)}`;
}

export function authHeaders(token) {
  if (typeof token !== 'string' || token.trim() === '' || /[\r\n]/.test(token)) {
    throw new Error(profile.texts.tokenInvalid);
  }
  if (/[^\u0000-\u00ff]/.test(token)) {
    throw new Error(profile.texts.tokenLatin1);
  }
  if (/^Bearer\s/i.test(token.trim())) {
    throw new Error(profile.texts.tokenBearer);
  }
  return { Authorization: `Bearer ${token.trim()}` };
}

export function redact(text, secret) {
  if (!secret) return text;
  return String(text).split(secret).join('***');
}

// K1: Die Brücke folgt keiner Umleitung; sonst ginge der Token an eine
// Adresse, die der Mensch nicht eingetragen hat.
export function noRedirectFetch(url, init, baseFetch = fetch) {
  return baseFetch(url, { ...init, redirect: 'error' });
}

const TLS_CODES = new Set([
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'CERT_UNTRUSTED',
  'CERT_SIGNATURE_FAILURE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
]);

function causes(err) {
  const chain = [];
  for (let e = err; e && chain.length < 10; e = e.cause) chain.push(e);
  return chain;
}

function certMessage(code, { caFile }) {
  if (code === 'ERR_TLS_CERT_ALTNAME_INVALID') {
    return 'Das Zertifikat der Anlage gilt nicht für diesen Hostnamen. Tragen Sie die Adresse so ein, wie sie im Zertifikat steht. / Certificate does not match the host name.';
  }
  if (caFile) {
    return `Das Zertifikat der Anlage passt nicht zur hinterlegten CA-Datei ${caFile}. Hinterlegen Sie die Wurzel-CA dieser Anlage (bei Caddy mit tls internal: root.crt der lokalen CA). / Certificate does not match the configured CA file.`;
  }
  return 'Das Zertifikat der Anlage stammt nicht von einer bekannten CA. Hinterlegen Sie die Wurzel-CA der Anlage als CA-Datei (bei Caddy mit tls internal: root.crt der lokalen CA). / Certificate not trusted; configure the CA file.';
}

export function describeError(err, ctx = {}) {
  const chain = causes(err);
  const status = chain.find((e) => e instanceof StreamableHTTPError)?.code;
  if (status === 401) {
    return profile.texts.unauthorized;
  }
  if (status === 404) {
    const named = profile.texts.notFoundView;
    return ctx.view && named ? named.replaceAll('{view}', () => ctx.view) : profile.texts.notFound;
  }
  const tls = chain.find((e) => TLS_CODES.has(e.code));
  if (tls) return certMessage(tls.code, ctx);
  if (chain.some((e) => /redirect/i.test(e.message ?? ''))) {
    return 'Die Anlage antwortet mit einer Umleitung; die Brücke folgt keiner Umleitung. Tragen Sie die Adresse ein, unter der die Anlage direkt antwortet. / The bridge does not follow redirects.';
  }
  const detail = chain.map((e) => [e.code, e.message].filter((v) => v !== undefined && v !== '').join(': ')).filter(Boolean).join(' / ');
  return redact(`Verbindung zur Anlage fehlgeschlagen: ${detail} / Connection to the installation failed.`, ctx.token);
}
