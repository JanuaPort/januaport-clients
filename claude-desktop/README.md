# JanuaPort für Claude Desktop (MCP-Bundle)

Ein MCP-Bundle (`.mcpb`), mit dem Claude Desktop die **Werkzeuge einer
JanuaPort-Anlage** nutzt, **ohne SSO**: mit einem persönlichen Token. Das Bundle
ist ein kleines lokales Programm auf Ihrem Rechner. Es verbindet Claude Desktop
mit dem Endpunkt `/mcp` der Anlage (oder `/mcp/v/<sicht>` für ein Team oder eine
Sicht). Die Werkzeugliste kommt von der Anlage selbst; das Bundle bringt keine
eigenen Werkzeuge mit.

Das ist der Weg für Claude Desktop **ohne** den Konnektor von claude.ai. Der
Konnektor braucht einen öffentlichen Endpunkt und eine Anmeldung per OAuth
(siehe [`claude-ai/`](../claude-ai/)); dieses Bundle verbindet sich dagegen von
Ihrem Rechner aus, direkt.

**Zwei Bundles, zwei Aufgaben.** Dieses Bundle nutzt die Werkzeuge (`/mcp`). Die
Anlage **verwalten** Sie mit dem Schwesterbundle
[„JanuaPort Admin"](../claude-desktop-admin/README.md) (`/admin/mcp`, nur im
lokalen Netz). Beide haben eine eigene Erweiterungs-ID und eigene Einstellungen
und lassen sich nebeneinander installieren; Tokens sind nicht austauschbar.

