# cmd.diy (bolt.diy Kurs-Edition) — Product Specification

- Version: 1.2 (FR-18 bis FR-20 für Einsteiger ergänzt am 08.12.2026)
- Datum: 2026-12-08
- Status: **Approved for implementation**
- Basis: Fork `travelhawk/bolt.diy`, Branch `feat/self-host-no-cloudflare`. Ein eigenes Repo folgt später.
- Name: "cmd.diy" (festgelegt am 06.12.2026, vorher Arbeitsname "Code-Raum").

## Produktziel und Nutzer

**Problem:** bolt.diy hängt beim Hosting an Cloudflare. Es hat keinen Zugangsschutz und keine Kostenkontrolle. Darum lässt es sich in Workshops nicht einfach an eine Gruppe verteilen.

**Ziel:** Eine selbst gehostete, deutschsprachige KI-Coding-Plattform für Termine mit Gruppen. Die Leitung legt einen Raum an und zeigt einen QR-Code. Die Teilnehmenden kommen mit Passwort und Namen rein, ohne Konto. Sie bauen Web-Projekte mit KI und zeigen ihre Ergebnisse per Link oder auf dem Beamer. Die KI-Kosten bleiben durch Budgets begrenzt.

**Nutzer:**

- **Leitung (Admin):** Kleines Team. Alle teilen sich einen Admin-Zugang. Die Leitung legt Räume an, setzt Budgets und zeigt Ergebnisse.
- **Teilnehmende:** Leute in Workshops, internen Experimenten und Agentic Code Nights. Ihre Erfahrung reicht von Einsteiger bis Entwickler. Sie nutzen Laptop oder Tablet und meist Chrome oder Edge.

**Einsatz:** Nur nicht-kommerziell: kostenlose Workshops, interne Experimente, Agentic Code Nights. Die meisten Termine finden im deutschsprachigen Raum statt.

**Erfolg:**

- Der Beitritt dauert vom Scan des QR-Codes bis zum ersten Prompt unter 2 Minuten.
- Kein Termin überschreitet das gesetzte Budget.
- Die Leitung kann ohne Links einsammeln mehrere Ergebnisse auf dem Beamer zeigen.

## Umfang

### Im Umfang

- Betrieb ohne Cloudflare auf eigenem Server, auf dem aktuellen Stand von upstream bolt.diy
- Docker-Setup mit automatischem HTTPS als Standardweg. Eine Anleitung für den lokalen Betrieb dient als Backup.
- Admin-Bereich mit gemeinsamem Passwort
- Räume mit Lebenszyklus und Duplizieren
- Beitritt per QR-Code oder Link, mit Passwort und Name
- KI nur über den Server. Vercel AI Gateway ist Standard, OpenRouter eine Alternative, Ollama optional.
- Budgets in Dollar: global pro Monat, pro Raum und pro Person
- Auswahl aus 1 bis 3 Modellen, die die Leitung pro Raum freigibt
- Anzeige des Restbudgets
- Teilen per öffentlichem Link, Ansicht nur zum Lesen, Remix
- Raum-Galerie mit Vollbild-Ansicht
- Aufgaben mit Text und Bildern, die die Leitung vorbereitet und im Termin freigibt
- Einfache Ansicht für Teilnehmende, Startvorlagen pro Aufgabe und automatische Fehlerbehebung (FR-18 bis FR-20)
- Verbrauchsübersicht für Admins
- Automatische Löschung nach Frist
- Deutsche Oberfläche und deutsche KI-Antworten als Standard, Englisch als Reserve

### Nicht im Umfang (keine freigegebene Arbeit)

- Echtzeit-Zusammenarbeit mehrerer Personen im selben Projekt
- Eigene Konten für die Leitung, Rollen oder Mandanten
- Eigene API-Keys für Teilnehmende und sichtbare Provider-Einstellungen
- Server-seitige Speicherung der Arbeitsbereiche. Sie bleiben im Browser.
- Wiederverwendbare Dauer-Räume für Workshop-Reihen
- Übersetzung der versteckten Experten-Einstellungen von bolt.diy
- Kommerzielle Nutzung, zum Beispiel bezahlte Schulungen oder Kundenprojekte
- Garantie, dass der lokale Betrieb in jedem WLAN funktioniert
- Musterlösungen, Abgaben mit Bewertung, Timer pro Aufgabe und Abstimmungen
- Visuelles Bearbeiten durch Klick auf ein Element in der Vorschau (zurückgestellt am 08.12.2026)

