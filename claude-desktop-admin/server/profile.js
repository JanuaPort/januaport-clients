// Profil dieses Bundles: nur Daten, keine Logik. Brücke und Start (bridge.js,
// index.js) sind in beiden Bundles byte-gleich und lesen alles
// Bundle-Spezifische hier. test/profile-guard.test.js weist in dieser Datei
// jeden Ausdruck ab, der etwas ausführt (SEC-Auflage L3, JanuaPort/januaport#1609).
export const profile = {
  logPrefix: 'januaport-admin',
  path: '/admin/mcp',
  // L1: Das Admin-Bundle bleibt nur https.
  allowLoopbackHttp: false,
  env: {
    address: 'JNPT_ADMIN_ADDRESS',
    token: 'JNPT_ADMIN_TOKEN',
  },
  texts: {
    credentialsInAddress: 'Keine Zugangsdaten in der Adresse; der Admin-Token gehört in sein eigenes Feld. / No credentials in the address.',
    tokenInvalid: 'Admin-Token fehlt oder ist ungültig. / Admin token missing or invalid.',
    tokenLatin1: 'Admin-Token enthält Zeichen außerhalb von Latin-1. Kopieren Sie nur den ausgegebenen Token. / Admin token contains characters outside Latin-1; copy only the issued token.',
    tokenBearer: 'Admin-Token ohne „Bearer " eintragen. / Enter the admin token without the "Bearer " prefix.',
    unauthorized: 'Admin-Token falsch oder abgelaufen (Admin-Tokens haben ein Ablaufdatum). Neuen Token ausstellen: jnpt admin-token create --expires 720h --label <name>. / Admin token wrong or expired.',
    notFound: 'Unter dieser Adresse gibt es keinen Admin-MCP. Ist das die öffentliche Adresse? Dort ist der Admin-MCP absichtlich nicht erreichbar; nehmen Sie die Adresse im lokalen Netz. / No admin MCP at this address.',
  },
};
