> **Historischer Architekturstand 0.4a** · Für die Implementierung gelten [0.4b](Kern-0.4b.md), [Übernahme](Wechsel.md) und der [aktualisierte Plan](Spatial-Studio-Entwicklungsplan-0.4b.md).

# Spatial Studio 0.4a · Modellprüfung

**Entscheidungsvorlage.** Redaktion und Auslieferung bleiben auf 0.3. Im [Labor](../../lab/0.4a/) sind die wichtigsten Regeln getrennt von den Anwendungsdaten ausführbar. Der nächste Schritt ist die gemeinsame Bewertung.

| Einstieg | Inhalt |
| --- | --- |
| [Datenmodell mit zwei Mermaid-Diagrammen](Datenmodell.md) | Identität, Revisionen, Medien, Referenzen, Tabellen, Schlüssel, Indizes und Freigabeprotokoll |
| [Vier Beispiele und API-Verträge](Beispiele.md) | Eingaben, Ergebnisse, Negativfälle, Testbefehle und Grenzen des Nachweises |
| [Ist-Zustand und Zuordnung](Bestand.md) | SQL, Dienste, Integration, Website, Svelte- und TypeScript-Quellen, Medien und abgeleitete Inhalte |
| [Migration und Rückfall](Migration.md) | Reihenfolge, Wiederanlauf, Vergleich, Umschaltbedingungen und drei Rückwege |
| [Auftrag](CODEX-Spatial-Studio-0.4.md) und [Entwicklungsplan](Spatial-Studio-Entwicklungsplan-0.4.md) | Unveränderter Projektkontext aus dem Auftrag einschließlich vollständiger Bestandsliste |

## Was wir vor 0.4b entscheiden sollten

| Entscheidung | Empfehlung | Auswirkung |
| --- | --- | --- |
| Umfang eines Releases | Eine vollständige Liste unveränderlicher Revisionen, beide Sprachen gemeinsam, ein aktiver Zeiger | Ein einzelner Beitrag und eine komplette Websiteänderung nutzen denselben Weg. Fehlende Pflichtübersetzungen blockieren beide Sprachfassungen. |
| Identität und Medien | Logisches Medium als Dokument, bestehende Asset-UUID als Dateiversion, Auswahl pro Verwendung | Kein ungewollter globaler Austausch. Die Redaktion muss gemeinsame Updates ausdrücklich auswählen. Eine vormals öffentliche URL bleibt beim normalen Rücksprung lesbar. |
| Datenform | Relationale Integrität für Identität, Routen, Fundstellen und Freigaben. Typisierte JSONB-Blöcke für die verschiedenen Inhalte. | Neue Section-Typen brauchen gewöhnlich keine neue Tabelle. Neue Integritätsregeln und effiziente Abfragen können weiterhin SQL-Änderungen erfordern. |
| Seiten und Navigation | Vollständige Sprachpfade, unabhängige Hauptposition und separate Menüs | Ein Umzug verändert URLs nur nach bewusster Auswahl. Der Editor muss Folgen und Weiterleitungen anzeigen. |
| Modellversionen | Kompatible Paketversionen zusammen festlegen, Platzierungen bei der Szene halten | Ein Paketwechsel ist für alle Nutzer desselben Objekts sichtbar. Eine Szene kann das Objekt unabhängig versetzen. |
| Zeit und Aufbewahrung | Zunächst vollständige Ausgaben und alle unterstützten Rücksprungstände lokal behalten | Einfache Prüfung und zuverlässiger Rückweg. Speicherbedarf messen, bevor Löschfrist, Rechte-Widerruf und Aufräumregeln festgelegt werden. |
| Übergangsquellen | Projektverweise gegen die passende Website-Version prüfen und später vollständig übernehmen | Das bestehende Blogvideo funktioniert weiter. Externes Videomaterial bleibt bis zur eigenen Sicherung von seinem Anbieter abhängig. |

## Entwicklungspfad

0.4b übernimmt zunächst nur die bestätigten Kernfunktionen für den Blog. 0.5 ergänzt die Mediathek und die Ableitungsprofile. 0.6 führt Seiten, Weiterleitungen und Menüs ein. 0.7 erweitert das Typenverzeichnis und die globalen Einstellungen. 0.8 nutzt typisierte Einträge und begrenzte Abfragen für Sammlungen. 0.9 ergänzt Szenen, Objekte und technische Pakete. 0.10 prüft die gesamte Integration ohne frühere Ersatzquellen einschließlich lokalem CLI-Entwurf mit Versionsprüfung. Veröffentlichen bleibt eine bewusste Benutzeraktion. Testumgebung und Produktion folgen erst nach gesonderter Entscheidung.

Die privaten Sicherungs- und Prüfprotokolle verbleiben außerhalb des Repositorys. Die vorliegende Dokumentation beschreibt die Architektur und enthält synthetische Laborbeispiele.