## Nutzerwege und UX

**Leitung bereitet einen Termin vor**

1. Die Leitung öffnet `/admin` und meldet sich mit dem Admin-Passwort an.
2. Sie legt einen Raum an oder dupliziert einen bestehenden.
3. Sie sieht den QR-Code, den Link und das Passwort.
4. Eine Beamer-Ansicht zeigt den QR-Code und das Passwort groß an.
5. Sie legt Aufgaben im Voraus an. Eine Aufgabe kann schon beim Start freigegeben sein.

**Teilnehmende treten bei**

1. Sie scannen den QR-Code und landen auf der Beitrittsseite des Raums.
2. Sie geben Passwort und Namen ein und kommen in den Editor.
3. Oben sehen sie den Raumnamen, die Modellauswahl und das Restbudget.

**Aufgaben im Termin**

1. Die Leitung gibt eine Aufgabe frei. Sie erscheint bei allen im Raum, ohne Neuladen.
2. Teilnehmende sehen einen kurzen Hinweis "Neue Aufgabe" und die Aufgabe in einer Leiste im Editor. Ihre Arbeit wird nicht unterbrochen.
3. "In den Chat übernehmen" schreibt den Text ins Eingabefeld und hängt die Bilder an. Die Person kann vor dem Senden noch ändern.
4. Die Beamer-Ansicht zeigt die aktuelle Aufgabe neben QR-Code und Passwort.
5. Wer danach teilt, dessen Projekt ist der Aufgabe zugeordnet. Die Leitung filtert die Galerie nach Aufgabe.

**Arbeiten**

- Das Arbeiten läuft wie in bolt.diy: Prompt, Code, Vorschau.
- Ist das Budget fast leer, erscheint ein Hinweis.
- Ist es leer, gibt es eine klare Meldung. Die Projekte bleiben bearbeitbar. Nur die KI ist gesperrt.

**Teilen und Zeigen**

1. Teilnehmende klicken auf "Teilen" und bestätigen den Hinweis "Wird öffentlich per Link sichtbar".
2. Sie bekommen einen Link.
3. Die Leitung öffnet die Galerie und zeigt ein Projekt im Vollbild. Dort sieht man die Vorschau und den Code.

**Remix:** Raum-Mitglieder öffnen einen geteilten Link und klicken auf "Remix". Das Projekt landet als Kopie in ihrem Arbeitsbereich.

**Gerätewechsel:** Ein Projekt zieht über "Teilen" und dann "Remix" um, oder per ZIP-Download.

**UX-Vorgaben**

- Alle neuen Bildschirme haben Zustände für Laden, Leer, Fehler und Erfolg.
- Die Fehlermeldungen sind auf Deutsch und sagen, was zu tun ist. Beispiele: "Passwort falsch", "Raum ist geschlossen", "Dein Budget ist aufgebraucht".
- Beitritt und geteilte Ansicht funktionieren auch auf dem Handy bei 390 px. Für den Editor gilt ein Laptop als Ziel.
- Die neuen Bildschirme passen optisch zur bestehenden bolt.diy-Oberfläche.

## Funktionale Anforderungen

### FR-01 Betrieb ohne Cloudflare (Muss)

Die App läuft als Node-Server in Docker, auf dem aktuellen Stand von upstream `main`. Ein Compose-Setup mit Reverse-Proxy stellt HTTPS über Let's Encrypt automatisch bereit. Die Konfiguration erfolgt nur über Umgebungsvariablen.

- **Gegeben** ein frischer Server mit Docker und eine Domain, **wenn** die Leitung der Anleitung folgt, **dann** ist die App unter `https://<domain>` erreichbar, und die WebContainer-Vorschau läuft in Chrome.
- Für Bau und Betrieb ist kein Cloudflare-Konto, kein Wrangler und kein Pages-Dienst nötig.

