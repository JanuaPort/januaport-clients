// Profil dieses Bundles: nur Daten, keine Logik. Brücke und Start (bridge.js,
// index.js) sind in beiden Bundles byte-gleich und lesen alles
// Bundle-Spezifische hier. test/profile-guard.test.js weist in dieser Datei
// jeden Ausdruck ab, der etwas ausführt (SEC-Auflage L3, JanuaPort/januaport#1609).
export const profile = {
  logPrefix: 'januaport',
  path: '/mcp',
  viewPathPrefix: '/mcp/v/',
  // L1: http nur für localhost, 127.0.0.1 und [::1]; der Kern vergleicht den
  // normalisierten Hostnamen exakt.
  allowLoopbackHttp: true,
  env: {
    address: 'JNPT_MCP_ADDRESS',
    token: 'JNPT_MCP_TOKEN',
    view: 'JNPT_MCP_VIEW',
  },
  texts: {
    credentialsInAddress: 'Keine Zugangsdaten in der Adresse; der Token gehört in sein eigenes Feld. / No credentials in the address.',
    tokenInvalid: 'Token fehlt oder ist ungültig. / Token missing or invalid.',
    tokenLatin1: 'Token enthält Zeichen außerhalb von Latin-1. Kopieren Sie nur den ausgegebenen Token. / Token contains characters outside Latin-1; copy only the issued token.',
    tokenBearer: 'Token ohne „Bearer " eintragen. / Enter the token without the "Bearer " prefix.',
    unauthorized: 'Token falsch, abgelaufen oder widerrufen. Neu ausstellen: Admin-GUI → Tokens oder jnpt token create --label claude-desktop-<name> --expires 720h. / Token wrong, expired or revoked.',
    notFound: 'Die Anlage antwortet mit 404: falscher Pfad oder falsche Adresse. Tragen Sie nur die Basisadresse ein, ohne /mcp. / Not found (404): wrong path or address.',
    notFoundView: 'Keine Sicht „{view}“ oder falscher Pfad (404). Sichtnamen prüfen oder das Feld leer lassen. / No view "{view}" or wrong path (404).',
    viewInvalid: 'Sicht ungültig: erlaubt sind Kleinbuchstaben, Ziffern, Bindestrich und Unterstrich, höchstens 63 Zeichen, am Anfang nur Buchstabe oder Ziffer. Nur den Namen eintragen, keine Adresse; leer lassen für alle Werkzeuge. / Invalid view name: lower case letters, digits, hyphen and underscore only.',
  },
};
