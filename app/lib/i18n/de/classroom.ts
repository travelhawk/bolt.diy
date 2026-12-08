/*
 * German translations. Key = exact English source text passed to `t()`.
 * Missing keys fall back to English. Keep entries grouped by area.
 */
export const deClassroom: Record<string, string> = {
  // Classroom: model rejected the request (e.g. tool schema too complex)
  'This model cannot handle the request. Please choose another model or ask the leader.':
    'Dieses Modell kann die Anfrage nicht verarbeiten. Bitte wähl ein anderes Modell oder frag die Leitung.',
  'Model cannot handle this': 'Modell passt nicht',

  // Classroom: server errors and validation
  'Wrong password. Please check it and try again.': 'Passwort falsch. Bitte prüf es und versuch es noch einmal.',
  'Wrong admin password. Please try again.': 'Admin-Passwort falsch. Bitte versuch es noch einmal.',
  'This room is closed. Ask the leader for a new link.':
    'Der Raum ist geschlossen. Frag die Leitung nach einem neuen Link.',
  'Room not found. Please check the link.': 'Raum nicht gefunden. Bitte prüf den Link.',
  'Room not found.': 'Raum nicht gefunden.',
  'Please enter a name with 1 to 40 characters.': 'Bitte gib einen Namen mit 1 bis 40 Zeichen ein.',
  'This name is reserved. Please choose another name.': 'Dieser Name ist reserviert. Bitte wähl einen anderen Namen.',
  'Too many failed attempts. Please wait {minutes} min and try again.':
    'Zu viele Fehlversuche. Bitte warte {minutes} Min. und versuch es dann noch einmal.',
  'Please join a room first.': 'Bitte tritt zuerst einem Raum bei.',
  'Please sign in as admin.': 'Bitte melde dich als Admin an.',
  'Admin login is disabled. Set ADMIN_PASSWORD on the server.':
    'Der Admin-Login ist deaktiviert. Setz ADMIN_PASSWORD auf dem Server.',
  'Your budget is used up.': 'Dein Budget ist aufgebraucht.',
  'The room budget is used up. Please tell the leader.':
    'Das Budget des Raums ist aufgebraucht. Sag der Leitung Bescheid.',
  'The monthly budget is used up. Please tell the leader.':
    'Das Monatsbudget ist aufgebraucht. Sag der Leitung Bescheid.',

  // Classroom: AI path
  'The AI is not reachable right now. Please try again in a moment.':
    'Die KI ist gerade nicht erreichbar. Bitte versuch es gleich noch einmal.',
  'This model is not enabled in your room. Please choose another model.':
    'Dieses Modell ist in deinem Raum nicht freigegeben. Bitte wähl ein anderes Modell.',
  'The chat is too long for this model. Please start a new chat.':
    'Der Chat ist zu lang für dieses Modell. Bitte starte einen neuen Chat.',
  'Too many requests. Please wait {seconds} s and try again.':
    'Zu viele Anfragen. Bitte warte {seconds} Sek. und versuch es dann noch einmal.',
  'The project is too large to share (max. {size}). Remove large files and try again.':
    'Das Projekt ist zu groß zum Teilen (max. {size}). Entferne große Dateien und versuch es noch einmal.',
  'Shared project not found.': 'Geteiltes Projekt nicht gefunden.',
  'Sharing is only possible while the room is open.': 'Teilen geht nur, solange der Raum offen ist.',
  'Something went wrong. Please try again.': 'Etwas ist schiefgelaufen. Bitte versuch es noch einmal.',
  'The request is invalid. Please reload the page and try again.':
    'Die Anfrage ist ungültig. Bitte lade die Seite neu und versuch es noch einmal.',
  'The request is too large.': 'Die Anfrage ist zu groß.',
  'The model list is not available right now. Check the AI settings on the server and try again.':
    'Die Modellliste ist gerade nicht erreichbar. Prüf die KI-Einstellungen auf dem Server und versuch es noch einmal.',
  'Please enter a room name (1 to 80 characters).': 'Bitte gib einen Raumnamen ein (1 bis 80 Zeichen).',
  'The leader name may have at most 80 characters.': 'Der Name der Leitung darf höchstens 80 Zeichen haben.',
  'The total budget must be greater than 0.': 'Das Gesamtbudget muss größer als 0 sein.',
  'The budget per person must be greater than 0.': 'Das Budget pro Person muss größer als 0 sein.',
  'The budget per person must not exceed the total budget.':
    'Das Budget pro Person darf nicht größer als das Gesamtbudget sein.',
  'Please choose 1 to 3 models.': 'Bitte wähl 1 bis 3 Modelle aus.',
  'The model {model} is not available. Please choose a model from the list.':
    'Das Modell {model} ist nicht verfügbar. Bitte wähl ein Modell aus der Liste.',
  'Each model may only be chosen once.': 'Jedes Modell darf nur einmal vorkommen.',
  'Model names and descriptions may have at most 80 characters.':
    'Name und Beschreibung eines Modells dürfen höchstens 80 Zeichen haben.',
  'The default model must be one of the chosen models.': 'Das Standardmodell muss eines der gewählten Modelle sein.',
  'Please choose an end date in the future.': 'Bitte wähl ein Enddatum in der Zukunft.',
  'The password must have 4 to 64 characters.': 'Das Passwort muss 4 bis 64 Zeichen haben.',
  'Please enter a title with at most 120 characters.': 'Bitte gib einen Titel mit höchstens 120 Zeichen ein.',
  'The project contains invalid files. Please reload the page and try again.':
    'Das Projekt enthält ungültige Dateien. Bitte lade die Seite neu und versuch es noch einmal.',
  'The project has no files to share.': 'Das Projekt hat keine Dateien zum Teilen.',
  'Untitled project': 'Projekt ohne Titel',
  '{name} (copy)': '{name} (Kopie)',

  // Classroom: participant pages (join, start)
  'Join room': 'Raum beitreten',
  Password: 'Passwort',
  'Your name': 'Dein Name',
  'e.g. kiwi-7-mond': 'z. B. kiwi-7-mond',
  'Use the same name next time to keep your budget.':
    'Nimm beim nächsten Mal denselben Namen, dann bleibt dein Budget.',
  Join: 'Beitreten',
  'Joining…': 'Trete bei …',
  'Opening editor…': 'Editor wird geöffnet …',
  'Please enter the room password.': 'Bitte gib das Passwort des Raums ein.',
  'Too many failed attempts. Please wait a few minutes and try again.':
    'Zu viele Fehlversuche. Bitte warte ein paar Minuten und versuch es dann noch einmal.',
  'No connection to the server. Please check your internet connection and try again.':
    'Keine Verbindung zum Server. Bitte prüf deine Internetverbindung und versuch es noch einmal.',
  'Room not found': 'Raum nicht gefunden',
  'Please check the link or scan the QR code again.': 'Bitte prüf den Link oder scanne den QR-Code noch einmal.',
  'Something went wrong': 'Etwas ist schiefgelaufen',
  'Please reload the page in a moment.': 'Bitte lade die Seite gleich noch einmal.',
  'You are already in this room as {name}.': 'Du bist schon in diesem Raum als {name}.',
  'Continue to the editor': 'Weiter zum Editor',
  '{app} works best in current Chrome or Edge. In this browser the preview may not work.':
    '{app} läuft am besten in aktuellem Chrome oder Edge. In diesem Browser klappt die Vorschau vielleicht nicht.',
  'This browser cannot run the live preview. Please use current Chrome or Edge on a laptop or tablet.':
    'Dieser Browser kann die Vorschau nicht ausführen. Bitte nutz aktuelles Chrome oder Edge auf Laptop oder Tablet.',
  'Welcome to {app}': 'Willkommen bei {app}',
  'Start a blank app | {product}': 'Leere App starten | {product}',
  'Please join with the link or QR code of your room.': 'Bitte tritt über den Link oder QR-Code deines Raums bei.',
  'Leader login': 'Login für die Leitung',

  // Classroom: editor (header, budget, chat)
  'Remaining budget': 'Restbudget',
  '{remaining} of {limit} left': '{remaining} von {limit} übrig',
  'Your budget is almost used up.': 'Dein Budget ist fast aufgebraucht.',
  'You can keep editing your project.': 'Dein Projekt kannst du weiter bearbeiten.',
  'Room closed': 'Raum geschlossen',
  Leave: 'Verlassen',
  'Leave room': 'Raum verlassen',
  'Could not leave the room. Please try again.': 'Verlassen hat nicht geklappt. Bitte versuch es noch einmal.',
  'This room is closed. The AI is off, but you can keep editing and download your project.':
    'Der Raum ist geschlossen. Die KI ist aus, aber du kannst dein Projekt weiter bearbeiten und herunterladen.',
  'Budget used up': 'Budget aufgebraucht',
  'Session ended': 'Sitzung beendet',
  'Please join the room again with the link or QR code. Your projects stay in this browser.':
    'Bitte tritt dem Raum über den Link oder QR-Code neu bei. Deine Projekte bleiben in diesem Browser.',
  'Join again': 'Neu beitreten',
  'Too many requests': 'Zu viele Anfragen',
  'Too many requests. Please wait a moment and try again.':
    'Zu viele Anfragen. Bitte warte kurz und versuch es dann noch einmal.',
  'Model not available': 'Modell nicht verfügbar',
  'This model is not available in your room. Please choose another model.':
    'Dieses Modell ist in deinem Raum nicht freigegeben. Bitte wähl ein anderes Modell.',
  'AI not available': 'KI nicht erreichbar',
  'Request failed': 'Anfrage fehlgeschlagen',
  'Could not improve the prompt. Please try again.':
    'Der Prompt konnte nicht verbessert werden. Bitte versuch es noch einmal.',
  'An error occurred while processing your request.': 'Bei deiner Anfrage ist ein Fehler aufgetreten.',
  'Authentication failed with {provider}. Please check your API key.':
    'Anmeldung bei {provider} fehlgeschlagen. Bitte prüf deinen API-Key.',
  'Rate limit exceeded for {provider}. Please wait before retrying.':
    'Zu viele Anfragen an {provider}. Bitte warte kurz und versuch es dann noch einmal.',
  'Quota exceeded for {provider}. Please check your account limits.':
    'Kontingent bei {provider} aufgebraucht. Bitte prüf die Limits deines Kontos.',
  'Error details:': 'Fehlerdetails:',
  Dismiss: 'Schließen',
  'Build web apps with AI': 'Baue Web-Apps mit KI',
  'Start a new app or import an existing project and ask Bolt for help.':
    'Starte eine neue App oder importiere ein Projekt und lass dir von der KI helfen.',

  // Classroom: share, remix and shared view
  Share: 'Teilen',
  'Share project': 'Projekt teilen',
  'Share publicly': 'Öffentlich teilen',
  'Sharing…': 'Wird geteilt…',
  'Visible to anyone with the link.': 'Wird öffentlich per Link sichtbar.',
  'Code and preview become public. Do not share passwords or personal data.':
    'Code und Vorschau sind dann öffentlich. Teile keine Passwörter oder persönlichen Daten.',
  'Your link is ready. Later changes need a new share.':
    'Dein Link ist fertig. Für spätere Änderungen teilst du einfach neu.',
  'Wait until the AI is done, then share.': 'Warte, bis die KI fertig ist, dann teile.',
  'The project is too large to share. Remove large files and try again.':
    'Das Projekt ist zu groß zum Teilen. Entferne große Dateien und versuch es noch einmal.',
  'Please join the room again to share.': 'Bitte tritt dem Raum neu bei, um zu teilen.',
  'Sharing did not work. Please try again.': 'Teilen hat nicht geklappt. Bitte versuch es noch einmal.',
  'No connection to the server. Check your internet and try again.':
    'Keine Verbindung zum Server. Prüf dein Internet und versuch es noch einmal.',
  Title: 'Titel',
  Cancel: 'Abbrechen',
  Copy: 'Kopieren',
  Copied: 'Kopiert',
  Open: 'Öffnen',
  Done: 'Fertig',
  Close: 'Schließen',
  'Try again': 'Erneut versuchen',
  'Loading project…': 'Projekt wird geladen…',
  'The project could not be loaded.': 'Das Projekt konnte nicht geladen werden.',
  'The project could not be loaded. Please reload the page.':
    'Das Projekt konnte nicht geladen werden. Bitte lade die Seite neu.',
  'The link is wrong or the project was deleted. Ask for a new link.':
    'Der Link ist falsch oder das Projekt wurde gelöscht. Frag nach einem neuen Link.',
  'To the start page': 'Zur Startseite',
  Home: 'Startseite',
  View: 'Ansicht',
  Preview: 'Vorschau',
  'by {name} · {time}': 'von {name} · {time}',
  'Join to remix': 'Beitreten, um zu remixen',
  'Remix of {title}': 'Remix von {title}',
  'Remix of "{title}"': 'Remix von „{title}“',
  'Copied the project "{title}" by {author}. You can now change it.':
    'Projekt „{title}“ von {author} übernommen. Du kannst es jetzt ändern.',
  'Copied the project "{title}". You can now change it.': 'Projekt „{title}“ übernommen. Du kannst es jetzt ändern.',
  'The copy was created but could not be opened. Please try again.':
    'Die Kopie wurde erstellt, ließ sich aber nicht öffnen. Bitte versuch es noch einmal.',
  'Remix did not work. Please try again.': 'Remix hat nicht geklappt. Bitte versuch es noch einmal.',
  'Your browser does not allow saving projects. Turn off private mode and try again.':
    'Dein Browser erlaubt kein Speichern von Projekten. Schalte den privaten Modus aus und versuch es noch einmal.',
  'The ZIP file could not be created. Please try again.':
    'Die ZIP-Datei konnte nicht erstellt werden. Bitte versuch es noch einmal.',
  'Starting the preview…': 'Vorschau wird gestartet…',
  'Installing packages…': 'Pakete werden installiert…',
  'This can take a minute.': 'Das kann eine Minute dauern.',
  'Starting the app…': 'App wird gestartet…',
  'This project has no start command. Look at the code.':
    'Dieses Projekt hat keinen Startbefehl. Schau dir den Code an.',
  'The preview could not start. Reload the page to try again.':
    'Die Vorschau konnte nicht starten. Lade die Seite neu, um es noch einmal zu versuchen.',
  'The preview does not run in this browser. Use a current Chrome or Edge.':
    'Die Vorschau läuft in diesem Browser nicht. Nutze ein aktuelles Chrome oder Edge.',

  // Classroom: admin UI
  '{app} admin': '{app} Admin',
  'Admin sign-in · {app}': 'Admin-Anmeldung · {app}',
  'Rooms · {app} admin': 'Räume · {app} Admin',
  'New room · {app} admin': 'Neuer Raum · {app} Admin',
  'Room · {app} admin': 'Raum · {app} Admin',
  'Projector view · {app}': 'Beamer-Ansicht · {app}',
  'Admin password': 'Admin-Passwort',
  'Please enter the admin password.': 'Bitte gib das Admin-Passwort ein.',
  'Sign in': 'Anmelden',
  'Sign out': 'Abmelden',
  'No connection to the server. Check your network and try again.':
    'Keine Verbindung zum Server. Prüf dein Netzwerk und versuch es noch einmal.',
  'Loading…': 'Wird geladen …',
  Rooms: 'Räume',
  'New room': 'Neuer Raum',
  'All rooms': 'Alle Räume',
  Active: 'Aktiv',
  Closed: 'Geschlossen',
  'Monthly spend {month}': 'Monatsverbrauch {month}',
  'of {limit}': 'von {limit}',
  '{spent} of {limit}': '{spent} von {limit}',
  'Spend in {room}': 'Verbrauch in {room}',
  'The monthly budget is used up. AI requests are blocked in all rooms until next month.':
    'Das Monatsbudget ist aufgebraucht. KI-Anfragen sind bis zum nächsten Monat in allen Räumen gesperrt.',
  'No rooms yet. Create a room for your next session.':
    'Noch keine Räume. Leg einen Raum für deinen nächsten Termin an.',
  '{count} people': '{count} Personen',
  '1 person': '1 Person',
  'until {date}': 'bis {date}',
  'closed {date}': 'geschlossen {date}',
  Room: 'Raum',
  Name: 'Name',
  Leader: 'Leitung',
  Optional: 'Optional',
  'Leave empty to generate one': 'Leer lassen für ein automatisches Passwort',
  'Generated automatically': 'Wird automatisch erzeugt',
  'e.g. Code Night December': 'z. B. Code Night Dezember',
  'End date': 'Enddatum',
  'Budget in $': 'Budget in $',
  'Total budget': 'Gesamtbudget',
  'Budget per person': 'Budget pro Person',
  Models: 'Modelle',
  'Choose 1 to 3 models. Participants only see these.': 'Wähl 1 bis 3 Modelle. Teilnehmende sehen nur diese.',
  'Chosen models': 'Gewählte Modelle',
  'No model chosen yet.': 'Noch kein Modell gewählt.',
  'In {input} · Out {output} per 1M tokens': 'Eingabe {input} · Ausgabe {output} pro 1 Mio. Tokens',
  Default: 'Standard',
  'Remove {model}': '{model} entfernen',
  'Short description for participants': 'Kurze Beschreibung für Teilnehmende',
  'e.g. fast and cheap': 'z. B. schnell und günstig',
  'Loading models…': 'Modelle werden geladen …',
  'Add model': 'Modell hinzufügen',
  'Search models': 'Modelle suchen',
  '3 models chosen. Remove one to swap.': '3 Modelle gewählt. Entferne eines, um zu tauschen.',
  'No model found.': 'Kein Modell gefunden.',
  'Available models': 'Verfügbare Modelle',
  '{count} more. Narrow the search.': '{count} weitere. Grenz die Suche ein.',
  Save: 'Speichern',
  Saved: 'Gespeichert',
  'Create room': 'Raum anlegen',
  'Room created': 'Raum angelegt',
  'Room created, but the password could not be set. Set it again on the room page.':
    'Raum angelegt, aber das Passwort konnte nicht gesetzt werden. Setz es auf der Raumseite noch einmal.',
  'Duplicate room': 'Raum duplizieren',
  Duplicate: 'Duplizieren',
  'Open as leader': 'Als Leitung öffnen',
  'Projector view': 'Beamer-Ansicht',
  Access: 'Zugang',
  Gallery: 'Galerie',
  Usage: 'Verbrauch',
  Settings: 'Einstellungen',
  'More actions': 'Weitere Aktionen',
  'Close room': 'Raum schließen',
  'Close room now?': 'Raum jetzt schließen?',
  'Nobody can join and the AI stops for everyone in this room. Shared links stay visible.':
    'Danach kann niemand mehr beitreten und die KI ist für alle im Raum gesperrt. Geteilte Links bleiben sichtbar.',
  'Delete room': 'Raum löschen',
  'Delete room for good?': 'Raum endgültig löschen?',
  'This removes the room, all participant names, the usage data, all shared projects and all tasks with their images. Shared links then show “not found”. This cannot be undone.':
    'Das entfernt den Raum, alle Teilnehmernamen, die Verbrauchsdaten, alle geteilten Projekte und alle Aufgaben mit ihren Bildern. Geteilte Links zeigen danach „nicht gefunden“. Das lässt sich nicht rückgängig machen.',
  'Room deleted': 'Raum gelöscht',
  Ends: 'Endet',
  'Closed since': 'Geschlossen seit',
  Spend: 'Verbrauch',
  'Per person': 'Pro Person',
  People: 'Personen',
  Shared: 'Geteilt',
  'Closed. Room and data will be deleted on {date}.': 'Geschlossen. Raum und Daten werden am {date} gelöscht.',
  'Scan to join': 'Scannen zum Beitreten',
  'Join link': 'Beitrittslink',
  'Could not copy. Please select the text and copy it by hand.':
    'Kopieren ging nicht. Bitte markier den Text und kopier ihn von Hand.',
  'The password cannot be shown. Generate a new one.': 'Das Passwort kann nicht angezeigt werden. Erzeug ein neues.',
  'New password': 'Neues Passwort',
  Change: 'Ändern',
  'Generate new': 'Neu erzeugen',
  'Generate a new password?': 'Neues Passwort erzeugen?',
  'The old password no longer works for new joins. People already in the room stay in.':
    'Das alte Passwort gilt dann nicht mehr für neue Beitritte. Wer schon im Raum ist, bleibt drin.',
  'Password changed': 'Passwort geändert',
  Requests: 'Anfragen',
  Cost: 'Kosten',
  'Sum of people': 'Summe Personen',
  'Room total': 'Raum gesamt',
  Refresh: 'Aktualisieren',
  'Nobody has joined yet.': 'Noch niemand ist beigetreten.',
  'Shared projects': 'Geteilte Projekte',
  'No shared projects yet. New ones appear here automatically.':
    'Noch keine geteilten Projekte. Neue erscheinen hier automatisch.',
  'Could not refresh. Next try in a few seconds.': 'Aktualisieren fehlgeschlagen. Neuer Versuch in wenigen Sekunden.',
  'Full screen': 'Vollbild',
  'Exit full screen': 'Vollbild beenden',
  'Copy link': 'Link kopieren',
  'Delete {title}': '{title} löschen',
  Delete: 'Löschen',
  'Delete shared project?': 'Geteiltes Projekt löschen?',
  '“{title}” by {author} will be removed. The link then shows “not found”.':
    '„{title}“ von {author} wird entfernt. Der Link zeigt danach „nicht gefunden“.',
  Link: 'Link',
  'This room is closed.': 'Dieser Raum ist geschlossen.',

  // Classroom: abuse limits (shares, git proxy)
  'You have shared a lot in a short time. Please wait {minutes} min and try again.':
    'Du hast in kurzer Zeit viel geteilt. Bitte warte {minutes} Min. und versuch es dann noch einmal.',
  'The storage for shared projects in this room is full (max. {size}). Ask the leader to delete old shares.':
    'Der Speicher für geteilte Projekte in diesem Raum ist voll (max. {size}). Bitte die Leitung, alte geteilte Projekte zu löschen.',
  'Only GitHub and GitLab repositories can be loaded here.':
    'Hier lassen sich nur Repositorys von GitHub und GitLab laden.',

  // Classroom: room tasks (FR-17), server errors
  'Task not found.': 'Aufgabe nicht gefunden.',
  'Image not found.': 'Bild nicht gefunden.',
  'A room can have at most {count} tasks.': 'Ein Raum kann höchstens {count} Aufgaben haben.',
  'A task can have at most {count} images.': 'Eine Aufgabe kann höchstens {count} Bilder haben.',
  'The image is too large (max. 3 MB).': 'Das Bild ist zu groß (max. 3 MB).',
  'Only PNG, JPG or WebP images are allowed.': 'Erlaubt sind nur Bilder im Format PNG, JPG oder WebP.',
  'Please choose an image.': 'Bitte wähl ein Bild aus.',
  'Please enter a title with 1 to 80 characters.': 'Bitte gib einen Titel mit 1 bis 80 Zeichen ein.',
  'Please enter a task text with 1 to 4,000 characters.': 'Bitte gib einen Aufgabentext mit 1 bis 4.000 Zeichen ein.',
  'This model cannot read images. Please choose a model that reads images or remove the images.':
    'Dieses Modell kann keine Bilder lesen. Bitte wähl ein Modell, das Bilder liest, oder entferne die Bilder.',

  // Classroom: room tasks (FR-17), admin
  Tasks: 'Aufgaben',
  Task: 'Aufgabe',
  'Task {number}': 'Aufgabe {number}',
  'Task {number}: {title}': 'Aufgabe {number}: {title}',
  'New task': 'Neue Aufgabe',
  'Edit task': 'Aufgabe bearbeiten',
  'Task text': 'Aufgabentext',
  Images: 'Bilder',
  'Image {number}': 'Bild {number}',
  'Add image': 'Bild hinzufügen',
  'Remove {name}': '{name} entfernen',
  'PNG, JPG or WebP, max. 3 MB each, up to 3': 'PNG, JPG oder WebP, je max. 3 MB, bis zu 3',
  'Released at start': 'Beim Start freigegeben',
  'Visible as soon as people join. Also applies to copies of this room.':
    'Sichtbar, sobald jemand beitritt. Gilt auch für Kopien dieses Raums.',
  'The task is saved, but not all images. Check the images and save again.':
    'Die Aufgabe ist gespeichert, aber nicht alle Bilder. Prüf die Bilder und speichere noch einmal.',
  'Task saved': 'Aufgabe gespeichert',
  'Drafts are only visible to you. Released tasks appear for everyone in the room.':
    'Entwürfe siehst nur du. Freigegebene Aufgaben sehen alle im Raum.',
  'No tasks yet. Prepare them here and release them later.':
    'Noch keine Aufgaben. Bereite sie hier vor und gib sie später frei.',
  Released: 'Freigegeben',
  Draft: 'Entwurf',
  Current: 'Aktuell',
  '{count} shared': '{count} geteilt',
  Release: 'Freigeben',
  'Task released': 'Aufgabe freigegeben',
  'Show as current': 'Als aktuell zeigen',
  Withdraw: 'Zurückziehen',
  'Task withdrawn': 'Aufgabe zurückgezogen',
  Edit: 'Bearbeiten',
  'Delete task?': 'Aufgabe löschen?',
  '“{title}” and its images will be removed. Shared projects for it then count as “Without task”.':
    '„{title}“ und ihre Bilder werden entfernt. Geteilte Projekte dazu gelten danach als „Ohne Aufgabe“.',
  'Task deleted': 'Aufgabe gelöscht',
  'Room created, but not all task images could be copied. Check the tasks.':
    'Raum angelegt, aber nicht alle Aufgabenbilder ließen sich kopieren. Prüf die Aufgaben.',
  '{count} tasks are copied. Only tasks marked “released at start” are released, the others stay drafts.':
    '{count} Aufgaben werden übernommen. Nur Aufgaben mit „Beim Start freigegeben“ sind freigegeben, die anderen bleiben Entwürfe.',
  'After creating the room, prepare tasks in the “Tasks” tab. They stay drafts until you release them.':
    'Nach dem Anlegen bereitest du im Tab „Aufgaben“ die Aufgaben vor. Sie bleiben Entwürfe, bis du sie freigibst.',
  'Current task': 'Aktuelle Aufgabe',
  'Without task': 'Ohne Aufgabe',
  'No shared projects for this filter.': 'Keine geteilten Projekte für diesen Filter.',

  // Classroom: room tasks (FR-17), participants
  'New task: {title}': 'Neue Aufgabe: {title}',
  'Tasks, {count} new': 'Aufgaben, {count} neu',
  'The tasks could not be loaded.': 'Die Aufgaben ließen sich nicht laden.',
  'No tasks yet. New tasks from the leader appear here.':
    'Noch keine Aufgaben. Neue Aufgaben der Leitung erscheinen hier.',
  'Image {number} of {title}': 'Bild {number} zu {title}',
  'Take over into chat': 'In den Chat übernehmen',
  'The selected model cannot read images. Only the text was taken over.':
    'Das gewählte Modell kann keine Bilder lesen. Nur der Text wurde übernommen.',
  'Some task images could not be loaded. The text was taken over.':
    'Einige Aufgabenbilder ließen sich nicht laden. Der Text wurde übernommen.',
  'Task: {title}': 'Aufgabe: {title}',
  'Model cannot read images': 'Modell liest keine Bilder',
  'Message too large': 'Nachricht zu groß',
  'The chat is too large to send, often because of images. Remove images or start a new chat and take over the task again.':
    'Der Chat ist zu groß zum Senden, oft wegen Bildern. Entferne Bilder oder starte einen neuen Chat und übernimm die Aufgabe noch einmal.',

  // Classroom: simple view (FR-18)
  'Show code': 'Code anzeigen',
  'Hide code': 'Code ausblenden',

  // Classroom: start template per task (FR-19)
  'Template not found.': 'Vorlage nicht gefunden.',
  'Start template': 'Startvorlage',
  'Start template: {title}': 'Startvorlage: {title}',
  'No template': 'Keine Vorlage',
  'applied when you save': 'wird beim Speichern übernommen',
  'Remove template': 'Vorlage entfernen',
  'Replace template': 'Vorlage ersetzen',
  'Choose template': 'Vorlage wählen',
  'Shared project as template': 'Geteiltes Projekt als Vorlage',
  'Choose a shared project': 'Geteiltes Projekt wählen',
  'No shared projects yet. Share a project in a room first.':
    'Noch keine geteilten Projekte. Teil zuerst ein Projekt in einem Raum.',
  'The files are copied into the task. Participants start with them and save AI costs.':
    'Die Dateien werden in die Aufgabe kopiert. Teilnehmende starten damit und sparen KI-Kosten.',
  'The task is saved, but not the start template.': 'Die Aufgabe ist gespeichert, aber nicht die Startvorlage.',
  'Room created, but not all start templates could be copied. Check the tasks.':
    'Raum angelegt, aber nicht alle Startvorlagen ließen sich kopieren. Prüf die Aufgaben.',
  'Start with template': 'Mit Vorlage starten',
  'The template could not be loaded. Please try again.':
    'Die Vorlage ließ sich nicht laden. Bitte versuch es noch einmal.',
  'Start template for "{title}"': 'Startvorlage für „{title}“',
  'Loaded the start template "{title}". You can now change it.':
    'Die Startvorlage „{title}“ ist geladen. Du kannst sie jetzt ändern.',

  // Classroom: automatic error fix (FR-20)
  'Fixing automatically in {seconds} s.': 'Wird in {seconds} s automatisch behoben.',
};
