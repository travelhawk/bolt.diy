/*
 * German translations. Key = exact English source text passed to `t()`.
 * Missing keys fall back to English. Keep entries grouped by area.
 */
export const de: Record<string, string> = {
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
};
