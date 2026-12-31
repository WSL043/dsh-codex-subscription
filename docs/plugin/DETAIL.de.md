Melde dich unten unter **Start** bei ChatGPT an und wähle im Eingabefeld ein Codex-Modell. Diese Seite teilt ihre Konfiguration mit **Einstellungen → Codex-Abonnement**.

### Funktionen und Einstellungen

- **Start** — Konten (mit paralleler Kontingentübersicht und optionalem Kontowechsel), Restkontingent, Limits in Credits oder USD, Rücksetzzeit, Prognosen und Kontingent im Eingabefeld.
- **Modelle** — Sichtbare Modelle, Denkaufwand (einschließlich Ultra und Persistent), Geschwindigkeit, Antwortumfang, benutzerdefinierte Anweisungen und native Menüerweiterungen.
- **Web & Tools** — Anbieter für Suche und geordnetes Seitenlesen, ChatGPT-Konnektoren (optional mit festem Konto), Skydive auf Mac und Windows und Ausführung von Teilaufgaben.
- **Erstellen** — Bilder mit Anhängen oder lokalen Referenzen erzeugen und bearbeiten, Viewer-Aktionen (Hintergrund entfernen, Löschmaske, Seitenverhältnis, Bildkommentare) und Skizzenfläche.
- **Telefon & mehr** — Sprachgespräche (einschließlich nativer Linux-Desktop-Anrufe), Fernzugriff über die ChatGPT-App, Verbindungsstatus und Diagnose.

### Kosten und Voraussetzungen

- Codex-Gespräche nutzen dein ChatGPT-Abonnement ohne OpenAI-API-Schlüssel. Suche und geordnetes Seitenlesen haben getrennte Anbieter. Codex nutzt das Abonnement; DeepSeek Search / Fetch API wird nach den jeweiligen API-Regeln abgerechnet; HTTP verwendet den normalen DSH-Seitenabruf.
- Das offizielle Codex-Unteragenten-Backend benötigt seine CLI-Komponente, installiert unter DSH-Plugins und bei Bedarf unter **Web & Tools → Unabhängige Teilaufgaben** vorbereitet. Für Chat, Suche, Bilder und Skydive auf Mac und Windows ist keine zusätzliche Codex-CLI nötig.
- Das Modell kann freigegebene lokale Bilder lesen (sowie natives `.wav`- / `.mp3`- / `.m4a`- / `.ogg`- / `.opus`- / `.webm`-Audio bei unterstützten Modellen). Beim Schließen des Bildbetrachters werden Kommentare gespeichert. **Zur Eingabe hinzufügen** übernimmt Bild, Maske oder Anweisungen in einen Entwurf.
- Prognosen basieren auf gespeichertem Nutzungsverlauf und ändern sich mit dem Nutzungstempo und anderen Geräten. Beta-Optionen müssen aktiviert werden und hängen von Konto und Plattform ab.

[Anleitung](https://github.com/WSL043/dsh-codex-subscription/blob/main/README.de.md) · [Problem melden](https://github.com/WSL043/dsh-codex-subscription/issues)

### Unteraufgaben und Direktverbindung

- Die Aktivitätsansicht zeigt Anzahl, Phase, Dauer, Nutzung und Ergebnisse und erlaubt einzelne Abbrüche. Mit Better Sidebar kompatibel. Gesamttokens, letzte Eingabe und Kontextfenster werden getrennt angezeigt. (#332 · @Glacierelk)
- Unteraufgaben können den passenden DSH-Adapter von npm in einen privaten Cache laden und die globale Codex CLI bevorzugen. Für die automatische Erkennung den Pfad leer lassen.
- Die experimentelle Skydive-Direktverbindung unter Windows ist standardmäßig aus. Das undokumentierte Protokoll kann sich ändern. Skydive bitten, eine Zahl zu lesen. Einmal bestätigen und am Eingabefeld ein Fenster wählen. OpenAI erhält Aufgabe und Fensterbild mit dem Kontingent der Unterhaltung. Nur Lesen, kein Mikrofon, keine Steuerung oder Wiederholung. Bei fehlender Auswahl DSH Web lokal nutzen. Jederzeit stoppbar. (#333)

### OpenAI Sound

- WAV direkt in der Chatkarte von `codex_sound` abspielen oder herunterladen. Den Dateinamen aufklappen, um den Pfad zu sehen. Auch Ergebnisse aus v3.6.8 funktionieren, wenn die Datei im ursprünglichen Arbeitsbereich liegt. (#331)
- Die Aktivitätsschaltfläche wird im Leerlauf ausgeblendet. Der Verlauf ist in den Kontingentdetails verfügbar.

- Unter ChatGPT-Connectoren »Schreiben nach Rückfrage« wählen und z. B. »Erzeuge mit Sound 10 Sekunden leichten Regen« eingeben. Für eigene Instrumentalmusik, Atmosphäre und Effekte (0,1–180 s) gibt `codex_sound` den lokalen WAV-Pfad zurück. (#331)
- Verwendet das Inferenzkonto der Unterhaltung unabhängig vom regulären Connector-Konto. Erfordert Sound-Zugang, binäres Schreiben und einen beschreibbaren Arbeitsbereich. Verbraucht Kontingent ohne automatische Wiederholung oder Wechsel zu anderen Bezahldiensten.

[Änderungsprotokoll · v3.7.3](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v373-de)
