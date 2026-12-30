# Übergang und Rückfall · Abnahmeplan für 0.4b

[Übersicht](README.md) · [Bestand](Bestand.md) · [Zielschema](Datenmodell.md) · [Verträge](Beispiele.md)

**Plan, noch nicht ausgeführt.** Der produktive Pfad der lokalen Anwendung ist weiterhin 0.3. Weder die folgenden Schemaänderungen noch eine Umstellung des Datenbestands sind Teil der Modellprüfung. Vor Beginn ist die Freigabe des Modells erforderlich.

## 1 · Zuerst eine getrennte Probe

1. Kurz vor dem Probelauf den dann aktuellen Code beider Projekte markieren. Aus derselben Lesesicht einen PostgreSQL-Dump, das Tabelleninventar und die Dateizuordnung mit SHA-256, Größe und MIME gewinnen. Bei Änderungen während der Sicherung Schreibpause oder konsistente Momentaufnahme verwenden. Schlüssel und personenbezogene Berichte geschützt außerhalb von Git halten.
2. Studio und Testwebsite getrennt wiederherstellen. Eigenen Cluster, zufällige Zugangsdaten, separate Ports, Medienwurzel und Dateikopien verwenden. Vor jedem Schreibpfad Datenbank, Rolle, Host, Port und kanonischen Verzeichnispfad gegen erlaubte Testziele prüfen. Fehlende Konfiguration darf nicht auf den Arbeitsbestand zurückfallen. In 0.3 sind Port und Dateiwurzel noch festgelegt.
3. Dump in leere Datenbank mit passenden Rollen einspielen, Rechte prüfen. Alle Tabelleninhalte sortiert gegen Prüfsummen vergleichen. Dateien, Zuordnungen, nicht zugeordnete Dateien und frühere öffentliche URLs prüfen. Fehlende Datei oder unklare Herkunft protokollieren und Probe anhalten. Unbekannte Dateien weder löschen noch automatisch freigeben.
4. Eine 0.3-Referenz und eine unabhängige Migrationskopie aus genau dieser Sicherung bilden. Die Testwebsite mit der jeweiligen Quelle verbinden. Alle öffentlichen Antworten vorab archivieren, darunter Fehlerfälle. Bei Vergleich unterschiedlicher Testports nur die bekannte Origin abbilden. Für die Schlussprüfung alte URLs mit identischer Origin testen.
5. Zusätzlich synthetische Fälle in der Testkopie vorbereiten, etwa einen unveröffentlichten Beitrag, einen neueren Entwurf zu einem veröffentlichten Artikel, eine nur historisch freigegebene Datei und eine fremde Erweiterung. Die Ergebnisse getrennt vom realen Bestand auswerten.

## 2 · Ergänzen und nachvollziehbar übernehmen

Die Nummern sind ein Vorschlag. Die Dateien existieren noch nicht. Migrationen 001–003 bleiben unverändert. Derselbe Läufer kann in getrennten, prüfbaren Ausbauschritten eingesetzt werden. Für eine Umschaltung mit Kontrollpunkten den Datenlauf explizit vom SQL-Lauf trennen.