### FR-02 Lokaler Betrieb als Backup (Soll)

Eine Anleitung beschreibt, wie dieselbe App im eigenen Netz mit gültigem HTTPS läuft. Wege dafür sind ein Tunnel oder eine eigene Domain mit DNS-Challenge. Die Anleitung nennt die bekannten Grenzen: Client-Isolation im WLAN und dass selbst signierte Zertifikate nicht reichen.

- Ein zweites Gerät im selben Netz kann über die Anleitung beitreten, und die Vorschau läuft.

### FR-03 Admin-Zugang (Muss)

Ein Passwort aus der Server-Konfiguration schützt `/admin`. Die Sitzung bleibt bestehen, bis man sich abmeldet oder sie abläuft. Fehlversuche werden gebremst.

- Ohne gültige Admin-Sitzung liefern alle Admin-Seiten und Admin-APIs eine Ablehnung.
- Nach wiederholten falschen Passwörtern wird der Login zeitweise gesperrt.

### FR-04 Raum anlegen, bearbeiten, duplizieren (Muss)

Ein Raum hat folgende Felder:

- Name
- Leitung als Freitext
- Passwort: wird automatisch erzeugt und lässt sich ändern
- Gesamtbudget in $
- Budget pro Person in $
- 1 bis 3 freigegebene Modelle, aus der Modellliste des Gateways
- Standardmodell
- Enddatum

"Duplizieren" übernimmt alle Felder und die Aufgaben (FR-17), aber nicht Passwort, Link und Daten. Die Aufgaben der Kopie sind Entwürfe, außer denen, die im Original beim Start freigegeben sind. Die Felder werden geprüft: Budgets größer 0, Budget pro Person nicht größer als das Gesamtbudget, mindestens ein Modell, Enddatum in der Zukunft.

- Ein duplizierter Raum hat ein neues Passwort und einen neuen Link. Das alte Passwort öffnet ihn nicht.
- Mehrere Räume können gleichzeitig aktiv sein.

### FR-05 Raum-Lebenszyklus (Muss)

Ein Raum durchläuft diese Status:

- **Aktiv**
- **Geschlossen:** am Enddatum oder per Klick. Ab dann sind kein Beitritt und keine KI-Anfragen mehr möglich. Geteilte Links bleiben sichtbar.
- **Gelöscht:** automatisch 30 Tage nach dem Schließen, oder sofort per Admin nach Bestätigung.

Beim Löschen werden Teilnehmernamen, Verbrauchsdaten, geteilte Projekte und Aufgaben mit ihren Bildern entfernt.

- Ist ein Raum geschlossen, scheitert jeder Beitritt und jede KI-Anfrage mit einer verständlichen Meldung.
- 30 Tage nach dem Schließen liefern geteilte Links "nicht gefunden".

### FR-06 QR-Code und Beamer-Ansicht (Muss)

Jeder Raum hat einen Beitrittslink. Daraus wird ein QR-Code. Eine Vollbild-Ansicht zeigt QR-Code, Link und Passwort lesbar für den Beamer. Ist eine Aufgabe freigegeben, zeigt sie auch die aktuelle Aufgabe (FR-17).

- Ein Scan mit einer Handy-Kamera öffnet die Beitrittsseite des richtigen Raums.

### FR-07 Beitritt (Muss)

Teilnehmende geben Passwort und Namen ein, 1 bis 40 Zeichen. Danach haben sie eine Sitzung im Browser, die einen Reload übersteht. Wer im selben Raum denselben Namen erneut eingibt, übernimmt dieselbe Identität mit demselben Verbrauch. Fehlversuche beim Passwort werden gebremst.

- Mit falschem Passwort gibt es keinen Zugang zum Editor und keine KI.
- Wer "Anna" erneut eingibt, sieht dasselbe Restbudget wie vorher.
- Ein Raum-Passwort öffnet nur seinen eigenen Raum.

### FR-08 KI über den Server (Muss)

