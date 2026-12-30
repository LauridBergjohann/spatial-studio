# Codex-Auftrag · Spatial Studio 0.4

## Auftrag und Entscheidungspunkt

Entwickle Spatial Studio 0.3 zum gemeinsamen Kern eines Headless CMS weiter. Ich möchte später alle redaktionellen Inhalte von bergjohann.com einschließlich Navigation, Medien, Sammlungen und räumlicher Szenen in Studio pflegen. Die Website soll weiterhin schlank bleiben und Inhalte mit SvelteKit, Page Sections und Spatial Elements darstellen.

Lies vor Beginn den beiliegenden [vollständigen Entwicklungsplan](Spatial-Studio-Entwicklungsplan-0.4.md) einschließlich der Bestandsliste. Nutze das Zielbild bis 1.0, um das Modell zu prüfen. Der Umsetzungsumfang dieses Auftrags endet bei 0.4.

| Phase | Ergebnis | Wann ausführen |
| --- | --- | --- |
| **0.4a** | Gesicherter Ausgangsstand, geprüftes fachliches Modell, ausführbare Beispiele, Migrations- und Rückfallplan | Jetzt selbstständig vollständig bearbeiten. Danach Ergebnisse zur gemeinsamen Prüfung vorlegen und anhalten. |
| **0.4b** | Gemeinsamen Kern implementieren, Bestand aus 0.3 übernehmen und Regressionstests bestehen | Erst nach meiner ausdrücklichen Freigabe des Modells. Danach bis zur lokalen Abnahme selbstständig umsetzen. |

Der Entscheidungspunkt schützt den funktionierenden Stand von 0.3. In 0.4a werden alle technischen Versuche mit isolierten Daten durchgeführt. Die Freigabe von 0.4b gilt für die lokale Umsetzung. Sie ist keine Erlaubnis für einen öffentlichen Push oder ein Deployment.

## 1. Repository und Sicherung vor dem Umbau

