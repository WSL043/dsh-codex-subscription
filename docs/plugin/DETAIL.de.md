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

### Kontingent pro Unterhaltung und manuelle Tests

- Unter Start in der Kontoliste »Kontingent testen« öffnen und 1–4 Konten bestätigen. Pro Konto wird eine echte Anfrage gesendet. Sie kann Kontingent verbrauchen und lässt sich nicht zurücknehmen. Restanteil und Rücksetzzeiten lassen sich vergleichen. Ein neuer Zeitraum ist nicht garantiert. Normales Aktualisieren startet keinen Test. (#323)
- Mit `codex_quota` liest die KI Restanteil und Rücksetzzeiten des festgelegten Kontos ohne Identitätsdaten. Andere Modelle erhalten Zugriff, wenn ihre Abofunktionen aktiviert sind. (#329)
- Ein Wechsel des Inferenzkontos setzt nur die wartende Unterhaltung fort. Das Festlegen desselben Kontos löst keinen neuen Versuch aus und beeinflusst andere festgelegte Unterhaltungen nicht. (#330)

[Änderungsprotokoll · v3.6.7](https://github.com/WSL043/dsh-codex-subscription/blob/main/CHANGELOG.md#v367-de)