Alle KI-Anfragen von Teilnehmenden laufen über den Server. Dazu zählen Chat, "Prompt verbessern" und weitere KI-Funktionen von bolt.diy. Der Server nutzt den Gateway-Key aus der Konfiguration:

- Vercel AI Gateway ist der Standard.
- OpenRouter ist per Konfiguration wählbar.
- Ollama ist optional für Offline-Demos.

Der Key erreicht nie den Browser. Anfragen ohne gültige Raum-Sitzung werden abgelehnt. Erlaubt sind nur die Modelle, die der Raum freigegeben hat.

- Der Gateway-Key steht in keiner Antwort, keinem Bundle und keinem Log, das der Client sieht.
- Eine Anfrage mit einem nicht freigegebenen Modell wird abgelehnt.
- Fällt das Gateway aus, sehen Teilnehmende eine deutsche Fehlermeldung. Es wird kein Budget abgezogen.

### FR-09 Budgets und Limits (Muss)

Gezählt werden die tatsächlichen Kosten pro Anfrage in $, nach Angabe des Gateways. Gibt das Gateway keine Kosten an, wird mit einer konservativen Schätzung aus Token-Preisen gerechnet. Vor jeder Anfrage werden drei Grenzen geprüft:

1. Budget pro Person
2. Gesamtbudget des Raums
3. Globales Monatsbudget aus der Konfiguration

Ist eine Grenze erreicht, wird die Anfrage abgelehnt. Eine laufende Anfrage darf zu Ende laufen. Die Überschreitung ist so auf eine Anfrage pro Person begrenzt.

- Ist das Budget einer Person aufgebraucht, scheitert ihre nächste Anfrage mit "Dein Budget ist aufgebraucht". Andere im Raum arbeiten weiter.
- Ist das Raumbudget aufgebraucht, scheitern die Anfragen aller Personen im Raum.
- Ist das globale Monatsbudget erreicht, scheitern die Anfragen in allen Räumen. Die Admin-Übersicht zeigt das an.
- Parallele Anfragen einer Person überschreiten das Limit höchstens um die Kosten der gleichzeitig laufenden Anfragen.

### FR-10 Modellauswahl und Restbudget (Muss)

Teilnehmende sehen nur die freigegebenen Modelle des Raums, mit einer kurzen Beschreibung wie "schnell und günstig" oder "stark". Das Restbudget erscheint als Balken mit Betrag in $ und wird nach jeder Anfrage aktualisiert. Unter 20 % erscheint ein Hinweis. Provider-Einstellungen, API-Key-Felder und lokale Provider sind für Teilnehmende nicht sichtbar.

- In der Oberfläche für Teilnehmende gibt es keinen Weg, einen eigenen Key einzutragen oder einen anderen Provider zu wählen.

### FR-11 Teilen per Link (Muss)

"Teilen" speichert eine Kopie des aktuellen Projekts auf dem Server, also Dateien und den Titel. Vorher erscheint ein Hinweis zur öffentlichen Sichtbarkeit. Der Link ist nicht erratbar. Jeder mit dem Link sieht das Projekt nur zum Lesen, mit laufender Vorschau und Code-Ansicht. Erneutes Teilen erzeugt einen neuen Stand. Ein geteilter Stand ist unveränderlich. Es gibt eine Größengrenze pro Projekt.

- Ein geteilter Link öffnet sich in einem anderen Browser ohne Beitritt, und die Vorschau läuft.
- Wer den Link sieht, kann das Original nicht ändern.
- Ein zu großes Projekt wird mit einer verständlichen Meldung abgelehnt.

### FR-12 Remix (Muss)

Raum-Mitglieder mit gültiger Sitzung können einen geteilten Stand in ihren Arbeitsbereich kopieren. Ohne Sitzung wird "Remix" nicht angeboten oder führt zum Beitritt.

- Nach dem Remix ist das Projekt im eigenen Arbeitsbereich bearbeitbar. Das Original bleibt unverändert.

### FR-13 Raum-Galerie (Muss)

Die Leitung sieht alle geteilten Projekte eines Raums mit Name der Person, Titel und Zeit. Mit einem Klick öffnet sich ein Projekt im Vollbild. Die Leitung kann einzelne geteilte Projekte löschen. Danach liefert der Link "nicht gefunden".