**Öffentliches GitHub-Repository** · [LauridBergjohann/spatial-studio](https://github.com/LauridBergjohann/spatial-studio)  
**Git-URL** · `https://github.com/LauridBergjohann/spatial-studio.git`

Bei der Prüfung am 30.12.2026 enthielt GitHub auf `main` nur die README im [Initial-Commit `6c763d0`](https://github.com/LauridBergjohann/spatial-studio/commit/6c763d0f852fbb24ea4c16ceefe31bf48092feb9). **Arbeite im vorhandenen lokalen Studio-Repository mit der Implementierung von 0.3.** Ermittle zunächst den aktuellen Stand. Ein eventuell inzwischen geänderter Remote hat Vorrang vor dieser Momentaufnahme.

1. Prüfe Projekthinweise, Git-Wurzeln, Status, Branches, ungesicherte Arbeit, Remotes und Historie. Halte den lokalen Ausgangscommit fest. Sichere auch relevante unversionierte Änderungen geschützt außerhalb der Arbeitsverzeichnisse. Markiere den geprüften Basisstand lokal und erhalte die zugehörigen Commits. Vermeide Reset, Clean, erzwungenen Checkout und das Überschreiben lokaler Arbeit.
2. Richte das genannte Ziel als `origin` ein, falls noch kein solcher Remote existiert. Bei abweichendem `origin` erhalte ihn und verwende für das geprüfte Ziel einen eindeutigen zusätzlichen Remote-Namen. Lies den Remote-Stand ein. Prüfe gemeinsame Vorfahren und Unterschiede. Verwende einen eigenen lokalen Arbeitsbranch, beispielsweise `feat/0.4-content-core`.
3. Bereite die spätere Quellcodesicherung vor. Erhalte lokale und entfernte Commits. Bei getrennten Historien erprobe die Zusammenführung auf einem separaten lokalen Integrationsbranch. Bewahre die lokale Projektdokumentation und den README-Commit. Prüfe vor jeder späteren Veröffentlichung auch ältere erreichbare Commits auf Zugangsdaten, persönliche Entwürfe, Uploads, Datenbankdateien und Backups. Bei Funden dokumentiere nur Art und Fundstelle. Schlage einen sauberen Export auf Basis des Remote-Commits vor. Keine Historie umschreiben. Keine Pushes, öffentlichen Issues, Pull Requests oder Releases in diesem Auftrag.
4. Verwende `bergjohann-com-studio-test` aus 0.2 und 0.3 für Integrationsprüfungen. Sichere deren Änderungen separat. `bergjohann-com`, `page-sections` und `spatial-elements` bleiben ausschließlich lesbare Referenzen. Keine Änderungen, Builds oder Installationen in diesen Originalen.
5. Sichere Datenbank und zugehörige Medien mit Zuordnung und Prüfsummen außerhalb von Git. Stelle beides in einer eindeutig getrennten lokalen Umgebung wieder her und prüfe Stichproben auf Vollständigkeit. Dokumentiere alle reproduzierbaren Befehle ohne Geheimnisse. Verwende für Tests eigene Verbindungen, Ports, Speicherpfade und Schlüssel. Überprüfe die Ziele vor jedem schreibenden Schritt.

Kläre mögliche Remote-Probleme getrennt von der Modellanalyse. Arbeite bei fehlendem GitHub-Zugriff lokal weiter. Halte Sicherungslücken sichtbar und lasse den Arbeitsbestand unberührt.

## 2. Phase 0.4a · Ist-Zustand und Zielmodell

### Tatsächliche Implementierung untersuchen

Lies Datenbankschema, Migrationen, Domainschicht, Authentifizierung, Veröffentlichung, Medienzugriff, Import, Delivery API und Tests. Gleiche die lokale Website-Kopie mit dem Anhang des Entwicklungsplans ab. Erfasse auch redaktionelle Daten in TypeScript und Svelte. Unterscheide pflegbare Inhalte, erzeugte Ausgaben und ausführbare Darstellungslogik.

Erstelle eine Zuordnung von 0.3 zum Zielmodell. Gib pro vorhandener Struktur an, was erhalten, ergänzt, abgelöst oder nur abgeleitet wird. Begründe neue Tabellen, Beziehungen und Indizes anhand konkreter Anwendungsfälle. Verwende die bestehende Datenbanktechnik und die SvelteKit-Anwendung weiter.

### Folgende Entscheidungen müssen im Entwurf nachvollziehbar sein

- Stabile Identitäten für Inhalte und Medien. Unterscheide Inhalt, Entwurf, unveränderliche Revision und veröffentlichten Stand. Schütze vor konkurrierendem Überschreiben.
- Ein gemeinsamer DE/EN-Aufbau mit übersetzbaren Feldern, Sprachpfaden und abweichenden Medien. Bewahre bestehende öffentliche IDs, Section-Anker und RSS-GUIDs.
- Relationale Regeln für Eindeutigkeit, Identität und Beziehungen. Typisierte, validierte und versionierte JSONB-Daten für variable Inhalte. Trenne Datenbankmigration, Inhaltsformat und API-Version.
- Verweise auf Inhalte, Sections und Medien mit Fundstelle und Verwendungsnachweis. Leite das Verzeichnis der Verwendungen aus den eigentlichen Inhalten ab. Behandle normale gegenseitige Links anders als rekursiv eingebettete Inhalte.
- Seitenbaum, lokalisierte URLs, Weiterleitungen und Menüs mit getrennten Zuständigkeiten. Ein Menüeintrag kann verschwinden, während die Seite erreichbar bleibt.
- Logisches Asset, Dateiversion, erzeugte Variante und konkrete Verwendung. Unterscheide außerdem Modellressource, räumliches Objekt, Platzierung und Szene.
- Ein Release legt die wirksamen Revisionen und Medienversionen fest. Beschreibe, wie eine einzelne Änderung und eine gemeinsame Freigabe mehrerer Inhalte dieselbe Logik verwenden. Zeige, wie Vorschau, Aktivierung und Rücksprung mit denselben Daten funktionieren.

### Vier ausführbare Nachweise

Nutze kleine synthetische Testdaten, die die realen Fälle abbilden. Verwende die vorhandene Testinfrastruktur. Teste tatsächliche Modellregeln, Auflösung und Validierung. Reine JSON-Beispiele oder vorgegebene erwartete Rückgaben reichen nicht.

| Fall | Nachweis |
| --- | --- |
| 1 · Blog und geteilte Bilder | Titelbild und Vergleich eines Beitrags verwenden Tag- und Nachtbild. Eine zweite Seite verwendet eines der Bilder. Ersetze eine Verwendung gezielt. Frühere Freigaben und die zweite Seite behalten ihre bisherige Dateiversion. Der Verwendungsnachweis nennt die richtigen Fundstellen. |
| 2 · Werdegang und Publikation | Ein Timeline-Ereignis verweist auf eine bestimmte Section der Publikationsseite. DE und EN erhalten passenden Pfad, Anker und Dokumentvorschau. Ein Pfadwechsel behält das Ziel. Das Entfernen der referenzierten Section erzeugt vor der Freigabe einen konkreten Fehler. |
| 3 · Neue Unterseite und Menü | Veröffentliche im Test zwei Sprachpfade und den Menüeintrag gemeinsam. Prüfe Kollisionen, reservierte Routen, Weiterleitungsschleifen und konkurrierende Freigaben. Bei einem Fehler bleibt die alte Ausgabe vollständig aktiv. |
| 4 · VW T3 in zwei Szenen | Eine gemeinsame Modellressource erscheint auf dem Schreibtisch und in der Werkstatt. Eine geänderte Platzierung betrifft nur eine Szene. Eine unvollständige Ressourcengruppe blockiert die Freigabe. Ein Rücksprung stellt die frühere Kombination wieder her. |

Ergänze einen Test für eine alte Inhaltsversion und einen neuen Section-Typ ohne zusätzliche Section-Tabelle. Zeige, dass beim Lesen einer alten Revision keine historischen Daten verändert werden. Prüfe, wie ein älterer Client mit einem unbekannten Typ sicher umgeht.

### Übergabe nach 0.4a

Lege die Architekturentscheidungen und ein lesbares Mermaid-Datenmodell, die Zuordnung von 0.3 zum Zielmodell, Beispielobjekte, API-Beispiele sowie einen schrittweisen Migrations- und Rückfallplan in der Studio-Dokumentation ab. Verwende relative Links und synthetische Daten. Lege auch den vollständigen Entwicklungsplan und diesen Auftrag als Projektkontext im selben Dokumentationsordner ab. Erhalte ihre gegenseitigen Links. Trenne dauerhaft gültige Architekturentscheidungen von den privaten lokalen Ergebnissen der Sicherungsprüfung.

Erstelle sinnvolle lokale Commits. Berichte mir auf Deutsch über die nachgewiesenen Ergebnisse, den Sicherungsstand, die vorgesehenen Datenbankänderungen und verbleibende Risiken. Nenne zu offenen Entscheidungen jeweils deine Empfehlung und deren Konsequenz. **Beende 0.4a hier und warte auf meine Modellfreigabe.**

## 3. Phase 0.4b · Nach der Modellfreigabe

Übernimm meine Entscheidungen in die Dokumentation. Prüfe, ob sich Quellcode, Datenbank oder Medien seit 0.4a geändert haben. Erneuere die Sicherung und den Vorher-Vergleich unmittelbar vor der Migration.

1. **Kern implementieren.** Schließe die bestätigten Lücken mit kleinen, versionierten Migrationen. Implementiere die vereinbarten Typen, Revisionen, Medienbezüge, Referenzprüfung, Sprachpfade und Release-Zuordnung. Verwende produktionsfähige gemeinsame Module für die vier Tests. Belasse die bestehende Blogbedienung funktionsfähig.
2. **Bestand übernehmen.** Migriere zuerst eine wiederhergestellte 0.3-Kopie. Überführe die aktuell freigegebenen Fassungen in ein erstes Release. Erhalte abweichende Entwürfe, unveröffentlichte Beiträge, ältere Revisionen, Zeitstempel, Nutzerkonten, bisherige IDs, Medien und funktionierende URLs. Protokolliere fehlende Zuordnungen. Löse Konflikte niemals durch stilles Überschreiben.
3. **Freigabe absichern.** Bereite Daten und Dateien vor der Aktivierung vor. Prüfe vollständige Referenzen und den erwarteten vorigen Stand. Aktiviere den neuen Stand atomar in PostgreSQL. Die öffentliche Ausgabe darf keine vorbereiteten Entwürfe enthalten. Halte den serverseitigen Delivery-Leseschlüssel und den geschützten Vorschauzugriff getrennt.
4. **Kompatibilität belegen.** Vergleiche die echte Ausgabe von 0.3 und 0.4 für beide Sprachen. Prüfe Teaser, Artikel, Bilder, Navigation zum Blog, Suche, beide RSS-Feeds samt GUIDs, Sitemap und HTTP-Fehlerfälle. Behalte den bestehenden Vertrag unter `/api/v1` kompatibel. Nutze einen unabhängigen HTTP-Client und die gebaute Website-Kopie ohne Studio-Sitzung.
5. **Fehler und Wiederanlauf testen.** Wiederhole die Migration. Simuliere einen Abbruch, eine fehlende Datei und eine konkurrierende Änderung. Prüfe, dass keine Duplikate oder zusätzlichen historischen Freigaben entstehen. Spiele den Rücksprung eines Inhaltsreleases und die Wiederherstellung der 0.3-Datenbank samt Medien getrennt durch.
6. **Lokalen Arbeitsbestand umstellen.** Erst nach erfolgreicher Probe, aktuellem Backup und vollständigem Vergleich umstellen. Bevorzuge einen Wechsel auf einen verifizierten neuen Datenbestand bei erhaltener 0.3-Kopie. Berücksichtige zwischenzeitliche Änderungen. Bei unklarer Datenlage lasse den bisherigen Bestand aktiv und arbeite die offenen Punkte in der Kopie ab. Entferne keine alten Datenbestände.
7. **Abnehmen.** Veröffentliche einen Testartikel mit Bildern in der isolierten Umgebung, bearbeite ihn als Entwurf, veröffentliche erneut und reaktiviere den vorigen Stand. Überprüfe jedes Mal die laufende Testwebsite einschließlich Suche, RSS und Sitemap ohne erneuten Website-Build oder Neustart. Führe die passenden Typprüfungen, Tests und Builds aus.

## 4. Abschluss von 0.4

Liefere lokale Commits, Übersicht der Schemaänderungen, Vorher-nachher-Bericht mit tatsächlichen Anzahlen, Ergebnisse der Wiederherstellungsprobe, Startbefehle und einen kurzen manuellen Test. Trenne getestete Ergebnisse von Annahmen. Zeige, welcher Datenstand aktiv ist und wie der frühere Zustand wiederhergestellt werden kann. Melde den lokalen Git- und GitHub-Stand getrennt.

Ein etwaiger Website-Patch bleibt getrennt vom Studio-Repository und wird nicht auf das Original angewendet. Prüfe, dass alle Original-Repositories ihren vorherigen Stand haben.

Die vollständigen Oberflächen für Mediathek, Seitenbaum, Sammlungen und Szenen folgen ab 0.5. In 0.4 genügen ihre Modellregeln und ausführbaren Beispiele. Keine Arbeiten an der Produktivumgebung, keine Cloud-Einrichtung und keine Änderung der Originalwebsite.
