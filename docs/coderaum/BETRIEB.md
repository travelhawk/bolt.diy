# Code-Raum betreiben

Diese Anleitung zeigt, wie du Code-Raum auf einem eigenen Server betreibst: mit Docker und automatischem HTTPS. Cloudflare brauchst du dafür nicht.

Für den Betrieb im eigenen Netz ohne Server gibt es [LOKAL.md](./LOKAL.md).

## Was du brauchst

- Einen kleinen VPS mit Linux (z. B. Ubuntu 24.04 oder Debian 12)
  - 2 vCPU, 2 bis 4 GB RAM, etwa 20 GB Speicher
  - Bei 2 GB RAM: 4 GB Swap anlegen. Der Bau des Images braucht viel Speicher.
- Docker Engine mit Compose-Plugin (`docker compose version` muss gehen)
- Eine Domain oder Subdomain, z. B. `coderaum.example.org`
- Offene Ports 80 und 443 (TCP, für HTTP/3 auch UDP 443)
- Einen Schlüssel für das KI-Gateway: Vercel AI Gateway (Standard) oder OpenRouter

Die Arbeitsbereiche und die Vorschau laufen im Browser der Teilnehmenden (WebContainer). Der Server macht nur Anmeldung, KI-Weiterleitung, Budgets und geteilte Projekte. Darum reicht ein kleiner Server auch für 40 Personen.

Swap anlegen (nur wenn nötig):

```sh
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 1. DNS einrichten

Lege beim DNS-Anbieter einen Eintrag für die Domain an:

| Typ  | Name        | Wert                    |
| ---- | ----------- | ----------------------- |
| A    | `coderaum`  | IPv4-Adresse des Servers |
| AAAA | `coderaum`  | IPv6-Adresse (falls vorhanden) |

Prüfen: `dig +short coderaum.example.org` zeigt die Server-IP. Erst danach starten, sonst bekommt Caddy kein Zertifikat.

## 2. Code holen und konfigurieren

Repository und Branch an euren Stand anpassen.

```sh
git clone https://github.com/travelhawk/bolt.diy.git coderaum
cd coderaum
cp .env.example .env
nano .env
```

Mindestens diese Werte in `.env` setzen:

```sh
DOMAIN=coderaum.example.org
ADMIN_PASSWORD=<langes zufälliges Passwort>   # z. B. openssl rand -base64 24
AI_PROVIDER=gateway
AI_GATEWAY_API_KEY=<dein Gateway-Schlüssel>
MONTHLY_BUDGET_USD=50
```

`.env` enthält Schlüssel. Nie committen, nie weitergeben. Rechte einschränken: `chmod 600 .env`.

Alle Variablen stehen in der [Tabelle unten](#umgebungsvariablen).

## 3. Starten

```sh
docker compose up -d --build
```

Der erste Bau dauert einige Minuten. Dann prüfen:

```sh
docker compose ps                     # app-prod: healthy, caddy: running
curl -fsS https://coderaum.example.org/api/health
# {"status":"healthy","db":"ok",...}
```

Es laufen zwei Container:

- `app-prod`: die App (Node.js, Port 5173, nur intern erreichbar)
- `caddy`: Reverse-Proxy mit automatischem HTTPS (Let's Encrypt)

Die Daten (SQLite-Datenbank und `secret.key`) liegen im Docker-Volume `coderaum-data`. Sie bleiben bei Neustart und Update erhalten.

## 4. Erste Anmeldung

1. `https://coderaum.example.org/admin` öffnen.
2. Mit `ADMIN_PASSWORD` anmelden.
3. Nach mehreren falschen Versuchen ist der Login für einige Minuten gesperrt.

Ist `ADMIN_PASSWORD` leer, ist der Admin-Login abgeschaltet.

## 5. Raum anlegen

1. Im Admin-Bereich einen neuen Raum anlegen.
2. Name, Leitung, Budgets, 1 bis 3 Modelle, Standardmodell und Enddatum eintragen. Das Passwort wird erzeugt.
3. Danach siehst du QR-Code, Link und Passwort. Die Beamer-Ansicht zeigt beides groß.
4. Teilnehmende scannen den QR-Code, geben Passwort und Namen ein und landen im Editor.

Tipp: Teste vor dem Termin einmal selbst mit "Raum öffnen als Leitung" und einem zweiten Gerät.

Vorschläge für Budgets: 1 bis 3 $ pro Person für einen Abend, das Raumbudget als Personenbudget mal Personenzahl. Die tatsächlichen Kosten hängen stark vom Modell ab.

**Getestete Modelle (Vercel AI Gateway, Dezember 2026):**