- Ein neu geteiltes Projekt erscheint ohne manuelles Neuladen spätestens nach 10 Sekunden in der Galerie.
- Die Galerie lässt sich nach Aufgabe filtern, dazu "Ohne Aufgabe" (FR-17).

### FR-14 Verbrauchsübersicht (Muss)

Admins sehen pro Raum den Gesamtverbrauch und den Verbrauch pro Person, jeweils mit Anzahl der Anfragen und Kosten in $. Dazu kommt der globale Monatsverbrauch gegen das Monatsbudget.

- Die Summe der Personen entspricht dem Raumverbrauch.

### FR-15 Deutsche Oberfläche (Muss)

Deutsch ist die Standardsprache. Englisch ist die Reserve für Texte ohne Übersetzung. Übersetzt werden alle Bildschirme, die Teilnehmende und Leitung sehen: Beitritt, Editor und Chat, Modellauswahl, Budget, Teilen, Remix, Galerie, Admin, Fehlermeldungen und Hinweise. Die KI antwortet standardmäßig auf Deutsch, außer der Prompt verlangt etwas anderes. Datums- und Währungsformate folgen `de-DE`. Die versteckten Experten-Einstellungen dürfen Englisch bleiben.

- Ein vollständiger Weg vom Beitritt bis zum Teilen zeigt keinen englischen UI-Text.
- Ein deutscher Prompt ergibt deutsche Erklärtexte der KI.

### FR-16 Bestehende bolt.diy-Funktionen (Muss)

Für Teilnehmende bleiben diese Funktionen erhalten:

- Arbeitsbereiche im Browser
- Chat-Verlauf
- ZIP-Download
- Deploy-Knöpfe für Netlify, Vercel und GitHub mit eigenen Konten

Die Kosten dafür laufen nicht über die Plattform.

### FR-17 Aufgaben (Muss)

Die Leitung legt pro Raum Aufgaben an und gibt sie im Termin frei. Eine Aufgabe hat:

- Titel, 1 bis 80 Zeichen
- Text, 1 bis 4.000 Zeichen, Zeilenumbrüche bleiben erhalten
- 0 bis 3 Bilder: PNG, JPG oder WebP, je höchstens 3 MB
- Status: **Entwurf** (nur die Leitung sieht sie) oder **freigegeben** (alle im Raum sehen sie)
- Option "beim Start freigegeben"

Regeln:

- Ein Raum hat höchstens 20 Aufgaben. Die Reihenfolge ist die Reihenfolge des Anlegens.
- Die Leitung kann Aufgaben jederzeit anlegen, bearbeiten, freigeben, zurückziehen und löschen. Das gilt auch während des Termins. Änderungen an einer freigegebenen Aufgabe sehen alle.
- Die **aktuelle Aufgabe** ist die zuletzt freigegebene, die noch freigegeben ist.
- Nur Raum-Mitglieder mit gültiger Sitzung und die Leitung sehen Aufgaben und Bilder. Geteilte Links zeigen keine Aufgaben.
- Teilnehmende sehen freigegebene Aufgaben in einer Leiste im Editor, die neueste oben. Kommt eine neue dazu, erscheint ein Hinweis "Neue Aufgabe". Die laufende Arbeit wird nicht unterbrochen.
- "In den Chat übernehmen" setzt Titel und Text ins Eingabefeld und hängt die Bilder an. Es wird nichts automatisch gesendet.
- Kann das gewählte Modell keine Bilder lesen, wird nur der Text übernommen, mit einem Hinweis.
- Bilder in Anfragen kosten Tokens und laufen normal über die Budgets aus FR-09.
- **Zuordnung beim Teilen:** Ein geteiltes Projekt wird der Aufgabe zugeordnet, die die Person in diesem Projekt zuletzt übernommen hat. Im Teilen-Dialog ist sie vorausgewählt und lässt sich ändern, auch auf "Ohne Aufgabe".
- Wird eine Aufgabe gelöscht, gelten ihre geteilten Projekte als "Ohne Aufgabe". Beim Zurückziehen bleibt die Zuordnung.

