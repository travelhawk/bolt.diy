# Code-Raum lokal betreiben (Backup)

Der normale Weg ist ein eigener Server, siehe [BETRIEB.md](./BETRIEB.md). Diese Anleitung ist das Backup: Code-Raum läuft auf einem Laptop mit Docker, z. B. wenn der Server ausfällt.

Ein Funktionieren in jedem WLAN ist nicht garantiert. Teste den Aufbau vor dem Termin vor Ort.

## Warum HTTPS mit gültigem Zertifikat nötig ist

Die Vorschau läuft im Browser über die WebContainer-API. Die braucht einen "sicheren Kontext" mit Service Worker und Cross-Origin-Isolation. Das heißt:

- **Selbst signierte Zertifikate reichen nicht.** Auch wenn man die Warnung wegklickt, startet der Browser keinen Service Worker. Die Vorschau bleibt leer. Eine eigene Zertifizierungsstelle auf jedem Gerät zu installieren ist im Kurs nicht machbar.
- **Plain HTTP über die LAN-IP** (z. B. `http://192.168.1.20:5173`) geht ebenfalls nicht.
- `http://localhost` geht, aber nur auf dem Laptop selbst.

Darum gibt es zwei Wege mit echtem Zertifikat:

| Weg | Wann | Braucht |
| --- | --- | --- |
| A. Tunnel (z. B. Tailscale Funnel) | Einfachster Weg, Internet vorhanden | Konto beim Tunnel-Anbieter |
| B. Eigene Domain + DNS-01 | Alle Geräte im selben Netz, Tunnel nicht gewünscht | Domain bei einem DNS-Anbieter mit API |

Für beide Wege brauchen Laptop und Teilnehmende Internet. Die KI läuft weiter über das Gateway.

## Vorbereitung (beide Wege)

1. Docker Desktop (Windows, macOS) oder Docker Engine (Linux) installieren.
2. Code holen und `.env` anlegen, wie in [BETRIEB.md, Schritt 2](./BETRIEB.md#2-code-holen-und-konfigurieren).
3. Laptop am Netzteil lassen und Ruhezustand abschalten. Schläft der Laptop, ist der Raum weg.

Die Daten liegen auch lokal im Volume `coderaum-data`. Backup und Restore gehen wie in [BETRIEB.md](./BETRIEB.md#backup-und-restore).

## Weg A: Tunnel (Tailscale Funnel)

Der Tunnel gibt dem Laptop eine öffentliche HTTPS-Adresse wie `https://laptop.tailnet-name.ts.net`. Die Geräte der Teilnehmenden gehen über das Internet dorthin. WLAN-Client-Isolation stört dabei nicht.

Andere Tunnel ohne Cloudflare gehen ähnlich, wenn sie HTTPS mit gültigem Zertifikat liefern und Streaming-Antworten nicht puffern.

1. [Tailscale](https://tailscale.com/download) auf dem Laptop installieren und anmelden.
2. In der Tailscale-Verwaltung HTTPS-Zertifikate und Funnel für den Laptop erlauben. Der erste `tailscale funnel`-Aufruf zeigt dafür einen Link.
3. In `.env` setzen (Adresse aus `tailscale status` bzw. aus der Ausgabe von Schritt 5):

   ```sh
   PUBLIC_URL=https://laptop.tailnet-name.ts.net
   ```

4. App starten (ohne Caddy, die App hört nur auf `127.0.0.1:5173`):

   ```sh
   docker compose -f docker-compose.yaml -f deploy/local/compose.tunnel.yaml up -d --build
   ```

5. Tunnel öffnen:

   ```sh
   tailscale funnel --bg 5173
   ```

6. Prüfen: `https://laptop.tailnet-name.ts.net/api/health` zeigt `"status":"healthy"`.

Beenden: `tailscale funnel reset` und `docker compose -f docker-compose.yaml -f deploy/local/compose.tunnel.yaml down`.

Grenzen: Funnel hat eine begrenzte Bandbreite. Die App-Dateien (einige MB pro Gerät) laufen durch den Tunnel. npm-Pakete für die Vorschau lädt jeder Browser direkt aus dem Internet.

## Weg B: Eigene Domain mit DNS-01

Caddy holt ein Let's-Encrypt-Zertifikat über die DNS-API deines Domain-Anbieters. Der Laptop muss dafür nicht aus dem Internet erreichbar sein. Die Teilnehmenden verbinden sich direkt im lokalen Netz mit dem Laptop.

Beispiel mit Hetzner DNS. Andere Anbieter: passendes Modul aus <https://github.com/caddy-dns> wählen (z. B. deSEC, INWX).

1. Feste IP für den Laptop im Router einrichten (DHCP-Reservierung), z. B. `192.168.1.20`.
2. Beim DNS-Anbieter einen A-Eintrag anlegen: `kurs.example.org` → `192.168.1.20`.
3. Beim DNS-Anbieter einen API-Token erstellen.
4. In `.env` setzen:

   ```sh
   DOMAIN=kurs.example.org
   DNS_PROVIDER=hetzner
   DNS_API_TOKEN=<API-Token>
   # anderer Anbieter, z. B.:
   # DNS_MODULE=github.com/caddy-dns/desec
   # DNS_PROVIDER=desec
   ```

5. Starten:

   ```sh
   docker compose -f docker-compose.yaml -f deploy/local/compose.dns01.yaml up -d --build
   ```

6. Firewall des Laptops: eingehend TCP 443 und 80 erlauben (Windows fragt beim ersten Start von Docker Desktop, sonst in den Firewall-Einstellungen).
7. Prüfen: `docker compose logs caddy` meldet ein Zertifikat. `https://kurs.example.org/api/health` zeigt `"status":"healthy"`.

Hinweise:

- Manche Router blockieren öffentliche Namen, die auf private IPs zeigen (DNS-Rebind-Schutz). Bei einer FRITZ!Box: unter Heimnetz → Netzwerk → Netzwerkeinstellungen die Domain beim DNS-Rebind-Schutz als Ausnahme eintragen.
- Der Laptop verwendet für sich selbst ebenfalls `https://kurs.example.org`.

## Bekannte Grenzen

- **WLAN-Client-Isolation:** Gäste- und Schul-WLANs verbieten oft, dass Geräte sich gegenseitig erreichen. Dann geht Weg B nicht. Lösung: Weg A, ein eigener Router oder ein Hotspot, der Geräte untereinander erlaubt.
- **Selbst signierte Zertifikate** funktionieren nicht (siehe oben).
- **Firewall** des Laptops oder des Netzes kann Port 443 blockieren.
- **Ruhezustand oder Akku leer** beendet den Raum für alle.
- **Firefox und Safari** unterstützen WebContainer nur eingeschränkt. Chrome oder Edge nutzen.

## Ein zweites Gerät beitreten lassen

1. Auf dem Laptop `/admin` öffnen (Weg A: `https://laptop.tailnet-name.ts.net/admin`, Weg B: `https://kurs.example.org/admin`), anmelden und einen Raum anlegen.
2. Auf dem zweiten Gerät (Weg B: im selben WLAN) den QR-Code scannen oder den Link öffnen.
3. Prüfen: Die Adressleiste zeigt ein Schloss ohne Warnung.
4. Passwort und Namen eingeben, einen ersten Prompt senden.
5. Die Vorschau muss starten. Bleibt sie leer: Zertifikat prüfen, Chrome oder Edge nutzen, bei Weg B die Client-Isolation prüfen.