| Schritt | Operation | Freigabekriterium |
| --- | --- | --- |
| 004 · Struktur | Neue Spalten zunächst verträglich ergänzen. Typ und Altfassung für vorhandene Zeilen über konstante Spaltenwerte festlegen. Bei Revisionen dabei den Unveränderlichkeitstrigger respektieren. `released_at` historisch belassen, für künftige Vorbereitung nullable und ohne automatisches Jetzt. Neue Relationen und Staging-Zugriff ohne Delivery-Grants anlegen. | Ein alter Leser funktioniert weiterhin. Kein UPDATE auf historische Snapshots. |
| Inventar | Pro Dokument ID, Versionszähler, Status, Snapshot-Hash, Format, Zeiten und Importherkunft erfassen. `post.id`, Sprachen, Slugs und `revision_id` je Veröffentlichungszeile gegen ihren Eigentümer prüfen. | Beide Sprachen gehören derselben Revision desselben Beitrags. Fehlende Zuordnung, unterschiedliche Revisionen oder Duplikate blockieren. |
| Inhalte | Vorhandene Dokumente als `post` kennzeichnen. Alle Entwürfe samt unbekannten Feldern und alle historischen Revisionen unverändert erhalten. Reine Decoder lesen das Format von 0.3. Übernahme des aktuellen Entwurfs als neue Live-Fassung ist ausgeschlossen. | Zahl und Hash der ursprünglichen Dokumente, Zeitstempel, Revisionen und Versionsnummern stimmen. Neue Medien-Dokumente gesondert zählen. |
| Dateien | Je bisheriger Datei zunächst ein eigenes logisches Medium mit deterministischer, kollisionsgeprüfter ID und initialer Metadatenrevision zuordnen. Kein Zusammenlegen nach Dateiname oder Hash. Datei-ID, Schlüssel, Hash, Rechtezustand und `released_at` beibehalten. | Für jeden alten Privatpfad und jede lokale öffentliche URL existiert genau eine geprüfte Zuordnung. Kein neuer öffentlicher Zugriff auf private Medien. |
| Abhängigkeiten | Verweise rekursiv aus Entwürfen und den jeweiligen Revisionen extrahieren. Historische und aktuelle Verwendungen trennen. `teaserFrom` und `projectIds` zunächst gegen einen festgehaltenen Katalog der vorhandenen Website-Projekte prüfen. Bei Bedarf minimale typisierte Referenzdokumente mit Herkunft und Stand aufnehmen. | Kein verwaistes Ziel im ersten Release. Redaktionelle Konflikte mit Dokument, Sprache, Pointer und Fehlergrund melden. |
| Erstes Release | Aus `published_documents.revision_id` die Mitgliedschaft bilden. Nur zugehörige Medien- und notwendige Referenzrevisionen einschließen. Beide Routen, bestehende öffentliche Felder, `search_body`, `article_date` und MIME unverändert als erste v1-Ausgabe speichern. Parallel aus der Revision neu ableiten und Differenzen erklären. | Alle bisherigen Live-Paare erfasst. Kein Entwurf ohne Veröffentlichung. Historisches `updatedAt` aus der damaligen Projektion bewahren, auch wenn es nicht aus dem Snapshot rekonstruierbar ist. |
| 005 · Regeln | Erst nach vollständigem Backfill erforderliche NOT NULL-, FK-, Typ- und Eindeutigkeitsregeln validieren. Geschützte Lesesichten parallel prüfen. Erste Aktivierung und Umstellung der kompatiblen Views in einer Transaktion. | Leserrolle kann nur die erlaubten Projektionen lesen. Vorschau, Rohrevisionen und private Dateien bleiben gesperrt. |
| Beobachten | Alte Tabellen und geprüften 0.3-Code für die vereinbarte Rückfallfrist aufbewahren. Einen einzigen schreibenden Dienst verwenden. Abbau erst nach separat bestätigter Rückkehrprobe. | Keine stillen Fallbacks auf altes JSON und keine parallelen Redaktionen. |

Der **Projektkatalog** ist eine Übergangslösung. Ein Projektvideo in einer noch lokalen Hero-Section lässt sich ohne gesicherte Quelle nicht bytegenau zurückholen. Deshalb die passende Website-Fassung zusammen mit dem Release festhalten, lokale Projektquellen bei Änderungen erneut abgleichen und externe Medien als solche ausweisen. Mit dem späteren Seitenimport die stabilen IDs übernehmen und den Adapter entfernen.

### Wiederanlauf und Fehler

- Vor jedem Datenlauf einen reinen Prüfmodus mit Zählungen und Konfliktliste ausführen. Für jedes Objekt Quellschlüssel, Quellhash und Zielzuordnung in einem geschützten Laufprotokoll führen. Eindeutige Schlüssel und Inhaltsvergleich sind maßgeblich. Eine Wiederholung nutzt identische Zeilen erneut. Bei abweichendem Hash abbrechen und neu planen.
- Kleine Schritte transaktional ausführen. Ausgangsrelease mit deterministischer Importkennung aus dem validierten Manifest nur einmal anlegen. Vorbereitete Medien über private, unveränderliche Pfade schreiben. Nach Abbruch dieselben Prüfsummen verifizieren. Angefangene Kandidaten bleiben unsichtbar.
- Abbruch nach Medienzuordnung, nach Mitgliedschaft und unmittelbar vor Commit injizieren. Danach zweimal ausführen. Keine zusätzlichen Revisionen, Duplikate, Zeitverschiebungen, öffentlichen Dateien oder zweite Aktivierung. Den Verwendungsindex unabhängig neu aufbauen und auf Mengengleichheit prüfen.

## 3 · Vergleich und Umschaltung

