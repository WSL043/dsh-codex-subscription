<p align="center"><img src="icon-subscription.webp" width="128" height="128" alt="Symbol für das DSH-Codex-Abo"></p>

<div align="center">

# DSH Codex Subscription

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md) · **Deutsch** · [Русский](README.ru.md) · [Português](README.pt.md)

**Nutze dein ChatGPT-/Codex-Abonnement direkt in DeepSeek Harness**

Melde dich mit ChatGPT Plus / Pro an, um GPT-6 und andere Codex-Modelle, Kontingent, Websuche und Bildgenerierung in DSH zu nutzen. Kein OpenAI-API-Schlüssel und keine Codex-CLI erforderlich.

[![CI](https://github.com/WSL043/dsh-codex-subscription/actions/workflows/ci.yml/badge.svg)](https://github.com/WSL043/dsh-codex-subscription/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/dsh-codex-subscription?logo=npm&label=npm)](https://www.npmjs.com/package/dsh-codex-subscription)
[![npm-Downloads insgesamt](https://img.shields.io/npm/dt/dsh-codex-subscription?logo=npm&label=total%20downloads)](https://www.npmjs.com/package/dsh-codex-subscription)
[![MITNC-1.0](https://img.shields.io/badge/license-MITNC--1.0-111111.svg)](LICENSE)
[![Stern](https://img.shields.io/github/stars/WSL043/dsh-codex-subscription?style=flat&logo=github&label=Star)](https://github.com/WSL043/dsh-codex-subscription/stargazers)

[Highlights](#highlights) · [Installation](#install) · [Bilder und Skizzieren](#images-and-sketching) · [Fernsteuerung per Smartphone](#phone-remote-control-beta) · [Alle Funktionen](#all-features) · [Benutzerhandbuch](docs/GUIDE.en.md) · [Fehlerbehebung](#troubleshooting) · [Agent](#agent-reference)

</div>

<p align="center"><img src="docs/assets/hero-en.webp" width="1100" alt="Dein Abo, jetzt in DSH: das Wal-Mädchen-Maskottchen und die Kontingentoberfläche des Codex-Abos"></p>

> [!NOTE]
> **Wartungsfrequenz**: Da der Maintainer GPT / Codex im Alltag kaum noch nutzt, werden reguläre Updates und neue Funktionen seltener erscheinen (wichtige Kompatibilitäts- und Fehlerbehebungen erfolgen weiterhin nach Bedarf). Pull Requests sind willkommen.

## Neu in dieser Version · v3.7.0

- Die Aktivitätsansicht zeigt Anzahl, Phase, Dauer, Nutzung und Ergebnisse und erlaubt einzelne Abbrüche. Mit Better Sidebar kompatibel. Gesamttokens, letzte Eingabe und Kontextfenster werden getrennt angezeigt. (#332 · @Glacierelk)
- Unteraufgaben können den passenden DSH-Adapter von npm in einen privaten Cache laden und die globale Codex CLI bevorzugen. Für die automatische Erkennung den Pfad leer lassen.
- Die experimentelle Skydive-Direktverbindung unter Windows ist standardmäßig aus. Das undokumentierte Protokoll kann sich ändern. Skydive bitten, eine Zahl zu lesen. Einmal bestätigen und am Eingabefeld ein Fenster wählen. OpenAI erhält Aufgabe und Fensterbild mit dem Kontingent der Unterhaltung. Nur Lesen, kein Mikrofon, keine Steuerung oder Wiederholung. Bei fehlender Auswahl DSH Web lokal nutzen. Jederzeit stoppbar. (#333)

[Änderungsprotokoll](CHANGELOG.md#v370-de) · [GitHub Release](https://github.com/WSL043/dsh-codex-subscription/releases/tag/v3.7.0)

### OpenAI Sound

- WAV direkt in der Chatkarte von `codex_sound` abspielen oder herunterladen. Den Dateinamen aufklappen, um den Pfad zu sehen. Auch Ergebnisse aus v3.6.8 funktionieren, wenn die Datei im ursprünglichen Arbeitsbereich liegt. (#331)
- Unter ChatGPT-Connectoren »Schreiben nach Rückfrage« wählen und z. B. »Erzeuge mit Sound 10 Sekunden leichten Regen« eingeben. Für eigene Instrumentalmusik, Atmosphäre und Effekte (0,1–180 s) gibt `codex_sound` den lokalen WAV-Pfad zurück. (#331)
- Verwendet das Inferenzkonto der Unterhaltung unabhängig vom regulären Connector-Konto. Erfordert Sound-Zugang, binäres Schreiben und einen beschreibbaren Arbeitsbereich. Verbraucht Kontingent ohne automatische Wiederholung oder Wechsel zu anderen Bezahldiensten.

<a id="highlights"></a>

## Highlights

| Was du tun möchtest | Was das Plugin bietet |
| --- | --- |
| **Chatten und suchen** | Melde dich mit deinem Abonnement an; wähle von deinem Konto bereitgestellte Codex-Modelle sowie Stufen für Überlegungen und Geschwindigkeit aus; nutze die Websuche des Abonnements. |
| **Konten und Kontingent verwalten** | Wechsle zwischen Konten, sieh das Kontingent für kurze Zeitfenster und die Woche, Credits und Zurücksetzungen ein; sieh den Nutzungsverlauf und optionale Kontingentwarnungen im Eingabefeld. |
| **Bilder erstellen und bearbeiten** | Generiere Bilder, markiere Bereiche zur Bearbeitung oder zeichne manuell und mit dem Agent auf einer bearbeitbaren Skizzentafel. [Beispiele →](#images-and-sketching) |
| **Mit dem Smartphone fortfahren** | Kopple die ChatGPT-Mobil-App, um DSH auf diesem Computer zu steuern. DeepSeek und andere DSH-Modelle funktionieren ebenfalls. [Beta, standardmäßig deaktiviert →](#phone-remote-control-beta) |
| **Verbundene Apps verwenden** | Lass DSH-Modelle Apps verwenden, die in ChatGPT verbunden sind, darunter GitHub, Gmail, Drive und Calendar (standardmäßig deaktiviert, optional mit fest zugeordnetem Konto; Schreibfreigaben richten sich nach dem gewählten Modus und den Berechtigungen der aktuellen DSH-Sitzung). |

Modelle und Kontingent hängen davon ab, was dein Konto zurückgibt. [Vollständige Funktionsliste →](#all-features)

<a id="prepare-dsh"></a>

## DSH vorbereiten

Verwende eine kompatible [offizielle DSH-Version](https://github.com/deepseek-ai/deepseek-harness/releases). Vor der Veröffentlichung wird das Plugin mit den DSH-Kanälen `latest` und `next` auf npm getestet. Die unterstützten Versionen stehen unter `engines.dsh` im [Paketmanifest](package.json).

Die Node.js-Anforderungen für CLI und Web findest du in der [offiziellen DSH-Anleitung](https://github.com/deepseek-ai/deepseek-harness#run). DSH Desktop bringt seine Laufzeitumgebung mit. Für das Plugin brauchst du ein ChatGPT-Konto mit Codex-Zugriff.

<details>
<summary>Eine DSH-Distribution auswählen</summary>

- **Empfohlen: die offizielle Desktop-App.** DeepSeek bietet jetzt eine [DeepSeek Harness-Desktop-App](https://www.deepseek.com/harness/) an (macOS auf Apple Silicon und 64-Bit-Windows; Vorschauversion, quelloffen). Sie erfordert keine Node.js-Einrichtung: Installiere sie und füge dann das Plugin wie unten beschrieben über die Plugins-Seite hinzu. Desktop-App, Web-App und CLI verwenden dasselbe DSH-Plugin-System; die durchgängige Abnahme dieses Plugins erfolgt hauptsächlich in der Web-App. Bitte [erstelle ein Issue](https://github.com/WSL043/dsh-codex-subscription/issues), falls die Desktop-App Probleme macht.
- Brauchst du Linux oder bevorzugst du einen Community-Port? Verwende [DSH-Portable](https://github.com/WSL043/DSH-Portable), eine portable Desktop-Distribution der Community für Windows, macOS und Linux.
- Bevorzugst du den offiziellen Weg? Folge der [DeepSeek-Harness-Anleitung zur Inbetriebnahme](https://github.com/deepseek-ai/deepseek-harness#run) (auf Englisch).

</details>

<a id="install"></a>

## Installation

<a id="install-from-the-plugins-page-recommended"></a>

### Über die Plugins-Seite installieren (empfohlen)

1. Öffne in DSH **Plugins → Plugin hinzufügen**.
2. Füge diesen Paketnamen einschließlich Version in das Feld **Paketname oder Adresse** ein:

   ```text
   dsh-codex-subscription@3.7.0
   ```

3. Klicke auf **Installieren** und warte, bis der Vorgang abgeschlossen ist. Folge den Anweisungen auf der Seite; speichere deine Arbeit, bevor du neu startest, falls du dazu aufgefordert wirst.
4. Öffne **Einstellungen → Codex**, melde dich bei ChatGPT an und wähle dann in deiner Unterhaltung ein Codex-Modell aus.

<details>
<summary>Warum ist die Version angegeben?</summary>

Warum die Version angegeben ist: Auf der Plugin-Seite von DSH werden nur Versionen installiert, die mindestens 24 Stunden alt sind. Daher kann der reine Paketname am ersten Tag nach einer neuen Veröffentlichung eine ältere Version installieren, die deine DSH-Version möglicherweise nicht unterstützt. Mit der Versionsangabe erhältst du genau diese Version; einen Tag nach der Veröffentlichung verweist auch der reine Name `dsh-codex-subscription` auf die neueste stabile Version. Weitere Versionsnummern findest du auf der [Veröffentlichungsseite](https://github.com/WSL043/dsh-codex-subscription/releases) (auf Englisch).

</details>

<details>
<summary>Installation über das Terminal (mit einem vorhandenen dsh-Befehl)</summary>

```sh
dsh plugin --profile web add dsh-codex-subscription@3.7.0
```

Folge den Anweisungen zum Neustart und melde dich anschließend unter **Einstellungen → Codex** an. Sowohl die Plugins-Seite als auch das Terminal verwenden die Installationsverwaltung von DSH.

</details>

<details>
<summary>Headless-Aufgaben</summary>

Melde dich an und wähle in Web ein Codex-Modell aus. Installiere anschließend dasselbe Plugin im Headless-Profil:

```sh
dsh plugin --profile headless add dsh-codex-subscription@3.7.0
dsh --profile headless "Reply with only the word: ok"
```

</details>

<a id="interface-demo"></a>

## Demo der Benutzeroberfläche

Verbinde dein ChatGPT-Konto, wähle ein Codex-Modell in DSH und sieh das Kontingent deines Abos in den Einstellungen ein.

<details>
<summary>Anmelden und Abo-Kontingent prüfen</summary>

Wähle unter **Einstellungen → Codex → Start** die Option **Im Browser anmelden**. Danach zeigt dieselbe Seite die gespeicherten Konten, das Kontingent und die Rücksetzzeiten.

<p align="center"><img src="docs/assets/interface-account-de.png" width="705" alt="Im Browser anmelden"></p>

</details>

<details>
<summary>Ein Codex-Modell auswählen und eine Nachricht senden</summary>

Lege nach der Anmeldung unter **Einstellungen → Codex → Modelle** Standardmodell und Denkaufwand fest. Das Modell für das aktuelle Gespräch änderst du über die Auswahl neben dem Eingabefeld.

<p align="center"><img src="docs/assets/interface-models-de.png" width="705" alt="Modelle"></p>

</details>

<details>
<summary>Was ist in den einzelnen Einstellungsreitern enthalten?</summary>

| Einstellungsreiter | Funktion |
| --- | --- |
| **Start** | Anmeldung und Konten, Schalter für jede Funktion, Abonnementkontingent, Kontingentanzeige und Warnmeldungen |
| **Modelle** | Standardmodell, Standardaufwand für Überlegungen und Modellliste, Antwortstil, benutzerdefinierte Anweisungen und Zusammenfassung der Überlegungen; die eingeklappte Gruppe „Erweitert“ enthält Kontextlänge, Wiederholungsversuche, Verbindungsmodus, Cloud-Komprimierung und das Prüfmodell |
| **Web & Tools** | Hauptschalter für andere Modelle, Suchquelle, geordnetes Lesen von Webseiten, ChatGPT-Konnektoren, Skydive auf Mac und Windows und offizielle Codex-Teilaufgaben |
| **Erstellen** | Bildgenerierung, Bildbearbeitung, @image im Eingabefeld, Bildbetrachter, Skizzentafel und Zeichnen durch den Agent |
| **Telefon & mehr** | Fernsteuerung per Smartphone, experimentelle Sprachanrufe, lokaler Cache und Supportdiagnose |

Die Sprachunterhaltung ist standardmäßig deaktiviert. Aktiviere sie unter **Telefon & mehr** und starte dann einen Anruf über das Eingabefeld (mit natürlichem gesprochenem Auflegen). Unter Linux ermöglicht die Installation der GStreamer-WebRTC- und PulseAudio-/PipeWire-Abhängigkeiten direkte native Desktop-Anrufe; wenn ein natives Fenster WebRTC nicht unterstützt, bietet DSH an, dieselbe Unterhaltung in einem Browser fortzusetzen. Sprachbeispiele bleiben verfügbar, und dein bestehendes Abo wird ohne API-Schlüssel verwendet.

**Modellbewusster Kontext** orientiert sich am Modellverzeichnis deines Kontos; beim Aktualisieren bleibt dein nicht gespeicherter Entwurf erhalten. In den Einstellungen wird das Rohfenster angezeigt; bei den Unterhaltungsbudgets wird anhand des offiziellen Prozentsatzes (5 %, falls nicht angegeben) ein Puffer reserviert. Anschließend verwaltet DSH Ausgabereserven und die Komprimierung. Manuelles Abziehen ist nicht nötig. Kontingentgruppen verwenden die vom Backend bereitgestellten Werte, einschließlich separater Kontingente wie Spark.

Fehler beim Abo bleiben sichtbar: Es wird nicht stillschweigend auf eine andere kostenpflichtige Option ausgewichen.

</details>

<a id="images-and-sketching"></a>

## Bilder und Skizzieren

Generiere Bilder mit deinem Abo, sieh dir die Originale an und lade sie herunter oder markiere einen Bereich und füge Notizen hinzu, um die Bearbeitung fortzusetzen. Die Bildgenerierung und -bearbeitung werden unter **Einstellungen → Codex → Erstellen** gesteuert.

<a id="sketch-board-beta"></a>

### Skizzentafel (Beta)

Die Skizzentafel und das Zeichnen durch den Agent sind **Beta** und standardmäßig deaktiviert; aktiviere sie auf der Seite „Erstellen“. Zeichne von Hand über die Skizzenschaltfläche im Eingabefeld oder sende `@sketch` mit der Bitte, den Agent zeichnen zu lassen.

Die Tafel unterstützt Ebenen, native Kurven, Pinsel, Verläufe, Weichzeichnen, Mischmodi, Beschneiden, Rückgängig/Wiederholen und Tastenkürzel. Speichere mehrere Entwürfe und exportiere PNGs oder bearbeitbare Entwürfe. Mit einer Referenz kann der Agent Bilder vergleichen, Farben und Positionen messen und Aktionen rückgängig machen. Fertige Zeichnungen können erneut abgespielt und als Video aufgezeichnet werden.

<details>
<summary>Beispiel für eine Zeichnung des Agents: Wal-Mädchen</summary>

Die Agents haben diese Beispiele auf der Skizzentafel mit nativen, bearbeitbaren Strichen gezeichnet, ohne Bildgenerierung aufzurufen. Für alle Durchläufe wurden dieselbe Referenz und dieselben grundlegenden Zeichentools verwendet. Es handelt sich um einzelne Durchläufe mit unterschiedlichen Aufwandsstufen und Laufzeiten.

<p align="center"><b>Referenzbild</b><br><img src="docs/assets/sketch-niang-reference.webp" width="320" alt="Originales Referenzbild des Wal-Mädchens"></p>

<table>
<tr><th width="50%">GPT-6.3-Astra</th><th width="50%">DeepSeek-V4.1-Flash-1214</th></tr>
<tr><td><img src="docs/assets/sketch-niang-astra-6-3.png" width="320" alt="Zeichnung des Wal-Mädchens von GPT-6.3-Astra auf der Skizzenfläche"></td><td><img src="docs/assets/sketch-niang-deepseek-v4-1-flash-1214.png" width="320" alt="Zeichnung des Wal-Mädchens von DeepSeek-V4.1-Flash-1214 auf der Skizzenfläche"></td></tr>
<tr><td>Mittel · 14 Min. 1 Sek.<br>497 Striche</td><td>Hoch · 23 Min. 21 Sek.<br>1.044 Striche</td></tr>
</table>

<table>
<tr><th width="33%">GPT-6-Astra</th><th width="33%">GPT-6.1-Sol</th><th width="33%">DeepSeek Flash</th></tr>
<tr><td><img src="docs/assets/sketch-niang-astra-compare.webp" width="280" alt="Zeichnung des Wal-Mädchens von GPT-6-Astra auf der Skizzenfläche"></td><td><img src="docs/assets/sketch-niang-sol-6-1.png" width="280" alt="Zeichnung des Wal-Mädchens von GPT-6.1-Sol auf der Skizzenfläche"></td><td><img src="docs/assets/sketch-niang-deepseek-flash.png" width="280" alt="Zeichnung des Wal-Mädchens von DeepSeek Flash auf der Skizzenfläche"></td></tr>
<tr><td>Mittel · 20 Min. 57 Sek.<br>686 Striche</td><td>Hoch · erster Durchlauf: 23 Min.<br>1.020 Striche</td><td>Hoch · 9 Min. 33 Sek.<br>623 Striche</td></tr>
</table>

Nach einer Verbindungsunterbrechung wurde die Zeichnung von 6.1 aus der automatischen Speicherung und den ursprünglich erfolgreichen Aufrufen wiederhergestellt. Das Modell prüfte anschließend die Vorschau und speicherte sie, ohne dass manuell etwas hinzugezeichnet wurde. Dies war kein ununterbrochen erfolgreicher Durchlauf.

</details>

[Bildbearbeitung und Entwurfsspeicherung →](docs/GUIDE.en.md#image-generation-and-editing)

<a id="phone-remote-control-beta"></a>

## Telefon-Fernsteuerung (Beta)

Kopple den Codex-Bereich der ChatGPT-Mobil-App mit DSH auf deinem Computer. Starte oder setze Unterhaltungen fort, verwende Tools und bearbeite Genehmigungen von deinem Telefon aus – mit DeepSeek oder einem beliebigen anderen DSH-Modell.

**Standardmäßig deaktiviert.** Aktiviere die Funktion unter **Einstellungen → Codex → Telefon & mehr → Fernsteuerung per Smartphone** und kopple die Geräte per QR-Code oder manuellem Code. Dein Computer muss eingeschaltet und online bleiben, und DSH muss weiterhin ausgeführt werden.

Dies ist eine Kompatibilitätsschicht eines Drittanbieters, die den Fernverbindungsdienst von OpenAI verwendet. Eine offizielle Codex-Fernsteuerung gibt es, aber OpenAI garantiert die Kompatibilität mit dem DSH-Host nicht ausdrücklich, und sie kann sich durch Dienstaktualisierungen ändern. Gekoppelte Geräte kannst du jederzeit entfernen oder die Funktion deaktivieren.

Wähle am Computer **Kopplungscode anzeigen**. Scanne den QR-Code oder gib den manuellen Code in Codex in der ChatGPT-App ein. Wähle den gekoppelten Computer, um Nachrichten und Bilder zu senden.

<details>
<summary>Unterstützte Telefonfunktionen</summary>

- Unterhaltungen verfolgen, starten, fortsetzen, unterbrechen und archivieren; Unterhaltungen und darin enthaltene Schlüsselwörter suchen;
- Modell, Überlegungsstufe und Berechtigung wechseln (Arbeitsbereich-Schreibzugriff / Vollzugriff);
- Genehmigungen und Fragen erscheinen auf dem Telefon; bei einer Unterbrechung erscheinen sie beim erneuten Öffnen wieder auf dem Telefon, andernfalls werden sie an den Computer zurückgegeben;
- Antworten werden während der Eingabe angezeigt; Befehle, Dateiänderungen mit Diffs, die Aufgabenliste, Websuchen, Connector-Aufrufe und generierte Bilder werden in den nativen Ansichten des Telefons dargestellt;
- Fotos senden, mit @ Dateien auf dem Computer suchen, mit / DSH-Skills auswählen, Änderungen mit schreibgeschütztem Git ansehen und Chats in einer echten Ordnerauswahl starten;
- DSH-Arbeitsbereiche erscheinen als Projekte; eine Unterhaltung verzweigen, Nutzungslimits, Gesamtnutzung und Kontextnutzung anzeigen; wenn DSH `/compact` unterstützt, den Kontext vom Telefon aus komprimieren;
- Modellfehler werden auf dem Telefon angezeigt; gekoppelte Telefone sind in den Einstellungen aufgeführt und können entfernt werden.

</details>

<a id="all-features"></a>

## Alle Funktionen

Der Modellzugriff und das Kontingent hängen von deinem Konto ab.

<details>
<summary><b>Modelle und Suche</b></summary>

Wähle das Modell passend zur Aufgabe, die Denkstufe nach dem Analysebedarf und die Geschwindigkeit nach den verfügbaren Modi. Die Ausführlichkeit steuert den gewünschten Detailgrad. Unter **Web & Tools** findet die Suche neue Seiten und das Lesen öffnet eine bekannte URL.

Änderungen an Geschwindigkeit und Antwortdetails im Eingabefeld oder Modellmenü gelten nur für die jeweilige Unterhaltung. Die Plugin-Einstellungen legen Standardwerte für neue Unterhaltungen fest; bestehende Unterhaltungen behalten ihre Werte, sofern nicht **Standard folgen** gewählt wird. Ein Codex-Abo-Subagent übernimmt die effektive Geschwindigkeit der übergeordneten Unterhaltung oder fällt auf Standard zurück, falls das untergeordnete Modell diese Stufe nicht unterstützt.

Im Modellmenü lässt sich ein Konto für künftige Anfragen dieser Unterhaltung festlegen. Laufende Anfragen und das globale Konto bleiben unverändert. Ist das Konto nicht verfügbar, erneut anmelden oder ein anderes wählen. Die Auswahl zeigt vollständige E-Mail-Adressen. Aliase bleiben im Profil. Neue Unteraufgaben können das Elternkonto, das globale Konto beim Start oder ein festes Konto verwenden.

Die Auswahl der ChatGPT-Konnektoren je Unterhaltung ist standardmäßig aus. Unter Web und Tools aktivieren und das globale Konnektorkonto, das Codex-Konto der Unterhaltung oder ein festes Konto wählen. DSH-Unteragenten bleiben an die Rechte der Eltern und die globalen Grenzen gebunden. Nach einem Wechsel erneut genehmigen. Ergebnisse können einen anderen Modellanbieter erreichen.

Der automatische Kontowechsel ist **standardmäßig deaktiviert**. Wenn mehrere ChatGPT-Konten gespeichert sind, kannst du **Bei Fehlern Konto wechseln** aktivieren, um nach erschöpftem Kontingent oder wiederholten Kapazitätsfehlern automatisch fortzufahren. Dabei wird das aktive Konto für künftige Anfragen gewechselt, während laufende Anfragen abgeschlossen werden – mit normalerweise drei und bei größeren Kontopools bis zu acht Wiederholungsversuchen pro Schritt (maximal einem auf demselben Konto).

| Funktion | Möglichkeiten | Verfügbarkeit / Einrichtung |
| --- | --- | --- |
| **Abo-Anmeldung** | Melde dich bei ChatGPT an und nutze Codex-Abo-Modelle ohne API-Schlüssel | Für normale Chats ist keine Codex-CLI erforderlich |
| **Modellsynchronisierung** | Verfügbare Modelle und Überlegungsstufen aus deinem Konto abrufen, mit manueller Aktualisierung; der zuletzt erfolgreich abgerufene Katalog wird lokal pro Konto gespeichert und bleibt während der Hintergrundaktualisierung nach einem Neustart verfügbar; er ist 24 Stunden gültig; bei Modellen, deren Auslauf bevorsteht, wird das Auslaufdatum neben dem Modellnamen angezeigt, ohne automatisch deine Auswahl zu ändern | Neue Modelle werden angezeigt, sobald dein Konto sie anbietet; der Kontokatalog ist die einzige Quelle. Daher werden keine Modelle angezeigt, wenn du abgemeldet bist oder weder ein Abruf aus der Ferne noch ein gültiger Cache verfügbar ist |
| **Modellliste** | Auf der Seite „Modelle“ einzelne Modelle in der Modellauswahl des Eingabefelds ein- oder ausblenden; im Auswahlfeld bleiben die eigenen Modellbezeichnungen von DSH erhalten (z. B. das Kennzeichen für neue Modelle) | Nur Anzeige; ausgewählte Modelle und Anfragen funktionieren weiterhin |
| **Modellmenü im Eingabefeld** | Ergänzt Tempo und Antwortdetails über die nativen Erweiterungsslots des DSH-Modellmenüs (die frühere vollständige Ersatzauswahl wurde eingestellt) ohne Konflikte mit anderen Erweiterungen. | Unter Modelle einstellbar. Die gespeicherte Auswahl bleibt erhalten. |
| **Eingabevorschläge (Beta)** | Nach einer vollständigen Antwort kann das leere Eingabefeld eine Folgenachricht vorschlagen (unter Berücksichtigung dedizierter Vorhersagemodelle und Abtastraten des Backends). Tab übernimmt sie in einen bearbeitbaren Entwurf. | Unter Modelle standardmäßig aus. Verfügbar für unterstützte Codex-Modelle mit freigeschalteten Vorschlägen. Anfragen können das Kontingent belasten. |
| **Standardmodell** | Auf der Seite „Modelle“ das Modell auswählen, mit dem eine neue Unterhaltung geöffnet wird | Legt die DSH-Einstellung für das Standardmodell fest – dieselbe Einstellung, die auch beim Modellwechsel innerhalb eines Chats geschrieben wird; lösche sie, um dem DSH-Standard zu folgen |
| **Standardaufwand für Überlegungen** | Auf der Seite „Modelle“ eine Standardstufe für Abo-Modelle auswählen; „Modellstandard“ folgt der Empfehlung des offiziellen Modellkatalogs für jedes Modell | Manuelle Auswahlen haben Vorrang. Nicht unterstützte Stufen fallen auf den gültigen Standard des Modells zurück; bestehende manuelle Auswahlen für Unterhaltungen bleiben erhalten |
| **Überlegungsstufen** | Im Eingabefeld einen unterstützten Aufwand für Überlegungen auswählen | Die Stufen unterscheiden sich je nach Modell |
| **Ultra-Denkstufe** | Ermöglicht DSH, geeignete unabhängige Arbeit mit einer unterstützten Denkstufe an native Teilaufgaben zu delegieren. | Nur verfügbar, wenn Modell und Agentenprofil es unterstützen. Unabhängig von der Geschwindigkeitsstufe Ultraschnell. |
| **Persistenter Modus (Experimentell)** | Hält Hauptunterhaltungen bei umfangreichen Aufgaben innerhalb des gesteckten Rahmens kontinuierlich am Arbeiten, Prüfen und Verfeinern, wobei `codex_sleep` bei neuen Benutzernachrichten vorzeitig aufwacht. | In Hauptunterhaltungen verfügbar, wenn der Kontokatalog `persistent` für GPT-6.3-Astra freischaltet; lange Aufgaben können deutlich mehr Kontingent verbrauchen. |
| **Geschwindigkeitsstufen** | Unterstützte Modelle zwischen „Standard“ und „Schnell“ umschalten; außerdem „Ultraschnell (Beta)“, wenn der Kontokatalog diese Option anbietet; gekennzeichnet durch ein Blitzsymbol | Standard ist voreingestellt. Schnell und Ultraschnell verbrauchen mehr Kontingent. Die verfügbaren Stufen hängen vom Konto und Modell ab. |
| **Ausführlichkeit, benutzerdefinierte Anweisungen & Zusammenfassung** | Kurze, mittellange oder ausführliche Antworten anfordern, bis zu 1.500 Zeichen benutzerdefinierte Anweisungen sowie die Detailstufe der Überlegungszusammenfassung festlegen (mit Freigabe auch über `codex_subscription_preferences` anpassbar) | Folgt dem Modellstandard, sofern nicht geändert; benutzerdefinierte Anweisungen gelten pro Durchgang, damit zwischengespeicherte Systempräfixe erhalten bleiben |
| **Bilddetail für Eingaben** | Für Bilder, die an das Chatmodell gesendet werden, „Niedrig“, „Hoch“, „Original“ oder „Auto“ auswählen, mit sicherer automatischer Anpassung bei Modellen, die `low` oder `original` ablehnen | Wirkt sich auf Eingabetokens aus; standardmäßig „Auto“ |
| **Native Audioeingabe** | `.wav`-, `.mp3`-, `.m4a`-, `.ogg`-, `.opus`- oder `.webm`-Dateien bei audiofähigen Modellen wie GPT-6.3-Astra direkt als natives `input_audio` anhängen | Bis zu 50 MiB pro Datei und Anfrage (bis zu 8 Audiodateien); nur aktiv, wenn der Modellkatalog `audio` ausweist |
| **Websuche mit Abo** | Automatisch, Codex oder in DSH registrierte Suchanbieter | Unter Web & Tools einstellbar. Automatisch wählt die Quelle nach Modell. Wenn DSH die Web-Einstellungen teilt, erscheint dieselbe Auswahl im DSH-Plugin für Websuche und Abruf. Das Lesen von Seiten bleibt separat. |
| **Quelle für das Lesen von Webseiten** | Lies bekannte URLs in deiner gewählten Reihenfolge unabhängig von der Suche. | Wähle im eigenen Abschnitt unter Web & Tools zeilenweise atomare Quellen wie Codex, HTTP und DeepSeek Fetch API (zusammengesetzte Anbieter sind ausgeschlossen). Die Quellen werden der Reihe nach bis zum ersten Erfolg probiert; nicht aufgeführte Quellen werden nie genutzt. Eine bereits verwendete Quelle tauscht die Positionen; eine ungenutzte ersetzt die Zeile. Die erste Zeile bietet nie Stopp an; Stopp in einer späteren Zeile entfernt diese und alle folgenden Quellen, und die letzte Stopp-Zeile fügt nur ungenutzte Quellen hinzu, bis alle verwendet sind. Manche Quellen sind kostenpflichtig; Abbruch oder verweigerte Berechtigungen beenden die gesamte Kette. Fehlende oder nicht verfügbare Quellen bleiben erhalten und werden markiert. |
| **Umschalter für andere Modelle** | Ein Umschalter verhindert, dass Unterhaltungen mit DeepSeek und anderen Modellen, die nicht von Codex stammen, die Websuche mit Abo, Bildgenerierung und ChatGPT-Konnektoren verwenden | Einstellungen → Codex → Web & Tools; standardmäßig aktiviert; Codex-Abo-Modelle sind nicht betroffen; die Fernsteuerung per Smartphone und Sprache werden von dir gestartet und sind nicht betroffen |
| **Suchumfang** | Live-, Index- oder Cache-Suche auswählen, die Suche deaktivieren oder Domains einschränken (serverseitig und lokal) | Unter „Web & Tools“ einstellbar. Gilt nur für die Suche über das Codex-Abo. |
| **Zeitlimit bei Inaktivität des Streams** | Festlegen, wie lange bei einer Anfrage keine gestreamten Daten eingehen dürfen, bevor sie abgebrochen wird | Standardmäßig 10 Minuten; keine Gesamtfrist für die Antwort |
| **Kontextbudget** | Standard-, erweiterte oder benutzerdefinierte Budgets pro Modell verwenden | Durch den Modellkatalog begrenzt |
| **GPT-Reserve** | Das Reservemodell auswählen, sofern dein Konto es anbietet | Experimentell; kein Versprechen auf ein separates Reservekontingent |

</details>

<details>
<summary><b>Konten und Kontingent</b></summary>

Unter **Start → Abonnementkontingent** stehen Restkontingent und Rücksetzzeitpunkte. Ein kurzes und ein wöchentliches Zeitfenster können gleichzeitig gelten. Die Aufschlüsselung zeigt bisherigen Verbrauch, während die Prognose den jüngsten Verbrauchstrend fortschreibt. Aktiviere die Kontingentanzeige im Eingabefeld, um den Rest im Chat zu sehen.

| Funktion | Was du tun kannst | Verfügbarkeit / Einrichtung |
| --- | --- | --- |
| **Mehrere Konten** | Konten hinzufügen, wechseln, entfernen oder von allen abmelden; das Kontingent gespeicherter Konten parallel ohne Kontowechsel prüfen, optional mit automatischem Wechsel bei Fehlern | Einstellungen → Codex → Start |
| **Kontingentdetails** | Kurz- und Wochenzeiträume, wöchentliche ChatPass-Zeitfenster, Rücksetzzeiten, separate Kontingentgruppen sowie Diagnosen zu Geräte- oder Abo-Einschränkungen anzeigen | Es werden nur vom Backend bereitgestellte Zeiträume und Gruppen angezeigt |
| **Wofür das Kontingent verwendet wurde** | Auf der Kontingentkarte die Aufteilung des Wochen- oder 5-Stunden-Kontingents nach Modell, Oberfläche, Quelle und Auslöser anzeigen | Aus dem offiziellen Nutzungsbericht: ungefähr und möglicherweise ein oder zwei Tage verzögert; wird ausgeblendet, wenn für das Konto kein Bericht vorliegt |
| **Nutzungsübersicht** | Auf der Kontingentkarte Tokens über die gesamte Nutzungsdauer, den aktivsten Tag, Nutzungsserien, die am häufigsten verwendete Überlegungsstufe und eine tägliche Heatmap für ein halbes Jahr anzeigen | Aus der offiziellen Nutzungsstatistik; wird ausgeblendet, wenn keine vorhanden ist |
| **Guthaben- und Rücksetzungskarten** | Zusätzliches Guthaben (mit Ablaufhinweisen), monatliche Ausgabenlimits in Credits oder USD sowie verfügbare Rücksetzungskarten anzeigen | Wird angezeigt, wenn diese Informationen für dein Konto zurückgegeben werden |
| **Kontingent im Eingabefeld** | Beim Chatten das verbleibende Kontingent als Prozentwert oder Fortschrittsbalken anzeigen | Standardmäßig deaktiviert; wähle deine Anzeigemethode |
| **Reichweitenschätzung** | Auf das Kontingent im Eingabefeld zeigen oder klicken, um zu sehen, wann es bei Fortsetzung der jüngsten Nutzung voraussichtlich aufgebraucht wäre | Beta; optionale Schätzung, keine Garantie |
| **Nutzungshinweise** | Feste, frühzeitige oder benutzerdefinierte Schwellenwerte für kurze und lange Zeiträume verwenden | Standardmäßig bei 20 % Restkontingent; kann deaktiviert werden |
| **Rücksetzungskarten einlösen** | Nach Bestätigung eine verfügbare Rücksetzungskarte verwenden | Mit Bestätigung und Schutzmaßnahmen gegen zu frühes Einlösen; der Server entscheidet über das Ergebnis |
| **Nach Rücksetzung erneut versuchen** | Auf eine bestätigte Rücksetzung des Kurzzeitkontingents warten, bevor du fortfährst | Standardmäßig deaktiviert; das Warten kann beendet werden |

</details>

<details>
<summary><b>Bilder und Skizzieren</b></summary>

Erzeuge ein neues Bild oder markiere mit einer Referenz oder einem Kommentar eine gezielte Änderung. Beim Schließen der Bildansicht bleiben Markierungen gespeichert. **Zur Eingabe hinzufügen** übernimmt sie in einen prüfbaren Entwurf. Exportiere zum Teilen als PNG oder speichere einen nativen Entwurf mit bearbeitbaren Ebenen und Strichen.

| Funktion | Was du tun kannst | Verfügbarkeit / Einrichtung |
| --- | --- | --- |
| **Bildgenerierung** | Mit deinem Abo Bilder generieren (standardmäßig GPT Image 2 sowie experimentell 2.5 / 2.6 Flare und Sunburst); bei Bedarf PNGs mit transparentem Hintergrund oder animierte GIFs anfordern | Standardmäßig aktiviert, kann deaktiviert werden; animierte GIFs hängen von der Dienstverfügbarkeit des Kontos ab |
| **Referenzbildbearbeitung** | Ein Bild mithilfe von Unterhaltungsanhängen oder zulässigen lokalen Referenzen weiter verfeinern oder Einzelbilder/Spritesheets als GIF animieren | Standardmäßig aktiviert, kann deaktiviert werden |
| **Bilder anzeigen und herunterladen** | Fertige Bilder erscheinen nach der Antwort, ohne dass Tool-Aktivitäten aufgeklappt werden müssen; verifizierte Originale zoomen, verschieben, an das Fenster anpassen und herunterladen | Integrierte Bildanzeige; ältere Bilder haben möglicherweise nur Vorschauen |
| **Bereichsmarkierungen & offizielle Viewer-Werkzeuge** | Integrierte Aktionen der Bildanzeige für Hintergrund entfernen, Maskenpinsel Löschen, Seitenverhältnis ändern (1:1 / 3:4 / 9:16 / 4:3 / 16:9) oder nummerierte Markierungen mit Hinweisen nutzen | Beim Schließen der Vorschau bleiben die Notizen gespeichert. Zur Eingabe hinzufügen übernimmt Bild, Maske oder Notizen in einen Entwurf. |
| **Manuelle Zeichenfläche** | Ein Seitenverhältnis auswählen und mit Stift, Bleistift, Marker und Radierern zeichnen | Beta; Zeichenfläche standardmäßig deaktiviert |
| **Formen und Text** | Linien, Pfeile, Formen, native Kurven sowie bearbeitbaren Text und Objekte zeichnen | Auf der Skizzenzeichenfläche verfügbar |
| **Verläufe, Unschärfe, Überblendung und Beschneidung** | Mit linearen oder radialen Verläufen füllen; Unschärfe hinzufügen (Leuchten, Schatten, Dunst), Überblendmodi (Multiplizieren, Negativ multiplizieren, Überlagern, …) und Formbeschneidung auf eine Kontur anwenden; auch Ebenen können einen Überblendmodus haben | Alles bleibt als Eigenschaft bearbeitbar und bleibt beim Verschieben, Skalieren, Erstellen von Entwürfen und Export erhalten; der Agent erhält dieselben Möglichkeiten über SVG-Verläufe, `feGaussianBlur`, `mix-blend-mode` und `clip-path` |
| **Ebenen und Bildimport** | In Ebenen arbeiten und Bilder auf die Leinwand bringen | Bilder werden als Ebenen verwaltet |
| **Glättung und Navigation** | Ganze Striche nach dem Loslassen glätten; schwenken, zoomen, rückgängig machen und wiederholen | Tastenkürzel lassen sich anpassen oder deaktivieren |
| **Mehrere Entwürfe** | Bis zu 20 lokale Entwürfe speichern und erneut öffnen | Werden im aktuellen Browser gespeichert |
| **Import und Export** | PNG oder native Entwürfe exportieren, die bearbeitbare Striche erhalten | Entwürfe können erneut importiert und weiterbearbeitet werden |
| **Zeichnen durch den Agenten** | Den Agenten bitten, mit `@sketch` zu zeichnen, den Fortschritt verfolgen und ihn stoppen; der Agent kann ganze Phasen in SVG zeichnen, die als bearbeitbare native Striche importiert werden; mit einer Referenz kann er sie nebeneinander vergleichen, eine Differenz-Heatmap lesen, einen Bereich vergrößern, Farben und Kantenpositionen messen sowie rückgängig machen, und für jedes Stapelpaket wird angegeben, wie sich der Fehler verändert hat | Beta; standardmäßig deaktiviert, erfordert die Leinwand. Die Werkzeuge messen und zeigen nur etwas an; sie zeichnen niemals für das Modell |
| **Wiedergabe und Video** | Die Wiedergabe zeichnet die Striche der Reihe nach. Starte die Aufnahme separat, um ein WebM-Video anzusehen und zu speichern. | Das Video wird auf der Zeichenfläche in der Vorschau angezeigt und nur gespeichert, wenn du auf „Video speichern“ klickst; es wird nichts automatisch heruntergeladen |
| **Ergebnisvorschau für das Modell** | Nach dem Zeichnen ein Leinwandbild zur späteren Überprüfung zurückgeben | Beta; standardmäßig deaktiviert, verursacht zusätzliche Bild-Eingabenutzung |

</details>

<a id="codex-subtask-runtime"></a>

<details>
<summary><b>Erweiterte Funktionen und Wartung</b></summary>

Die Fernsteuerung verbindet die ChatGPT-App mit dem laufenden DSH. Ein Sprachanruf dient dem Gespräch und eine Teilaufgabe der Delegation. Prüfe bei einem Problem unter **Telefon & mehr → Supportdiagnose**, welche Voraussetzung oder welcher letzte Vorgang betroffen ist.

| Funktion | Was du tun kannst | Verfügbarkeit / Einrichtung |
| --- | --- | --- |
| **Fernsteuerung per Smartphone** | DSH auf deinem Computer über den Codex-Bereich der ChatGPT-App für Mobilgeräte steuern: Unterhaltungen starten, fortsetzen und archivieren, Modell und Berechtigungen wechseln sowie Genehmigungen und Fragen beantworten; DeepSeek und jedes andere DSH-Modell funktionieren | Beta; standardmäßig deaktiviert; Einstellungen → Codex → Telefon & mehr → Fernsteuerung per Smartphone; per QR-Code oder manuellem Code koppeln |
| **Sprachunterhaltung (Beta)** | Starte ein gesprochenes Gespräch im Eingabefeld mit natürlichem Unterbrechen und Auflegen per Sprache; unterstützt direkte native Linux-Desktop-Anrufe über GStreamer WebRTC oder Browser-Übergabe, falls WebRTC fehlt. | Unter Telefon & mehr standardmäßig aus. Erlaube bei Bedarf den Zugriff auf das Mikrofon. |
| **Skydive auf dem Mac (Beta)** | Steuert Skydive in ChatGPT für Mac auf dem Host-Mac über einen mitgelieferten, lokal kompilierten Swift-Helfer (prüft die OpenAI Team-ID `2DC432GLL2`), liefert OCR-Text oder begrenzte Fenster-PNGs zurück und gibt Stopp bei Abbruch oder Zeitüberschreitung automatisch weiter. | Nur macOS 26+ (erfordert Xcode Command Line Tools und eine geöffnete ChatGPT-Skydive-Instanz); unter Web & Tools standardmäßig deaktiviert, mit einmaliger DSH-Freigabe pro Aufgabe. |
| **Windows Skydive (Beta)** | Ein lokal kompiliertes .NET-Programm prüft die App und das leere Eingabefeld. Es liefert Text oder ein Fenster als PNG. | Standardmäßig aus. Nach jeder Freigabe binnen 12 s zu Skydive wechseln. Desktopzugriff und ChatGPT-Kontingent erforderlich. Unklare Ergebnisse manuell prüfen. |
| **Unabhängige Codex-Teilaufgaben** | Nutze dein Abo für Codex-Teilaufgaben und wähle deren Modell und Überlegungsstufe. | Installiere den Codex-Subagenten über DSH-Plugins. Bereite unter Web & Tools → Unabhängige Teilaufgaben bei Bedarf die CLI vor und wähle Codex (Abo). |
| **Cloud-Kontextkomprimierung** | Lange Unterhaltungen mit der Codex-Komprimierung fortsetzen und dabei den DSH-Verlauf sowie die native Komprimierung beibehalten | Beta / experimentell; standardmäßig deaktiviert, aktivierte Anfragen verwenden SSE |
| **WebSocket-Transport** | Verbindungen und Kontextübertragungen experimentell wiederverwenden, mit SSE als Rückfalloption bei Verbindungsfehlern | SSE ist voreingestellt. Anfragen über dem angekündigten WebSocket-Limit wechseln vor dem Senden zu SSE. |
| **Codex-Prüfer für die automatische Prüfung** | Die automatische Prüfung von DSH bewertet Tool-Aufrufe mit Codex' eigenem Prüfmodell; DSH behält seine Prüfrichtlinie und den Ablauf zum Zulassen oder Ablehnen bei | Beta; standardmäßig deaktiviert, gilt, wenn der Modellkatalog deines Kontos das Modell anbietet |
| **ChatGPT-Konnektoren** | DeepSeek oder jedes DSH-Modell die in ChatGPT verbundenen Apps nutzen lassen (GitHub, Gmail, Google Drive, Calendar und mehr), wahlweise über das aktive Konto oder ein fest zugeordnetes gespeichertes Konto; Schreibfreigaben richten sich nach dem gewählten Modus und den Berechtigungen der aktuellen DSH-Sitzung | Standardmäßig deaktiviert, Einstellungen → Codex → Web & Tools → ChatGPT-Konnektoren; verbinde die Apps zuerst in ChatGPT |
| **Supportdiagnose** | Erstellt einen bereinigten JSON-Bericht, den du kopieren oder herunterladen kannst. | Einstellungen → Codex → Telefon & mehr → Supportdiagnose. |
| **Bereinigung des Prognose-Caches** | Den lokalen Verlauf der Kontingentprognose prüfen und löschen | Anmeldung, Entwürfe, Originale und gemeinsam genutzte Abhängigkeiten bleiben erhalten |

</details>

<a id="agent-reference"></a>

### Referenz für Agenten und Mitwirkende

DSH verwaltet Gespräche, Werkzeugfreigaben und Arbeitsbereichsrechte. Die Erweiterung stellt den Codex-Zugang und die oben genannten Einstellungen und Werkzeuge bereit. Prüfe bei einer fehlenden Funktion zunächst die DSH-Version, die Kontofunktionen, das Modell und die Einstellung, bevor du das Werkzeug oder die Anfrage untersuchst.

[Ausführliches Handbuch (Englisch)](docs/GUIDE.en.md) · [Vertrag des Skizzenwerkzeugs (Englisch)](docs/sketch-agent.md) · [Standardeinstellungen](src/preference-fields.js) · [Index für Entwicklung und Dokumentation (Englisch)](docs/DEVELOPMENT.md)

<a id="reuse-cache-when-changing-effort"></a>

### Cache bei Änderung des Aufwands wiederverwenden

Unter **Einstellungen → Codex → Modelle → Erweitert** standardmäßig aktiviert. Kann bei unterstützten Modellen die Cache-Nutzung beim Wechsel der Reasoning-Stufe verbessern. Das normale Prompt-Caching bleibt auch bei ausgeschalteter Option verfügbar.

[Funktionsweise und Einschränkungen (Englisch)](docs/GUIDE.en.md#reuse-cache-when-changing-effort)

<a id="update-and-uninstall"></a>

## Aktualisieren und deinstallieren

Suche dieses Plugin auf der DSH-Seite **Plugins** und verwende dort die Aktion zum Aktualisieren oder Deinstallieren. Befolge alle Anweisungen zum Neustart. Durch die Deinstallation dieses Plugins werden keine anderen Plugins entfernt.

<details>
<summary>Terminalbefehle</summary>

```sh
dsh plugin --profile web update dsh-codex-subscription@3.7.0
```

Nur ausführen, wenn du deinstallieren möchtest:

```sh
dsh plugin --profile web remove dsh-codex-subscription
```

</details>

<a id="troubleshooting"></a>

## Fehlerbehebung

<details>
<summary>In welchem Zusammenhang steht dies mit dem offiziellen Codex-Bundle (dsh-hooks-codex) in der Plugin-Liste?</summary>

Sie sind unabhängig voneinander und können gemeinsam installiert werden. Mit den offiziellen Hooks-Bundles kann DSH Hooks-Konfigurationen im Codex- und verwandten Stilen ausführen (Skripte, die vor und nach Tool-Aufrufen laufen). Dieses Plugin meldet dich mit deinem ChatGPT-Abo an und stellt Codex-Modelle, Kontingent, Suche, Bilder und Fernsteuerung per Smartphone bereit.

</details>

<details>
<summary>Kein dsh-Befehl auf deinem Computer?</summary>

Verwende in DSH **Plugins → Plugin hinzufügen** und füge den Paketnamen ein. Eine Einrichtung über das Terminal ist nicht erforderlich.

</details>

<details>
<summary>Mehrere DSH-Installationen oder ein fehlendes Plugin?</summary>

Installiere das Plugin in der DSH-Installation, die du tatsächlich verwendest. Führe Befehle für eine Installation über das Terminal in der vorgesehenen DSH-Umgebung aus und prüfe deren Profil. Lösche keine Profile und ändere nicht den PATH deines Systems, um eine Installation zu erzwingen.

</details>

<details>
<summary>Wie melde ich ein Problem?</summary>

Öffne nach dem Reproduzieren **Einstellungen → Codex → Telefon & mehr → Supportdiagnose** und wähle **Bericht erstellen**, dann **Bericht herunterladen**. Hänge JSON, Schritte und Versionsangaben an den [Fehlerbericht](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=install-problem.yml) an.

</details>

<details>
<summary>Benötige ich die Codex-Kommandozeile?</summary>

Die CLI wird nur für unabhängige Teilaufgaben mit Codex (Abo) benötigt. Chat, Bilder und native DSH-Teilaufgaben funktionieren ohne sie. [Anleitung zur Einrichtung und Deinstallation (Englisch) →](docs/GUIDE.en.md#codex-subtask-runtime)

</details>

<a id="positioning-and-boundaries"></a>
<a id="scope-and-support"></a>

<a id="project-and-support"></a>

## Projekt und Support

- **Nur ChatGPT-/Codex-Abo**, mit ausführlichen Funktionen: Kontingent und Prognosen, Bilder und Skizzen, Teilaufgaben, Diagnosedaten. Abos anderer Anbieter sind nicht Gegenstand des Projekts.
- **Fehler werden ausdrücklich gemeldet**: Anfragen weichen niemals stillschweigend auf einen anderen kostenpflichtigen Zugangsweg aus, und Kontingentzeiträume, die das Konto nicht zurückgibt, werden niemals erfunden.
- **Folgt den offiziellen DSH-Versionen**: Jede Version wird durchgängig (Installation, Start, Entfernung, Neuinstallation) mit offiziellen DSH-Kanälen wie latest und next getestet; verifizierte Versionen sind in den [Kompatibilitätshinweisen](docs/DEVELOPMENT.md#compatibility) festgehalten.
- Modelle, Kontingent und Funktionen hängen davon ab, was dein Konto tatsächlich zurückgibt; das ChatGPT-Backend und DSH können sich unabhängig voneinander ändern.

Dieses Community-Projekt ist weder mit DeepSeek oder OpenAI verbunden noch wird es von ihnen unterstützt.

- Verwende für Rückmeldungen zum Projekt das [Fehlerberichtsformular](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=install-problem.yml).
- Verwende für gezielte Produktvorschläge das [Formular für Funktionswünsche](https://github.com/WSL043/dsh-codex-subscription/issues/new?template=feature-request.yml).
- Gezielte Fehlerbehebungen und Kompatibilitätsverbesserungen sind willkommen; siehe [CONTRIBUTING.md](CONTRIBUTING.md) (auf Englisch).
- Diskussionen zu DSH-Plugins findest du unter [DeepSeek Harness Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- Lies [SECURITY.md](SECURITY.md) (auf Englisch), bevor du sensible Probleme meldest.

Wenn dir dieses Projekt nützlich ist, hilft der [Stern-Button](https://github.com/WSL043/dsh-codex-subscription/stargazers) anderen DSH-Nutzern, es zu finden.

<a href="https://star-history.com/#WSL043/dsh-codex-subscription&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=WSL043/dsh-codex-subscription&type=Date&theme=dark" />
    <img alt="Stern-Verlauf" src="https://api.star-history.com/svg?repos=WSL043/dsh-codex-subscription&type=Date" />
  </picture>
</a>

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md) · **Deutsch** · [Русский](README.ru.md) · [Português](README.pt.md) · [MITNC-1.0](LICENSE)

[![powered by dsh](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
