# Freigabe und Auslieferung

## Was zum Stand gehört

Die Quelldaten bleiben in der bestehenden Installation. Eine redaktionelle Auswahl nennt Dokument und Ausgangsversion. `prepare` ergänzt die benötigten Dateibezüge und verwendet für andere Dokumente die zuletzt aktivierten Revisionen. Die Reihenfolge ist wichtig. Zuerst werden Ziele und Adressen aufgelöst, dann Modelle und Listen, dann Szenen und zuletzt Bildgrößen. Eine gemeinsame Datei für mehrere Platzierungen bleibt dieselbe unveränderliche Datei.

Vorbereiten, privater Vergleich und Auslieferung benutzen die gespeicherten Ergebnisse. Das Manifest enthält die Auswahl, die Mitglieder, Routen, Adressansprüche, Dateizeiger und die Ausgaben beider Sprachen. Bei räumlichen Änderungen enthält die Auswahl zusätzlich die beim Prüfen gesehenen Versionsnummern der verknüpften Dokumente. Die Versionsnummern übernehmen keine fremden Entwürfe. Beim Aktivieren werden sie mit Sperren erneut geprüft. Bei Konflikten den Dialog schließen, neu laden und die Auswahl nochmals prüfen. Eine inzwischen geänderte aktive Generation erfordert ebenfalls einen neuen Vergleich. Ein Rücksprung verwendet den versiegelten Stand und erhält die Arbeitsversionen.

Der Vergleich nennt hinzukommende und entfallende Datei-IDs. Entfallen bedeutet, dass die Datei im vorgeschlagenen Stand nicht mehr benötigt wird. Bereits ausgelieferte Dateien und historische Verwendungen bleiben geschützt. Die Übersicht der Szenen nennt betroffene Seiten je Sprache, Kamera, Platzierungen, Ziele, Rückwege und lokale Ausnahmen. Die detaillierte Felddifferenz bleibt aufklappbar.

## API

Der [Developer-Bereich](Developer.md) dokumentiert die sieben Leseoperationen inklusive eigener Sammlungen. Die OpenAPI-Spezifikation und das Abfrageformular nutzen dieselbe Operationsliste.

Die serverseitige Website-Integration verwendet für den gewählten Pfad `GET /api/v1/site?locale=de&path=` mit der vorhandenen Leseberechtigung. Die Projektion liest in einer SQL-Anweisung einen Stand. `generation` bezeichnet den Aktivierungsvorgang. Ein Rücksprung auf dieselben Daten erzeugt eine neue Generation. Neue Felder sind optional.

| Feld im Seitenobjekt | Verwendung |
| --- | --- |
| `spatial.version`, `key`, `profile` | Vertrag, Abschnitt und unterstützter Typ |
| `spatial.scene` | Kameras, Umgebung und sichtbare Platzierungen mit aufgelösten Zielen und Ressourcen |
| `spatial.rules` | Aktive Profile, Auslöser, gemeinsame IDs, Ziel und Rückweg |
| `spatial.surfaces`, `spatial.portal` | Materialfenster und Hintergrundebenen |
| `returnStage` | Kontext für Rückfahrt, Fotos oder Panorama aus demselben Stand |
| `modelEnvironment` | Raum der Modell-Detailansicht |
| `srcset`, `sizes` | Breitenkandidaten zur ausgewählten Bildversion |

Eine Website mit serverseitigem Abruf behandelt den Leseschlüssel als Geheimnis. Sie liest ihn nur im Serverprozess, reicht nur die verwendeten Inhalte an den Browser und setzt für das Standsignal der Bühne `stageGeneration` aus derselben Antwort. Die lange Lebensdauer einer 3D-Instanz ist keine Freigabe zur Wiederverwendung einer alten redaktionellen Auswahl. Bei generierten SSR-Seiten und beim Vorladen gelten dieselben Regeln.

Eine Modellplatzierung verweist auf die im selben Paket enthaltene Modellkennung. Die Website verbindet sie mit dem bereits vorhandenen Modelladapter. Die Übersicht erhält nur die zum Aufbau der Bühne nötigen Modellangaben. Inspektionsdaten und Bauanleitungen lädt die Detailansicht über die gebundenen Dateiversionen. Die Listen für Suche, RSS und Sitemap enthalten keine Szenen. Bei einem Wechsel des Standes zwischen Quelle und vorausgeladener Zielszene wird keine gemeinsame Objektfahrt aus unterschiedlichen Generationen zusammengesetzt.

Die Website kennt weiterhin den Renderer, Shader, Licht- und Materialprofile, die technische Breitenanpassung der Kamera, die Komposition der Landschaft, die Geometrie der Monitorflächen, die Komponenten für Bauanleitung und Inspektion und die Unterstützung früherer Verträge. Die Inhalte einer 0.9-Szene kommen aus der gewählten Ausgabe. Eine nicht erreichbare Studio-API ist ein Lieferfehler. Frühere Datenpfade setzen einen erkannten älteren Vertrag voraus.

## Betriebsgrenzen

Normale Lesezugriffe enthalten ausschließlich aktivierte Daten. Die skriptfreie Vorschau ist an Sitzung und Kandidat gebunden. Die interaktive Arbeitsansicht hat eigene geschützte Abrufe. Die Prüfung kontrolliert Hashes und technische Pakete beim Vorbereiten und beim Aktivieren. Fehlende Dateien vor der Freigabe aus der passenden Sicherung wiederherstellen und neu prüfen. Bei einer Dateisperre nur auf einen intakten und zugelassenen Stand wechseln. Für einen vollständigen Versionswechsel Anwendung, Datenbank, Rechte, Konfiguration und Medien zusammen wiederherstellen.

Die Medienantworten behalten `private, no-store` bei. Eine Dateiversion kann gesperrt werden, auch wenn ihre URL unveränderlich ist. Frühere statische Bilder konnten beim zweiten Besuch aus dem Browsercache kommen. Diese Übertragungskosten sind bei der Umstellung auf Studio zu berücksichtigen. Die Geometrieinstanzen und ihre Freigabe innerhalb der Bühne bleiben Aufgabe des Renderers. Eine dauerhafte Cache-Freigabe würde eine eigene Entscheidung zum Widerruf erfordern.