**Status:** siehe [unten](#status). Kurz: gebaut und getestet, **noch nicht
belegt**: Es gibt weder ein veröffentlichtes Release noch einen Ein-Klick in
Claude Desktop gegen eine echte Anlage.

## Wie es funktioniert

Claude Desktop startet das Bundle als lokalen Node.js-Prozess. Welche
Node-Laufzeit es dafür tatsächlich verwendet, ist noch nicht belegt; das
Manifest verlangt Node >=20. Eine kleine Brücke reicht jede MCP-Nachricht
unverändert an die Anlage weiter (Streamable HTTP, `Authorization: Bearer
<Token>`) und die Antwort zurück.

- **Token:** Das Feld ist maskiert (`sensitive`). An die Brücke geht der Token
  nur über eine Umgebungsvariable, nie als Kommandozeilen-Argument, denn die
  stehen in der Prozessliste. Ob Claude Desktop ihn im Schlüsselbund des
  Betriebssystems ablegt, ist für dieses Bundle **noch nicht nachgeprüft**.
- **Adresse:** `https://`. Ausnahme: `http://` ist nur für `localhost`,
  `127.0.0.1` und `[::1]` erlaubt, etwa für einen SSH-Tunnel auf Ihrem eigenen
  Rechner. Geprüft wird der normalisierte Hostname, nicht der Rohtext;
  `localhost.`, `localhost.example.org` oder `[::ffff:7f00:1]` zählen nicht.
  Ein verbogener Eintrag für `localhost` in der hosts-Datei setzt lokale
  Administratorrechte voraus und wird nicht abgewehrt. Das Admin-Bundle kennt
  diese Ausnahme nicht, es bleibt nur `https`.
- **Kein Wächter gegen öffentliche Adressen.** `/mcp` darf öffentlich erreichbar
  sein. Den Schutz leisten TLS, der Token und die Rechte des Tokens, nicht die
  Adresse.
- **TLS:** Die Zertifikatsprüfung ist immer an und lässt sich nicht
  ausschalten. Nodes bisherige Standard-CAs gelten; eine interne Wurzel-CA (z. B.
  von Caddy mit `tls internal`) kommt als Datei dazu. Mit
  `NODE_TLS_REJECT_UNAUTHORIZED=0`, einer unlesbaren CA-Datei oder einer Datei
  ohne PEM-Zertifikat startet die Brücke nicht (Exit 2, vor jeder Anfrage).
- **Direkte Verbindung:** Mit `NODE_USE_ENV_PROXY=1` oder `--use-env-proxy` in
  `NODE_OPTIONS` oder den Node-Startargumenten startet die Brücke nicht
  (Exit 2, vor jeder Anfrage). Die Node-Versionsgrenzen für Proxy und
  zusätzliche CAs stehen im
  [Admin-Bundle](../claude-desktop-admin/README.md#node-laufzeit-proxy-und-zusätzliche-cas);
  dieselbe Brücke läuft hier.
- **Keine Umleitung:** Antwortet die Anlage mit einer Umleitung, bricht die
  Brücke ab, statt den Token an eine andere Adresse zu schicken. Das gilt auch
  für `http://` auf Loopback.
- **Kein OAuth, keine Anmeldung per SSO.** Bei einem abgelehnten Token kommt
  eine klare Meldung, kein Anmeldefenster (ein 401 bleibt ein 401), auch wenn
  die Anlage bei aktivem SSO OAuth ankündigt.
- **Logs** gehen nur auf stderr ins MCP-Log von Claude Desktop, nie mit dem
  Token. stdout gehört allein dem JSON-RPC-Strom.

## Sicht: Team oder Sicht, keine Rechtegrenze

Das optionale Feld **Team oder Sicht** legt fest, welchen Ausschnitt der
Werkzeuge Claude sieht: leer lassen für alle Werkzeuge des Tokens, sonst den Namen
eines Teams oder einer Sicht eintragen (z. B. `buchhaltung`). Erlaubt sind
Kleinbuchstaben, Ziffern, Bindestrich und Unterstrich, höchstens 63 Zeichen, am
Anfang nur Buchstabe oder Ziffer. `/`, `?`, `#`, `%`, Großbuchstaben und
ganze Adressen weist die Brücke beim Start ab. Kennt die Anlage die Sicht nicht,
antwortet sie mit 404, noch vor der Anmeldung.

**Die Sicht filtert nur, was der Client sieht, sie ist keine Rechtegrenze.** Die
Grenze sind die Rechte des Tokens. Nehmen Sie deshalb den kleinsten Token, der
reicht: Wer nur eine Teamsicht braucht, nimmt einen Team-Token und keinen
breiteren. Eine Konfiguration gilt für genau einen Pfad; wer `/mcp` und eine
Sicht braucht, nimmt einen Token, der beides darf.

## Voraussetzungen

- Claude Desktop für **Windows** oder **macOS**.
- Die **Basisadresse** der Anlage, `https://`, ohne Pfad, z. B.
  `https://box.local`. Den Pfad `/mcp` hängt die Brücke selbst an.
- Wenn die Anlage ein Zertifikat einer internen CA nutzt: deren **Wurzel-CA als
  PEM-Datei**. Bei Caddy mit `tls internal` liegt sie im Datenverzeichnis von
  Caddy unter `pki/authorities/local/root.crt`. Nur die Wurzel-CA, nicht das
  Serverzertifikat.
- Ein **eigener Tool-Token** für diesen Rechner und diese Person (Abschnitt
  unten).

## Token: einer je Gerät und Person, mit Ablauf

Der Token ist ein eigener Zugang und zählt als Lizenz-Einheit. Er darf, was seine
Rechte erlauben; Deny-by-default gilt, ein Werkzeug ohne Freigabe ist unsichtbar.

- **Ein eigener Token je Gerät und Person.** Nur so lässt sich ein einzelner
  Rechner widerrufen, ohne alle anderen mitzutreffen, und nur so ist im Audit
  erkennbar, von wo ein Aufruf kam. Das Label ist die Identität im Audit.
- **Mit Ablaufdatum**, empfohlen 30 Tage (`--expires 720h`).
- **Der kleinste Token, der reicht** (siehe Sicht oben).
- **Nie denselben Token** für Claude Desktop, Claude Code oder einen anderen
  Zugang verwenden.

Ausstellen: in der Admin-GUI unter Tokens, per Admin-MCP oder auf der Anlage:

```bash
jnpt token create --label claude-desktop-<name> --expires 720h
```

Der Token erscheint genau einmal. Kopieren Sie ihn direkt in das Feld in Claude
Desktop, nicht in eine Datei oder einen Chat. Die Werkzeug-Freigaben vergibt der
Admin am Token; sie wirken beim nächsten Aufruf.

## Schritte

### 1. Bundle laden und prüfen

Laden Sie `januaport-<version>.mcpb` aus den
[Releases](https://github.com/JanuaPort/januaport-clients/releases) dieses
Repositorys (Tag `claude-desktop/vX.Y.Z`). Das Bundle entsteht ausschließlich im
Release-Workflow des Repositorys, nie von Hand. Solange es kein Release gibt,
gibt es nichts zu laden: siehe [Status](#status).

Vergleichen Sie den SHA-256 mit dem in der Release-Notiz:

```powershell
Get-FileHash .\januaport-<version>.mcpb -Algorithm SHA256
```

```bash
shasum -a 256 januaport-<version>.mcpb
```

**Der SHA-256 prüft den Transport, nicht die Herkunft:** Wer das Release ändern
kann, ändert auch die Notiz. Die Herkunft belegt die Attestation (GitHub CLI
nötig):

```bash
gh attestation verify januaport-<version>.mcpb --repo JanuaPort/januaport-clients --source-ref refs/tags/claude-desktop/v<version>
```

`<version>` durch die gewählte Version ersetzen. Der Workflow prüft, dass der
Commit des Tags ein Vorfahr von `origin/main` ist. Das fängt Versehen ab, aber
kein Konto mit Schreibrecht, das den Workflow ändern kann; dagegen schützen nur
der Schutz der Tags und der Schutz von `main` in den Repository-Einstellungen.

Das Bundle ist **nicht signiert**. Wie Claude Desktop damit umgeht (Warnung,
Sperre oder nichts), ist für dieses Bundle noch nicht beobachtet.

### 2. Installieren

Doppelklick auf die `.mcpb`-Datei, oder in Claude Desktop über die Einstellungen
der Erweiterungen installieren. Claude Desktop fragt vier Felder ab:

| Feld | Wert |
|---|---|
| Address of the installation | Basisadresse, z. B. `https://box.local` (ohne Pfad, also ohne `/mcp`) |
| Token | der `jnpt_…`-Wert aus `jnpt token create`, **ohne** „Bearer " |
| Team or view (optional) | Team- oder Sicht-Name, leer = alle Werkzeuge |
| Root CA of the installation (PEM) | die `root.crt` der Anlage; leer lassen bei einem öffentlich vertrauten Zertifikat |

### 3. Ausprobieren

Fragen Sie Claude zum Beispiel: „Rufe das JanuaPort-Werkzeug `ping` auf." Die
Antwort kommt von der Anlage, und im Audit steht ein Eintrag unter dem Label
Ihres Tokens.

### SSH-Tunnel zu einer Anlage ohne öffentliche Adresse

Wer die Anlage nur über SSH erreicht, leitet den Port auf den eigenen Rechner
und trägt `http://localhost:8484` ein:

```bash
ssh -N -L 8484:localhost:8484 <benutzer>@<anlage>
```

Der Tunnel verschlüsselt den Weg zur Anlage; `http://` gilt nur auf der
Schleife Ihres eigenen Rechners. Für alles andere bleibt `https://` Pflicht.

## Fehlermeldungen

Die Brücke antwortet mit einer Meldung auf Deutsch und Englisch. Claude zeigt
sie an, im MCP-Log von Claude Desktop steht sie auch.

| Meldung (Anfang) | Ursache | Was tun |
|---|---|---|
| Nur https:// ist erlaubt / Nur die Basisadresse … | Adresse mit `http://` außerhalb von Loopback, mit Pfad oder Query | Nur `https://host[:port]` eintragen; die Brücke startet sonst nicht |
| Sicht ungültig | Das Sicht-Feld enthält Großbuchstaben, `/`, `%`, eine Adresse o. Ä.; Exit 2 vor jeder Anfrage | Nur den Namen eintragen, oder das Feld leer lassen |
| Start verweigert: NODE_TLS_REJECT_UNAUTHORIZED=0 | Die Umgebung schaltet Nodes Zertifikatsprüfung ab | Variable entfernen; bei interner CA die Wurzel-CA als Datei hinterlegen |
| Start verweigert: Env-Proxy aktiviert | `NODE_USE_ENV_PROXY=1` oder `--use-env-proxy` | Variable und Flag entfernen, Prozess neu starten und Anlage direkt erreichen |
| Token enthält Zeichen außerhalb von Latin-1 / Token ohne „Bearer " eintragen | Kopierfehler oder mitkopiertes Bearer-Präfix | Nur den ausgegebenen Token in das Feld kopieren, ohne Präfix |
| Token falsch, abgelaufen oder widerrufen | Die Anlage antwortet 401 | Neu ausstellen (Admin-GUI → Tokens oder `jnpt token create --label claude-desktop-<name> --expires 720h`) und eintragen |
| Keine Sicht „…“ oder falscher Pfad (404) | Die Sicht gibt es nicht, oder die Adresse stimmt nicht | Sichtnamen prüfen oder das Feld leer lassen |
| Das Zertifikat der Anlage stammt nicht von einer bekannten CA | Interne CA, aber keine CA-Datei eingetragen | Wurzel-CA der Anlage als Datei hinterlegen |
| Das Zertifikat der Anlage passt nicht zur hinterlegten CA-Datei | Falsche Datei, z. B. von einer anderen Anlage | Die `root.crt` genau dieser Anlage hinterlegen |
| CA-Datei … ist nicht lesbar / enthält kein PEM-Zertifikat | Datei verschoben, gelöscht oder keine PEM-Datei; die Brücke startet dann nicht | Datei in den Einstellungen der Erweiterung neu auswählen |
| Die Anlage antwortet mit einer Umleitung | Die Adresse leitet weiter | Die Adresse eintragen, unter der die Anlage direkt antwortet |
| Verbindung zur Anlage fehlgeschlagen: 502: … | Zum Beispiel ein Proxyfehler; die Antwort wird mit geschwärztem Token ausgegeben | Den Antworttext für die Diagnose verwenden |

Einen Rat, die Zertifikatsprüfung abzuschalten, gibt es hier nicht. Die Brücke
kennt keinen solchen Schalter.

## Grenzen

- Nur die Werkzeuge auf `/mcp` und `/mcp/v/<sicht>`. Den Admin-MCP
  (`/admin/mcp`) erreicht dieses Bundle nicht; dafür gibt es
  [`claude-desktop-admin/`](../claude-desktop-admin/).
- Eine Konfiguration je Bundle: ein Token, ein Pfad. Mehrere Anlagen oder
  mehrere Sichten gleichzeitig gibt es nicht.
- Kein Fingerabdruck-Pinning: Die Wurzel-CA-Datei ist die Vertrauensgrenze.
- Keine eigene Signatur, kein Eintrag in einem öffentlichen
  Erweiterungsverzeichnis.
- Der Token liegt auf Ihrem Rechner. Wer diesen Rechner als dieser Benutzer
  bedient, kann ihn benutzen. Deshalb der kurze Ablauf, ein Token je Gerät und
  der kleinste Token, der reicht.
- Schreibende Werkzeuge führt Claude Desktop nach Ihrer Freigabe der
  Werkzeug-Nutzung aus; eine zweite Bestätigung durch die Anlage gibt es nicht.
  Schreibrechte deshalb werkzeug-genau vergeben.

## Status

| Was | Stand |
|---|---|
| Brücke, Manifest, Tests | **Gebaut.** Tabellentests mit `node:test`; die Brücke läuft als eigener Prozess gegen einen lokalen Testserver mit zur Laufzeit erzeugter Test-CA, auf `/mcp` und `/mcp/v/team`, auch über `http://` auf Loopback: Adress- und Sicht-Prüfung, CA-Fälle, Env-Proxy-Einschaltwege, TLS-Abschaltung, ungültige Token, 401, 404, 502 mit geschwärztem Antworttext, Umleitung und sauberes Beenden; Token in keiner Ausgabezeile. Dazu ein Paritätstest, der den Kern byte-genau mit dem Admin-Bundle vergleicht. |
| Veröffentlichtes Release | **Nicht belegt.** Der Release-Workflow ist für dieses Bundle noch nie gelaufen. |
| Gepacktes Bundle gegen eine echte Anlage | **Nicht belegt.** |
| Ein-Klick in Claude Desktop, Windows | **Nicht belegt.** |
| Ein-Klick in Claude Desktop, macOS | **Nicht belegt.** |
| Umgang von Claude Desktop mit dem unsignierten Bundle | **Nicht beobachtet.** |
| Token im Schlüsselbund statt in einer Datei | **Nicht nachgeprüft.** Der Beleg aus dem Admin-Bundle gilt nicht: Dieses Bundle hat eine eigene Erweiterungs-ID und damit eigene Einstellungen. |

## Entwickeln und bauen

Die Tests brauchen Git, Bash und OpenSSL im PATH sowie Zugriff auf die
npm-Registry für die echten Installations- und Pack-Gegenproben. Unter Windows
kann Bash aus Git für Windows verwendet werden. Der Paritätstest liest auch den
Ordner `../claude-desktop-admin/`.

```bash
npm ci --ignore-scripts
npm test                                  # braucht openssl im PATH (Test-CA)
staging="$(mktemp -d)"
cp manifest.json package.json package-lock.json .mcpbignore "$staging/"
cp -R server "$staging/server"
npm ci --prefix "$staging" --omit=dev --ignore-scripts
npm audit --omit=dev --audit-level=moderate
node_modules/.bin/mcpb validate "$staging/manifest.json"
node_modules/.bin/mcpb pack "$staging" januaport-dev.mcpb
```

Die Pack-Befehle sind für Bash (unter Windows z. B. Git Bash). Den temporären
Ordner anschließend entfernen.

**Aufbau:** `server/bridge.js` und `server/index.js` sind **byte-gleich** zum
Admin-Bundle; alles Bundle-Spezifische steht in `server/profile.js` (Pfad,
Sicht-Präfix, Umgebungsnamen, Log-Präfix, Loopback-Schalter, Texte). Das Profil
enthält nur Daten: `test/profile-guard.test.js` weist darin jedes `fetch`,
`process`, `redirect`, `import`, `require` und jede Funktion ab. Wer den Kern
ändert, ändert ihn in beiden Ordnern; `test/parity.test.js` und die CI beider
Bundles (Auslöser über beide Ordner) fangen den Rest.

Einzige Laufzeit-Abhängigkeit ist `@modelcontextprotocol/sdk`, exakt gepinnt wie
im Admin-Bundle. Das Packwerkzeug `@anthropic-ai/mcpb` ist als devDependency exakt
auf 2.1.2 festgelegt; gepackt wird ausschließlich die Kopie mit frischen
Produktionsabhängigkeiten.

Ein Release entsteht über einen annotierten Tag `claude-desktop/vX.Y.Z` (mit
Schrägstrich; das Admin-Bundle nutzt `claude-desktop-admin/vX.Y.Z`). Der
Tag-Commit muss ein Vorfahr von `origin/main` sein, und die Version muss in
`manifest.json`, `package.json` und beiden Wurzeleinträgen von
`package-lock.json` gleich sein. Der Workflow testet, baut nur mit den
Laufzeit-Abhängigkeiten, prüft sie mit `npm audit --omit=dev --audit-level=moderate`,
packt, nennt den SHA-256 im Log und in der Release-Notiz und erzeugt die
Attestation.

Hintergrund: JanuaPort/januaport#1609, Vorgänger JanuaPort/januaport#888.