| Modell | Eignung | Kosten pro 1 Mio. Tokens (Ein/Aus) |
|---|---|---|
| `openai/gpt-5-mini` | gut, Standardvorschlag | 0,25 $ / 2 $ |
| `google/gemini-3-flash` | gut, schnell | 0,50 $ / 3 $ |
| `deepseek/deepseek-v4.1-flash` | läuft, günstig | 0,30 $ / 1,20 $ |
| `google/gemini-2.5-flash-lite` | **nicht geeignet** | – |

Gemini 2.5 Flash Lite lehnt die Werkzeug-Beschreibungen von bolt.diy ab ("schema … too many states"). Teilnehmende sehen dann "Modell passt nicht". Prüfe neue Modelle vor einem Termin mit einem kurzen Test-Raum. Eine einzelne Chat-Anfrage kostet je nach Modell etwa 0,001 bis 0,005 $.

Im Modus "Agent" arbeitet die KI in vielen Schritten: Dateien lesen, ändern, Vorschau und Tests prüfen. Jeder Schritt ist eine eigene Anfrage. Im Test brauchte eine einfache Seite mit `openai/gpt-5-mini` 33 Anfragen und kostete etwa 0,14 $. Plane deshalb mindestens 1 $ pro Person ein.

## 6. Update

Vor jedem Update ein [Backup](#backup-und-restore) machen.

```sh
cd coderaum
git pull
docker compose up -d --build
docker image prune -f        # alte Images entfernen
```

Kurz prüfen: `docker compose ps` und `/api/health`.

### Upstream bolt.diy einspielen

Code-Raum ist ein Fork von [bolt.diy](https://github.com/stackblitz-labs/bolt.diy). Neue Funktionen liegen in eigenen Modulen (`app/lib/.server/classroom`, `app/lib/classroom`, `app/components/classroom`, `docs/coderaum`). So bleibt ein Merge meist einfach.

```sh
git remote add upstream https://github.com/stackblitz-labs/bolt.diy.git   # nur einmal
git fetch upstream
git switch -c update-upstream
git merge upstream/main
# Konflikte lösen. Wichtig: scripts/serve.mjs, Dockerfile und docker-compose.yaml
# aus Code-Raum behalten (Betrieb ohne Cloudflare).
pnpm install
pnpm run typecheck
pnpm test
pnpm run build:node
docker build --target bolt-ai-production -t coderaum:test .
```

Erst wenn alles grün ist, mergen und auf dem Server wie oben aktualisieren.

## Backup und Restore

Alle Daten liegen im Volume `coderaum-data`: Datenbank (`coderaum.db`) und `secret.key`. Der Arbeitsbereich der Teilnehmenden liegt im Browser, nicht auf dem Server.

Die App kurz stoppen, damit die Datenbank konsistent ist (etwa 10 Sekunden Pause):

### Backup

```sh
mkdir -p ~/coderaum-backup
docker compose stop app-prod
docker run --rm -v coderaum-data:/data:ro -v ~/coderaum-backup:/backup alpine:3 \
  tar czf /backup/coderaum-$(date +%F-%H%M).tar.gz -C /data .
docker compose start app-prod
ls -lh ~/coderaum-backup
```

Das Backup enthält `secret.key`. Bewahre es so sicher auf wie `.env`. Kopiere es auch weg vom Server, z. B. mit `scp`.

Automatisch jede Nacht um 3 Uhr (mit `crontab -e`, Pfad anpassen):

```cron
0 3 * * * cd /home/USER/coderaum && docker compose stop app-prod && docker run --rm -v coderaum-data:/data:ro -v /home/USER/coderaum-backup:/backup alpine:3 tar czf /backup/coderaum-$(date +\%F).tar.gz -C /data . ; docker compose start app-prod
30 3 * * * find /home/USER/coderaum-backup -name 'coderaum-*.tar.gz' -mtime +30 -delete
```

Backups enthalten Namen, Verbrauch und geteilte Projekte. Die zweite Zeile löscht Backups nach 30 Tagen. Gelöschte Daten liegen so höchstens 30 weitere Tage im Backup. Wähle eine kürzere Frist, wenn das zu lang ist. Bewahre Kopien an anderen Orten nicht länger auf.

### Restore

```sh
docker compose stop app-prod
docker run --rm -v coderaum-data:/data -v ~/coderaum-backup:/backup alpine:3 \
  sh -c 'rm -rf /data/* && tar xzf /backup/coderaum-2026-12-06-0300.tar.gz -C /data && chown -R 1000:1000 /data && chmod 700 /data'
docker compose start app-prod
curl -fsS https://coderaum.example.org/api/health
```

Dateinamen an dein Backup anpassen. Auf einem neuen Server: erst Schritt 1 bis 2, dann `docker compose up -d --build`, dann Restore.

Hinweis: Ohne `secret.key` (und ohne festes `SESSION_SECRET`) sind alle Sitzungen ungültig. Die Raum-Passwörter kann die Leitung dann nicht mehr anzeigen. Sie muss sie im Admin-Bereich neu erzeugen.

## Logs

```sh
docker compose logs -f app-prod      # App
docker compose logs -f caddy         # HTTPS, Zertifikate
```

Ereignisse von Code-Raum beginnen mit `[classroom]`, z. B. `admin_login`, `room_created`, `participant_joined`. Dazu kommen Gateway-Fehler, Budget-Sperren und fehlgeschlagene Logins.

Die Logs enthalten keine Prompts, keine Schlüssel, keine Passwörter und keine Cookies.

Docker begrenzt die Log-Größe nicht von selbst. Für lange Laufzeiten in `/etc/docker/daemon.json` setzen:

```json
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
```

Danach `sudo systemctl restart docker`.

## Umgebungsvariablen

Alle Einstellungen kommen aus `.env`. Nach einer Änderung: `docker compose up -d`.

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `DOMAIN` | `localhost` | Domain für HTTPS (Caddy) |
| `PUBLIC_URL` | `https://$DOMAIN` | Adresse für QR-Codes und Links, Prüfung der Herkunft |
| `ADMIN_PASSWORD` | – | Passwort für `/admin`. Leer = Admin-Login aus |
| `AI_PROVIDER` | `gateway` | `gateway`, `openrouter` oder `ollama` |
| `AI_GATEWAY_API_KEY` | – | Schlüssel für Vercel AI Gateway |
| `AI_GATEWAY_BASE_URL` | SDK-Standard | Andere Gateway-Adresse |
| `OPEN_ROUTER_API_KEY` | – | Schlüssel für OpenRouter |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | Andere OpenRouter-Adresse |
| `OLLAMA_API_BASE_URL` | – | Ollama, z. B. `http://host.docker.internal:11434` |
| `MONTHLY_BUDGET_USD` | `50` | Globales Budget pro Kalendermonat (UTC) in $. `10.50` oder `10,50`. Ein ungültiger Wert sperrt die KI und steht im Log (`config_invalid_number`). |
| `RETENTION_DAYS` | `30` | Tage nach dem Schließen, bis ein Raum gelöscht wird |
| `SHARE_MAX_BYTES` | `10485760` | Max. Größe eines geteilten Projekts (10 MB) |
| `SHARE_ROOM_MAX_BYTES` | `209715200` | Max. Gesamtgröße aller geteilten Projekte eines Raums (200 MB) |
| `FALLBACK_PRICE_INPUT_PER_MTOK` | `15` | Preis-Schätzung Eingabe in $ pro 1 Mio. Tokens |
| `FALLBACK_PRICE_OUTPUT_PER_MTOK` | `75` | Preis-Schätzung Ausgabe in $ pro 1 Mio. Tokens |
| `CLASSROOM_MODE` | `on` | `off` = normales bolt.diy ohne Zugangsschutz |
| `DEFAULT_LOCALE` | `de` | Sprache: `de` oder `en` |
| `SESSION_SECRET` | automatisch | Schlüssel für Cookies und Raum-Passwörter. Leer = zufällig, in `secret.key` gespeichert |
| `DATA_DIR` | `/app/data` (Docker) | Ordner für Datenbank und `secret.key` |
| `TRUST_PROXY` | `1` | Weitergeleitete Header vom Proxy übernehmen. Hinter Caddy auf `1` lassen |
| `VITE_LOG_LEVEL` | `info` | Menge der Server-Logs |

Die Variablen für andere KI-Anbieter aus bolt.diy (z. B. `OPENAI_API_KEY`) gelten nur mit `CLASSROOM_MODE=off`. Im Kursbetrieb leer lassen.

## Sicherheit

- Die App ist nur über Caddy erreichbar. Port 5173 ist nicht nach außen offen. Das ist wichtig: Die App vertraut den Headern ihres Proxys (`TRUST_PROXY=1`). Wäre sie direkt erreichbar, ließen sich die Sperren gegen Durchprobieren umgehen.
- Gib Port 5173 nie in `docker-compose.yaml` frei, solange `TRUST_PROXY=1` gilt.
- Firewall: nur 22, 80 und 443 öffnen, z. B. mit `ufw allow 22,80,443/tcp && ufw allow 443/udp && ufw enable`.
- Die Web-Suche des Agents lädt Seiten über den Server. Im Kursbetrieb prüft die App, dass jede Adresse öffentlich ist. Interne Dienste wie Docker-Container oder der Host sind so nicht erreichbar.
- Die App läuft im Container als normaler Benutzer (`node`), nicht als root.
- Die Sperren für Login und Beitritt liegen im Speicher. Nach einem Neustart beginnen sie neu.

## Datenschutz

- Gespeichert werden: Namen der Teilnehmenden (Freitext), Verbrauch und geteilte Projekte. Kein Tracking durch die Plattform.
- Räume werden `RETENTION_DAYS` Tage nach dem Schließen automatisch gelöscht, mit Namen, Verbrauch und geteilten Projekten. Die Leitung kann einen Raum auch sofort löschen.
- **Prompts und Code-Ausschnitte gehen an das KI-Gateway und den Modellanbieter.** Dort gelten deren Bedingungen (Speicherung, Training, Serverstandort). Prüfe diese vor dem Einsatz und informiere die Teilnehmenden.
- Bitte die Teilnehmenden, keine persönlichen Daten in Prompts oder Projekte zu schreiben. Geteilte Links sind öffentlich.
- Caddy schreibt standardmäßig keine Zugriffslogs. Die App-Logs enthalten keine Prompts.
- **Grenzen gegen Missbrauch:** Gezählt werden nur Fehlversuche. Beitreten: 50 pro Adresse und Raum in 5 Min. (IPv6 pro /64, reicht für eine Klasse hinter einem Schul-Router). Wer darüber liegt, wird für diese Zeit gesperrt, auch mit richtigem Passwort. Admin-Login: 5 pro Adresse in 15 Min., gleiche Regel. Die Grenzen pro Raum (200) und global (30) bremsen nur weitere Fehlversuche. Ein richtiges Passwort von einer anderen Adresse kommt immer rein. Für den Admin-Zugang ein langes, zufälliges `ADMIN_PASSWORD` nutzen. Teilen: 10 pro Person in 10 Min. und `SHARE_ROOM_MAX_BYTES` pro Raum. MCP, Server-Infos und Updates sind im Kursbetrieb abgeschaltet; alle anderen `/api`-Aufrufe brauchen eine Raum- oder Admin-Sitzung.
- Diese Anleitung ist keine Rechtsberatung. Rechtliche Konformität (z. B. DSGVO, Auftragsverarbeitung, Datenschutzhinweise für Teilnehmende) sagt Code-Raum nicht zu. Sie ist für deinen Einsatz gesondert zu prüfen.

## Kosten

- **Server:** ein kleiner VPS (2 vCPU, 2 bis 4 GB RAM).
- **KI:** Gezählt wird der Preis, den das Gateway pro Anfrage meldet. Fehlt er, rechnet Code-Raum mit einer bewusst hohen Schätzung.
- Drei Grenzen: Budget pro Person, pro Raum und global pro Monat (`MONTHLY_BUDGET_USD`). Eine laufende Anfrage darf zu Ende laufen. Das Limit kann also um die Kosten der gerade laufenden Anfragen überschritten werden.
- Setze zusätzlich beim Gateway selbst ein Limit oder lade nur begrenztes Guthaben auf. Das schützt auch bei einem Fehler in der Software.
- Deploys der Teilnehmenden zu Netlify, Vercel oder GitHub laufen über deren eigene Konten. Diese Kosten trägt die Plattform nicht.

## Lizenz

- Code-Raum basiert auf [bolt.diy](https://github.com/stackblitz-labs/bolt.diy) und steht unter der MIT-Lizenz (`LICENSE`). Der Lizenzhinweis muss erhalten bleiben.
- Die Vorschau im Browser nutzt die **WebContainer-API von StackBlitz**. Sie ist für nicht-kommerzielle Nutzung frei. Code-Raum ist nur für nicht-kommerzielle Termine gedacht: kostenlose Workshops, interne Experimente, Code Nights. Für bezahlte Schulungen oder Kundenprojekte vorher die Lizenz mit StackBlitz klären: <https://webcontainers.io/enterprise>.

## Fehlerbehebung

| Problem | Lösung |
| --- | --- |
| Kein Zertifikat, Browser meldet Fehler | DNS prüfen (`dig +short $DOMAIN`), Ports 80/443 offen? `docker compose logs caddy` |
| `app-prod` ist `unhealthy` | `docker compose logs app-prod`. Oft: Datenordner nicht beschreibbar (siehe Restore: `chown -R 1000:1000`) |
| Bau bricht ab (`exit 137`) | Zu wenig RAM. Swap anlegen oder `docker compose build --build-arg NODE_BUILD_MEMORY=3072` |
| Admin-Login meldet "deaktiviert" | `ADMIN_PASSWORD` in `.env` setzen, dann `docker compose up -d` |
| KI antwortet nicht | Schlüssel und `AI_PROVIDER` prüfen. Logs zeigen Gateway-Fehler ohne Inhalte |
| Vorschau startet nicht | Chrome oder Edge nutzen. Die Seite muss über HTTPS mit gültigem Zertifikat laufen |
| QR-Code zeigt falsche Adresse | `PUBLIC_URL` bzw. `DOMAIN` prüfen |