Akzeptanz:

- **Gegeben** ein Raum mit einer Aufgabe "beim Start freigegeben", **wenn** jemand beitritt, **dann** sieht die Person die Aufgabe sofort im Editor.
- **Gegeben** Teilnehmende im Editor, **wenn** die Leitung einen Entwurf freigibt, **dann** sehen alle die Aufgabe spätestens nach 10 Sekunden, ohne Neuladen. Ein Entwurf ist für Teilnehmende nie sichtbar, auch nicht über die API.
- **Gegeben** eine Aufgabe mit 2 Bildern und ein Modell mit Bildern, **wenn** die Person "In den Chat übernehmen" klickt, **dann** stehen Text und beide Bilder im Eingabefeld, und nichts ist gesendet.
- Ein Bild über 3 MB oder in einem anderen Format wird mit einer deutschen Meldung abgelehnt. Das gilt auch, wenn nur die Dateiendung gefälscht ist.
- **Gegeben** eine Person hat Aufgabe 2 übernommen, **wenn** sie teilt, **dann** ist Aufgabe 2 vorausgewählt, und der Galerie-Filter "Aufgabe 2" zeigt das Projekt.
- Die Beamer-Ansicht zeigt die aktuelle Aufgabe mit Bild. Ohne freigegebene Aufgabe zeigt sie nur QR-Code und Passwort.
- Nach dem Löschen eines Raums liefern seine Aufgabenbilder "nicht gefunden".

### FR-18 Einfache Ansicht (Muss)

Ziel: Teilnehmende bauen Apps, ohne Code verstehen zu müssen. Der Code bleibt erreichbar.

- Im Kursraum startet der Editor für Teilnehmende in der **einfachen Ansicht**: Chat und Vorschau. Code-Editor, Änderungen (Diff) und Terminal sind ausgeblendet.
- Ein Knopf "Code anzeigen" im Kopf des Arbeitsbereichs schaltet die volle Ansicht ein, "Code ausblenden" wieder aus. Die Wahl bleibt im Browser gespeichert.
- In der einfachen Ansicht wechselt der Arbeitsbereich nicht zum Code, während die KI schreibt. Er zeigt die Vorschau, sobald sie läuft.
- Download, Teilen, Deploy und alle anderen Funktionen bleiben erreichbar.
- Außerhalb des Kursmodus ändert sich nichts.

Akzeptanz:

- **Gegeben** eine Person tritt zum ersten Mal einem Raum bei, **wenn** die KI ein Projekt erzeugt, **dann** sieht sie Chat und Vorschau, aber keinen Code-Editor und kein Terminal.
- **Gegeben** die einfache Ansicht, **wenn** die Person "Code anzeigen" klickt, **dann** sieht sie Code, Änderungen und Terminal wie in bolt.diy. Nach dem Neuladen bleibt die volle Ansicht.

### FR-19 Startvorlage pro Aufgabe (Muss)

Ziel: Teilnehmende starten eine Aufgabe mit einem fertigen Grundgerüst statt bei null. Das spart KI-Kosten und Fehlversuche.

- Die Leitung kann einer Aufgabe ein geteiltes Projekt als Startvorlage zuordnen. Sie wählt es aus den geteilten Projekten aller Räume. So kann sie eine Vorlage in einem eigenen Vorbereitungsraum bauen und teilen.
- Beim Zuordnen werden die Dateien in die Aufgabe kopiert. Wird das geteilte Projekt später gelöscht oder läuft ab, bleibt die Vorlage erhalten. Die Leitung kann die Vorlage entfernen oder ersetzen.
- Für die Größe gilt dieselbe Grenze wie für ein geteiltes Projekt (FR-11).
- "Duplizieren" eines Raums übernimmt die Vorlagen der Aufgaben.
- Teilnehmende sehen bei einer freigegebenen Aufgabe mit Vorlage den Knopf "Mit Vorlage starten". Er legt einen neuen Arbeitsbereich mit den Dateien an, öffnet ihn und startet die Vorschau. Die Aufgabe gilt als übernommen (FR-17): Titel, Text und Bilder stehen im Eingabefeld, nichts wird gesendet.
- Das Starten mit Vorlage kostet keine KI-Tokens.
- Nur Raum-Mitglieder mit gültiger Sitzung bekommen die Vorlage, und nur für freigegebene Aufgaben. Entwürfe und geteilte Links zeigen keine Vorlage.

