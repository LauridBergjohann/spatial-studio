# Bausteine und Medien

Der Katalog in `src/lib/catalogue.ts` gilt für Beiträge, Seiten und die Kinder von Rastern. Die Schlüssel sind gegen `SectionTypeMap` geprüft. `npm run test:catalogue` erzeugt ohne externe Daten für jeden Typ eine Probe. Die öffentliche Ausgabe läuft durch eine separate Feldauswahl, anschließend erhalten nur die ausgewählten Rollen öffentliche URLs. Ein unbekanntes Zusatzfeld bleibt im Entwurf. Eine unbekannte Section verhindert die Aktivierung.

## Redaktion

1. Seite oder Beitrag öffnen. In der Gliederung nach einem Anker, Typ oder Titel suchen. Die Auswahl bietet Bausteine in Gruppen an. Die Textsprache wechselt zwischen DE und EN. Reihenfolge, Anker und Layout gelten gemeinsam. Über die Pfeile ist Sortieren per Tastatur möglich.
2. Unter Gestaltung Breiten und Abstände festlegen. Bei einem Raster die Spalten je Größe oder gemeinsam ändern. Ein leeres Feld erbt die Breite. Anfangskarten beziehen sich auf den Schlüssel der Karte. Für Medien die Rolle am jeweiligen Feld wählen. Bei Übersetzungen nur die beabsichtigte Sprache ändern.
3. Eine Dokumentfolge unter **Bild und Text** aus einzelnen Seiten zusammenstellen. Eine PDF-Quelle ist optional und privat. Ein öffentlicher Download erfordert die separate Wahl. Nach dem Entfernen bleibt ein früher freigegebener Link aus historischen Ständen gültig. Für einen Widerruf die betreffende Datei in der Mediathek sperren. Betroffene ältere Stände lassen sich dann nicht wieder aktivieren.
4. Eine Ereignisaktion auf den Abschnitt der Veröffentlichung richten. Ohne eigenes Medium übernimmt die Zeitachse die Seitenfolge der ausgewählten Zielrevision. Beim Umbenennen bleibt ein Alias. Ein eigenes Bild übersteuert die Vererbung. Mit **Vorschau wieder vom Ziel übernehmen** zurückwechseln.
5. Die Schnellansicht prüft den Aufbau. Für die Freigabe den gespeicherten Stand in der geschützten Website-Vorschau prüfen. Neue Versionsstände bei Konflikten gesondert vergleichen. In der Freigabe nur gewünschte Dokumente wählen und auch die neu berechneten Ausgaben aufklappen. Der Rücksprung wechselt die gesamte öffentliche Auswahl. Entwürfe bleiben bestehen.

## Verträge

| Gruppe | Typen | Besondere Prüfung |
| --- | --- | --- |
| Text | heading, richText, panel, code | Strukturierte Einführung hat Vorrang. Markdown-Links werden über Parserpositionen verarbeitet. Quelltext wird als Text gerendert. |
| Medien | hero, image, comparison, video, videoChapters | Bildmaße kommen aus der konkreten Datei. Ein Projektvideo kann auch im Beitrag erscheinen. Kapitel beginnen bei null und steigen streng an. |
| Medienkombinationen | mediaText, mediaGrid | Dokumentseiten, Bild, Video und Aktionen. Nur aktive Zweige gelangen in die Ausgabe. |
| Listen | features, cardGrid, carousel, timeline | IDs, Anfangskarte, Verweise, Filter und geerbte Vorschau. |
| Struktur | grid | Reihenfolge, Breiten, verschachtelte Bausteine und eindeutige Anker über alle Blöcke. |

`tests/source-contract.ts` braucht die unabhängige lokale Website-Kopie. `tests/publications.ts`, `tests/project.ts` und `tests/components.ts` sind schreibende Browser- bzw. Integrationstests ausschließlich für Wegwerfkopien mit getrennten Servern. Die Kapitelprobe beobachtet die Zuweisung der Sprungzeit im Originalrenderer ohne Netzwerkabruf der Filme.