| Prüfung | Erwartete Gleichheit bzw. Fehlerwirkung |
| --- | --- |
| Identitäten | IDs, Anker inklusive verschachtelter Sections, beide Slugs, Veröffentlichungs- und Änderungszeiten, Importherkunft, Medien-UUIDs, Konten und Berechtigungen |
| Server-API | Listenreihenfolge, Detail-JSON, `view=search`, MIME, private und öffentliche Medien, HEAD, fehlende/falsche Schlüssel, unerlaubte Methoden, ungültige Sprachen und 404. Externer HTTP-Client ohne Studio-Module. |
| Website | Startteaser, Blog, Navigation und Detail einschließlich externem Projektteaser, Empfehlungen und Sprachwechsel. Bilder tatsächlich laden, Hash und Maße prüfen. Direkte URL und Browsernavigation. |
| Suche und XML | DE/EN-Suchanfragen samt Rangfolge, Links und Ausschlüssen. Beide RSS-Feeds parsen, GUIDs, Zeiten, Tags und Medien vergleichen. Sitemap als eindeutige Menge mit kanonischen URLs und `lastmod` prüfen. |
| Veröffentlichung | Auf der laufenden Testwebsite neuen Beitrag mit Bildern freigeben, ändern, nur Entwurf speichern, neu veröffentlichen, altes Release aktivieren. Nach jedem Schritt dieselben Leser ohne neuen Build oder Neustart prüfen. |
| Störung | Fehlendes Medium, alte Entwurfsversion, kollidierende Route, unterbrochene Aktivierung, parallele Freigabe und Zugriff auf Vorschau. Die vorherige Ausgabe und Sichtbarkeit bleiben vollständig erhalten. |
| Werkzeuge | Bestehende Typprüfungen, Builds, Import-, Browser- und Integrationstests beider Projekte gegen die isolierten Ziele. Laborszenarien auf gemeinsame Kernmodule umstellen. Keine Regression im aktuellen Editor. |

Erst nach diesen Nachweisen eine neue Sicherung des inzwischen aktuellen Arbeitsbestands anlegen. Bearbeitungen kurz anhalten, seit dem Probelauf erfolgte Änderungen feststellen, Prüfmodus und Migration erneut ausführen. Bei jeder Differenz vor der Umschaltung anhalten. Ergebnisse, Mengen und aktives Release getrennt vom Probelauf protokollieren. Erst nach kurzem Lesetest die Redaktion wieder öffnen.

## 4 · Drei verschiedene Rückwege

1. **Fehler vor Aktivierung.** Transaktion zurückrollen, alten Lesepfad beibehalten. Private Kandidaten nach Diagnose erneut prüfen oder gezielt verwerfen. Ein fehlgeschlagener Versuch darf weder `released_at` setzen noch eine Generation verbrauchen, auf die sich ein Leser verlassen müsste.
2. **Inhaltlicher Fehler nach Aktivierung.** Unterstützte frühere Freigabe einschließlich aller Dateien, Projektabhängigkeiten und Leserkompatibilität verifizieren. Über dieselbe Generationenkontrolle als Ganzes aktivieren. Wiederkehr der ursprünglichen API-, Medien-, Such- und Feed-Ausgabe beweisen. Eine einzelne Seite dagegen als neuen Entwurf aus alter Revision übernehmen und regulär freigeben.
3. **Technischer Rückfall auf 0.3.** Schreibzugriffe sperren. Zuerst den neuen Zustand vollständig separat sichern und Änderungen seit dem Wechsel ausweisen. Die gesicherte 0.3-Version mit zugehöriger Website, DB und Medien in einem anderen Ziel wiederherstellen. Prüfsummen, Zähler, Berechtigungen und HTTP-Vergleich wiederholen. Erst dann kontrolliert auf diese Instanz umschalten. Nie 0.3 gegen eine inzwischen veraltete Projektion weiterarbeiten lassen. Spätere Änderungen, die 0.3 nicht darstellen kann, bleiben geschützt im jüngeren Bestand und werden nach Korrektur bewusst zusammengeführt.

Die lokalen Sicherungen sind kein Ersatz für ein zweites unabhängiges Medium. Ein späterer Produktionswechsel braucht gesonderte Freigaben, eine leere Testumgebung, einen geprüften Restore, eine Vergleichsphase und einen eigenen Umschaltplan gemäß [Entwicklungsplan](Spatial-Studio-Entwicklungsplan-0.4.md).