Akzeptanz:

- **Gegeben** eine freigegebene Aufgabe mit Vorlage, **wenn** eine Person "Mit Vorlage starten" klickt, **dann** öffnet sich ein neuer Arbeitsbereich mit den Dateien der Vorlage, die Vorschau startet, der Aufgabentext steht im Eingabefeld, und das Budget der Person ist unverändert.
- **Gegeben** eine Aufgabe mit Vorlage, **wenn** die Leitung das geteilte Ursprungsprojekt löscht, **dann** funktioniert "Mit Vorlage starten" weiter.
- Die Vorlage eines Entwurfs liefert für Teilnehmende "nicht gefunden", auch über die API.

### FR-20 Fehler automatisch beheben (Muss)

Ziel: Einsteiger bleiben nicht an Fehlermeldungen hängen, die sie nicht verstehen.

- Im Kursmodus gilt: Zeigt die Vorschau oder das Terminal einen Fehler und die KI antwortet gerade nicht, schickt cmd.diy nach 5 Sekunden die Bitte um Behebung mit der Fehlermeldung an die KI. Ein Hinweis zeigt den Countdown und "Abbrechen".
- Höchstens 2 automatische Versuche hintereinander. Der Zähler beginnt neu, wenn die Person selbst eine Nachricht sendet. Danach erscheint der normale Hinweis mit Knopf.
- Die Anfragen laufen normal über die Budgets (FR-09). Ist das Budget aufgebraucht, wird nichts automatisch gesendet.
- Außerhalb des Kursmodus bleibt der Hinweis wie in bolt.diy, ohne automatisches Senden.

Akzeptanz:

- **Gegeben** eine Vorschau wirft einen Fehler, **wenn** die Person nichts tut, **dann** geht nach 5 Sekunden eine Anfrage mit der Fehlermeldung an die KI.
- **Gegeben** der Countdown läuft, **wenn** die Person "Abbrechen" klickt, **dann** wird nichts gesendet.
- **Gegeben** zwei automatische Versuche ohne eigene Nachricht dazwischen, **wenn** ein dritter Fehler kommt, **dann** wird nichts automatisch gesendet.

## Querschnitts- und nicht-funktionale Anforderungen

- **NFR-01 Sicherheit:** Gateway-Key, Admin-Passwort und Raum-Passwörter liegen nur auf dem Server. Passwörter werden nicht im Klartext gespeichert. Admin- und Raum-APIs prüfen die Sitzung auf dem Server. Login und Beitritt sind gegen Durchprobieren gebremst. Geteilte Projekte laufen in der Vorschau isoliert und haben keinen Zugriff auf Sitzungen der Plattform.
- **NFR-02 Datenschutz:** Es werden nur Name als Freitext, Verbrauch, geteilte Projekte und die Aufgaben der Leitung gespeichert. Es gibt kein Tracking von Teilnehmenden durch die Plattform. Die Löschung erfolgt nach FR-05. Für Prompts gelten die Bedingungen von Gateway und Modellanbieter. Die Betriebsanleitung weist darauf hin. Rechtliche Konformität ist nicht zugesagt, sie wäre gesondert zu prüfen.
- **NFR-03 Kosten:** Keine Konfiguration erlaubt Kosten über dem globalen Monatsbudget, abgesehen von der Toleranz aus FR-09. Der Server selbst läuft auf einem kleinen VPS mit etwa 2 vCPU und 2 bis 4 GB RAM.
- **NFR-04 Last:** 40 gleichzeitige Teilnehmende in einem Raum, plus parallel ein zweiter Raum, laufen ohne Fehler, die vom Server kommen.
- **NFR-05 Zuverlässigkeit:** Räume, Verbrauch und geteilte Projekte überstehen einen Neustart des Containers über ein persistentes Volume. Die Anleitung beschreibt Backup und Restore der Daten.
- **NFR-06 Betrieb:** Die gesamte Konfiguration läuft über Umgebungsvariablen: Gateway-Wahl und Key, Admin-Passwort, Monatsbudget, Domain, Aufbewahrungsfrist. Für Gateway-Fehler, Budget-Sperren und Login-Fehler gibt es ein Server-Log ohne Prompt-Inhalte und ohne Secrets.
- **NFR-07 Upstream:** Neue Funktionen sind so weit wie möglich als eigene Module umgesetzt. Updates von upstream bolt.diy bleiben mergebar. Mehr Aufwand durch die Übersetzung ist akzeptiert.
- **NFR-08 Browser:** Zielbrowser sind aktuelles Chrome und Edge. Firefox und Safari werden unterstützt, soweit WebContainer es erlaubt. Die Beitrittsseite weist bei nicht unterstützten Browsern darauf hin.
- **NFR-09 Lizenz:** Der MIT-Lizenzhinweis von bolt.diy bleibt erhalten.

## Entscheidungen und offene Punkte

**Bestätigte Entscheidungen**

- Jede Person hat einen eigenen Arbeitsbereich. Echtzeit-Zusammenarbeit gibt es nicht.
- Die KI kommt aus der Cloud über ein Gateway. Vercel AI Gateway ist der Standard, OpenRouter eine Alternative. Lokale KI ist nur optional.
- Limits funktionieren nach Variante B: Budget pro Person, Gesamtbudget pro Raum und Beitritt mit Namen.
- Hosting auf eigenem Server ist das Hauptszenario. Lokal ist ein Backup.
- Es gibt einen gemeinsamen Admin-Zugang und ein globales Monatsbudget.
- Teilnehmende wählen aus 1 bis 3 freigegebenen Modellen. Eigene Keys gibt es nicht.
- Geteilte Links sind öffentlich. Vor dem Teilen erscheint ein Hinweis. Die Leitung kann Links löschen.
- Ein Raum gilt für einen Termin. Es gibt "Duplizieren". Daten werden 30 Tage nach dem Schließen gelöscht.
- Die Oberfläche ist Deutsch mit Englisch als Reserve. Der höhere Merge-Aufwand ist akzeptiert.
- Die Arbeit startet im Fork `travelhawk/bolt.diy`.
- Aufgaben (FR-17): vorbereiten und im Termin freigeben, Bilder bis 3 MB, Zuordnung geteilter Projekte zur Aufgabe (bestätigt am 07.12.2026).
- Einsteiger (FR-18 bis FR-20): einfache Ansicht, Startvorlagen aus geteilten Projekten, automatische Fehlerbehebung mit höchstens 2 Versuchen. Visuelles Bearbeiten per Klick ist zurückgestellt (bestätigt am 08.12.2026).

**An den Coding-Agenten delegiert (mit Leitplanken)**

- Speicherung auf dem Server: einfache Datei-Datenbank wie SQLite auf einem Volume. Ein externer Datenbankdienst ist nicht nötig.
- Technik für Sitzung, Passwort-Hashing, Rate-Limiting und i18n
- Reverse-Proxy: Caddy oder gleichwertig mit automatischem HTTPS
- Art der Kostenerfassung pro Anfrage, innerhalb von FR-09
- Größengrenze für geteilte Projekte und Vorschlagswerte für Budgets
- Wie die App erkennt, ob ein Modell Bilder lesen kann. Leitplanke: Eine Anfrage scheitert nie ohne deutsche Meldung.

**Annahmen**

- Die Nutzung bleibt nicht-kommerziell. Damit ist die WebContainer-API ohne Lizenz von StackBlitz nutzbar. Bei bezahlter Nutzung muss das vorher geklärt werden.
- Teilnehmende haben Internet und einen Browser mit WebContainer-Unterstützung.

**Offen, aber kein Blocker**

- Zeitpunkt und Name des eigenen Repos

**Kompatibilität:** Der bestehende Node-Server ohne Cloudflare aus Commit `9994799` bleibt die Grundlage. Beim Aktualisieren auf upstream `main` darf er nicht verloren gehen.
