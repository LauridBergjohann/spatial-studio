# Datenmodell zur Entscheidung · 0.4a

[Übersicht](README.md) · [Bestand](Bestand.md) · [Beispiele und Verträge](Beispiele.md) · [Übergang](Migration.md)

**Vorschlag.** Eine ID bezeichnet dauerhaft ein redaktionelles Objekt. Die bearbeitbare Fassung liegt beim Dokument. Ein Release wählt je enthaltenem Dokument genau eine unveränderliche Revision und je Medienverwendung genau eine Dateiversion. Ein einziger Wechsel aktiviert die vorbereitete Ausgabe für beide Sprachen. Die nächste Veröffentlichung beginnt beim aktiven Stand und übernimmt nur die bewusst gewählten Änderungen.

Das folgende Schema ist ein Entwurf für dieselbe PostgreSQL-Datenbank. Die Anwendung bleibt auf 0.3. Durchgezogene Kanten zeigen Beziehungen, die Beschreibung unter den Diagrammen präzisiert alternative Schlüssel und bedingte Verweise. Die kurzen Labels sind die vorgeschlagenen SQL-Namen.

## 1 · Identität und Veröffentlichung

```mermaid
erDiagram
    documents ||--o{ document_revisions : versioniert
    document_revisions ||--o{ release_members : fixiert
    releases ||--o{ release_members : enthaelt
    releases ||--o{ activations : wechselt
    activations ||--o| active_release : gilt
    release_members ||--o{ release_outputs : liefert
    release_members ||--o{ release_routes : belegt
    documents {
        text id PK
        text kind
        int version
        int draft_format
        jsonb draft
    }
    document_revisions {
        bigint id PK
        text document_id FK
        int version
        int format
        jsonb snapshot
    }
    releases {
        uuid id PK
        bigint base_generation
        text resolver_version
        text manifest_digest
    }
    release_members {
        uuid release_id PK,FK
        text document_id PK,FK
        bigint revision_id FK
    }
    release_outputs {
        uuid release_id PK,FK
        text document_id PK,FK
        text locale PK
        text projection PK
        jsonb payload
    }
    release_routes {
        uuid release_id PK,FK
        text locale PK
        text path PK
        text document_id FK
        text destination
    }
    activations {
        bigint generation PK
        uuid release_id FK
        timestamptz activated_at
    }
    active_release {
        boolean singleton PK
        bigint generation FK
    }
```

Eine Seite muss keinen Menüeintrag besitzen. Ein unveröffentlichter Inhalt muss keinem Release angehören. Ein aktives Release kann nach vielen weiteren Veröffentlichungen erneut aktiviert werden. Pro Generation gibt es genau eine Aktivierung und im laufenden Betrieb genau eine Zeile in `active_release`.

## 2 · Dateien und Fundstellen

```mermaid
erDiagram
    documents ||--o{ assets : "als Medium"
    assets o|--o{ assets : "Quelle einer Variante"
    documents ||--o{ content_refs : "Quelle"
    document_revisions o|--o{ content_refs : "bei Revision"
    documents o|--o{ content_refs : "Inhaltsziel"
    assets o|--o{ content_refs : "Dateiziel"
    release_members ||--o{ release_files : "verwendet"
    assets ||--o{ release_files : "fixierte Bytes"
    assets {
        uuid id PK
        text media_id FK
        text storage_key UK
        text digest
        uuid derived_from FK
        text recipe
    }
    content_refs {
        text source_id FK
        int source_version
        bigint revision_id FK
        text pointer
        text role
        text target_id FK
        text anchor
        uuid file_id FK
    }
    release_files {
        uuid release_id PK,FK
        text document_id PK,FK
        text pointer PK
        text slot PK
        uuid file_id FK
    }
```

Das logische Medium ist ein Dokument vom Typ `media`. Damit erhalten Rechte, Quellenangaben, Alternativtexte und Übersetzungen denselben Entwurfs- und Versionsschutz wie Beiträge. `assets` behält den vorhandenen Namen und die UUID jeder **Datei**. Ein Upload legt eine weitere Zeile an. Er ändert keine Verwendungen.

## 3 · Welche Regeln gehören wohin?

### A1 · Relationaler Kern, typisierter Inhalt

Wir behalten SvelteKit, PostgreSQL, den Migrationsläufer, Zod und die Bibliotheksvalidatoren bei. Ein gemeinsames Servermodul bedient Editor, Import und später CLI. Das Studio verwaltet redaktionelle Daten. Die Website erhält fertig aufgelöste, sichere Leseobjekte und rendert sie. Page Sections und Spatial Elements bleiben für ihre jeweiligen Komponenten und Laufzeiten zuständig.

| Relation | Invariante und begründeter Zugriff |
| --- | --- |
| `documents` erweitern | Bestehende Text-ID bleibt Primärschlüssel. `kind` nach Anlage unveränderlich. `draft_format`, `archived_at` und `updated_at`, Versionszähler für optimistisches Speichern. Index `(kind, updated_at DESC, id) WHERE archived_at IS NULL` für die letzte Bearbeitung je Bereich. Archivieren entfernt kein veröffentlichtes Ziel. |
| `document_revisions` erweitern | `UNIQUE(document_id, version)` bleibt für Verlauf und wiederholbare Vorbereitung. `kind` und `format` fixieren den Decoder. Zusammengesetzter FK `(document_id, kind)` auf `documents(id, kind)` sichert den Typ. `UNIQUE(document_id, id)` ermöglicht einen FK mit Eigentümerprüfung. `created_at` bezeichnet das Einfrieren. Bestandswert `released_at` bleibt historisch, neue Freigabezeit folgt aus Aktivierungen. |
| `assets` erweitern | `media_id` verweist auf ein Medium. Typ absichern über konstanten Diskriminator und zusammengesetzten FK wie oben. Unveränderliche Datei, MIME, Größe, Hash, Schlüssel, optional Dimensionen, Herkunft und Ableitungsrezept. `(media_id, created_at DESC, id)` listet Fassungen. `UNIQUE(media_id,id)` für geprüfte Paare. `UNIQUE(derived_from,recipe)` für idempotente Erzeugung, Rezept enthält Parameter, Werkzeugversion und Ausgabeformat. Hash darf mehrfach vorkommen. |
| `content_refs` neu | Abgeleitete Kanten mit Quell-ID, Versionsnummer, optionaler Revisions-ID, JSON Pointer, Rolle, Sprache oder `*`, Ziel-Dokument plus optionalem Anker **oder** Datei. `CHECK` für genau eine Zielart. Revision gehört zur Quelle und Version, Entwurfszeilen werden beim Speichern ersetzt. Eindeutigkeit `(source_id, revision_id, pointer, role, locale) NULLS NOT DISTINCT`. Rückwärtsindizes `(target_id,anchor,source_id)` und `(file_id,source_id)` für Löschwarnungen und Ersetzen. |
| `releases` neu | UUID bezeichnet eine versiegelte Auswahl samt Ausgaben. Ausgangsgeneration, Ersteller, Zeit, Resolver-Version und Prüfsumme über sortierte Bestandteile. Schreibzugriff für den vorbereitenden Dienst. Nach dem Versiegeln keinerlei Teiländerungen. |
| `release_members` neu | Primärschlüssel `(release_id,document_id)`, FK `(document_id,revision_id)`. Eine wirksame Fassung pro ID. Index `(revision_id,release_id)` für Historie und Aufbewahrung. Ausgewählte Abhängigkeiten über dieselbe Mitgliedschaft auflösen. |
| `release_files` neu | Auch generierte Varianten und transitive Dateien der Ausgabe festschreiben. FK jeweils auf Mitglied und Datei. Schlüssel enthält Ausgabepfad und Slot wie `de:dark:2x`. `(file_id,release_id)` für Aufbewahrung und Rückfrage nach einer Modellfassung. Inhaltsverweise allein würden erzeugte Ausgaben übersehen. |
| `release_routes` neu | Primärschlüssel `(release_id,locale,path)` reserviert denselben Namensraum für reguläre Pfade und Weiterleitungen. FK auf das zuständige Mitglied, bei Alias das Regelwerk. `destination` nur bei Weiterleitung. Ziel als FK innerhalb desselben Releases und derselben Sprache. Partiell eindeutig `(release_id,document_id,locale) WHERE destination IS NULL` für Rückauflösung der Haupt-URL. |
| `release_outputs` neu | FK auf Mitglied, zusätzlich Sprache und benannte Projektion, etwa `post.v1`, `menu.v1` oder `scene.v1`. Öffentliche JSONB-Felder, daneben `article_date`, `search_body` und ggf. Titelbild-ID als typisierte Projektion. Index `(release_id,locale,article_date DESC,document_id) WHERE projection='post.v1'` für Feed, Liste und Suche. Keine doppelt gepflegten Texte. |
| `activations` und `active_release` neu | Fortlaufendes Protokoll mit Release-FK, Person, Zeitpunkt und Anlass. Index `(release_id,generation DESC)` für letzten Einsatz. Eine durch `CHECK(singleton)` geschützte Zeile zeigt per FK auf die aktuelle Generation. Nur der Aktivierungspfad darf sie ändern. Die Trennung hält die Historie eines Rücksprungs fest. |

Dies sind acht neue Relationen im Zielbild. Sie haben unabhängig vom Inhaltstyp dieselbe Aufgabe. Erst mit konkretem Zugriff einführen, z. B. noch keinen Szenen-Suchindex anlegen. Weitere Fremdschlüsselindizes anhand echter Lösch- und Abfragepläne prüfen. Keine Tabellen je Section, universellen Feld-Wert-Zeilen, frei programmierbaren Datenmodelle oder vorgezogene Mandantenebene.

### A2 · Revision, Entwurf und Format

- `UPDATE documents … WHERE id = $id AND version = $erwartet RETURNING version` erhöht die Version atomar. Null Treffer bedeuten Konflikt mit Diff oder Export. Derselbe Schutz gilt für Browser, Import und CLI. Alte Revision übernehmen erzeugt einen neuen Entwurf mit höherer Versionsnummer.
- Eine Revision ist der geprüfte Schnappschuss einer bestimmten Entwurfsversion. Die Vorbereitung darf sie einmal einfügen oder bei identischem Inhalt wiederverwenden. Eine vorhandene Versionsnummer mit anderem Inhalt bricht ab. Lösch- und Änderungsschutz bleiben bestehen. Der Status „live“ ergibt sich aus der aktiven Mitgliedschaft. Ein jüngerer Entwurf darf daneben existieren.
- JSONB enthält die geordnete Struktur, gemeinsame IDs, sprachabhängige Felder, Layoutoptionen und Referenzen. Validierung nach `(kind,format)` mit geschachtelten, versionierten Blockschemata, Standardwerten und Positivliste für die Ausgabe. Unbekannte Bestandsfelder beim Lesen und unveränderten Speichern erhalten. Kann der Editor eine Fassung nicht verlustfrei schreiben, öffnet er sie nur lesend. Keine unbekannten Felder ungeprüft ausliefern.
- **Drei unabhängige Versionen.** SQL-Datei für Schlüssel und Integrität. Inhaltsformat für reine, verkettete Lesekonvertierungen auf Kopien. API-Version für den Vertrag mit Website und fremden Clients. Ein neuer optionaler Block braucht Schema, Vorschau, Editor, Renderer und Vertragstest. Alte Clients dürfen ihn nur bei expliziter Optionalität überspringen. Pflichtblock ohne kompatible Projektion sperrt die Freigabe für diesen Client. Alte Revisionen und bereits erzeugte Ausgaben bleiben unverändert.

### A3 · Mehrsprachigkeit und Referenzen

DE und EN teilen Reihenfolge, Section-IDs, Objektidentität und Freigabezeitpunkt. Titel, Pfad, Alternativtext, externe Links und bei Bedarf Medienbelegung haben explizite Sprachwerte. Gemeinsame Werte sind als solche deklariert. Beide Pflichtfassungen müssen auflösbar sein. Keine stillen Übersetzungsersatzwerte. Einmal verwendete Anker bleiben auch beim Verschieben durch verschachtelte Grids stabil. Umbenennung nur mit Zielprüfung und expliziter Kompatibilitätsregel. Der Browser sendet URL-Fragmente nicht an den Server, deshalb alte Anker im Renderer als Alias erhalten.

Beim Speichern erzeugt ein typisierter Besucher Kanten aus Feldern, auch in Karten, Aktionen und Unterblöcken. Die echte Quelle bleibt das Dokument. Ein Pointer wie `/sections/2/categories/0/events/3/action` gilt für genau eine Version. Section- und Ereignis-ID ermöglichen den Sprung im Editor nach Umordnungen. Fehlende Ziele werden im Entwurf als Diagnose am Feld angezeigt. Nur auflösbare Ziele erhalten FK-Kanten. Vor Freigabe immer vollständig neu prüfen, inklusive unveränderter eingehender Abhängigkeiten. Den Index aus Entwürfen und Revisionen rekonstruieren und mit dem bisherigen vergleichen können.

Normale Links lesen nur Zielroute, Anker und explizite Vorschaudaten. Gegenseitige Links sind erlaubt. Rekursive Einbettungen bilden einen getrennten gerichteten Graphen. Tiefensuche mit aktuellem Pfad meldet einen Zyklus samt Feldern, mehrfach genutzte Unterbäume sind erlaubt. Für den Seitenbaum und Weiterleitungen gesondert auf Schleifen prüfen. Listenabfragen sind benannte, begrenzte Filter mit stabiler Sortierung, z. B. die letzten drei veröffentlichten Beiträge nach Datum und ID. Die aufgelösten Treffer sind Teil der Ausgabe.

### A4 · Seiten, URLs und Navigation

`parentId` und Sortierschlüssel gehören zur Hauptposition der Seitenrevision. Breadcrumbs folgen dieser Position. Pfade sind vollständige eigenständige Sprachpfade relativ zur Sprache. Die Startseite verwendet den leeren Pfad. Ein Baumumzug ändert nur auf ausdrückliche Auswahl auch URLs. Unterseiten vorher mit alten und neuen Pfaden anzeigen. Menüs und Footer sind eigene Dokumente mit sortierten Einträgen, optionalen Titeln und Ziel-IDs. Navigation, Suchbarkeit und Sitemap sind getrennte Entscheidungen.

Vor dem Eintragen technische Routen und Spezialvorlagen mit dem Website-Register abgleichen. Nur normalisierte Kleinbuchstaben, Zahlen und Bindestriche je Segment, keine mehrdeutigen Kodierungen, Punkte oder Doppelslashes. Sprache genau einmal ergänzen. Systempfade wie `/api`, `/_app`, `/sitemap.xml`, Sprach-Feeds und konkrete Sonderrouten schützen. Bei Umbenennung alte Route als Weiterleitung im selben Release einplanen, Ketten auf kanonische Endziele kürzen. Getrennte Ergebnisse für Seite, Weiterleitung und unbekanntes Ziel. Ein Menüeintrag erzeugt keine Route.

### A5 · Medien und räumliche Inhalte

Eine Verwendung wählt `{media,file}` und ggf. Sprache, Alt-Text, Ausschnitt und Darstellungsrolle. Beim Import kann die Medien-ID eindeutig über die alte Datei bestimmt werden. Hell und Dunkel dürfen verschiedene Motive sein. Verkleinerungen, PDF-Seiten und Vorschaubilder sind reproduzierbare Varianten, soweit Herkunft und Werkzeug bekannt sind. Eine unbekannte Herkunft bleibt als solche markiert. Unbearbeitete Originale bleiben privat. Die Freigabe erfasst ausdrücklich die zur Auslieferung bestimmten Dateien. Generierung in privaten, unveränderlichen Pfaden mit Hashprüfung. Überschreiben ausgeschlossen. Externe Videos brauchen geprüfte Quelle und Poster. Ein fremder Anbieter kann seine Bytes austauschen, daher gilt die exakte Wiederherstellung nur für selbst gesicherte Dateien.

| Ebene | Eigene Entscheidung | Referenz |
| --- | --- | --- |
| Ressource | Profil und zusammengehörige Low-/High-Geometrie, Poster, ggf. Baufolge, Binärdaten, Texturen, HDR und Inspektion | Revision fixiert Dateiversionen und Kompatibilitätskennung. Das Profil definiert Pflichtrollen. |
| Objekt | Stabile ID für den VW T3, Name, Galerie, Materialvarianten, Standardziel | Verweist auf eine Ressource. Beide Szenen benutzen dieselbe Objekt-ID für Übergänge. |
| Platzierung | Lokale ID, Transformation, Ziel, Verhalten, sichtbare Variante | Bestandteil einer Szene mit Objektverweis. Eine Änderung betrifft diese Platzierung. |
| Szene | Licht, Umgebung, Kamera je Ansichtsprofil, Platzierungen, wählbares Übergangsprofil | Seite bindet Szene ein. Algorithmen, Shader und Ausführung der Kamerafahrten bleiben in der Anwendung. |

Ein Update der Ressource betrifft bewusst alle abhängigen Objekte im neuen Release. Für eine dauerhaft unabhängige Kombination eine eigene Ressourcen-ID anlegen. Ein Modellkatalogeintrag kann separat auf Objekt, Autor, Downloads und Sammlungen verweisen. Die Vorschau zeigt alle mittelbar betroffenen Seiten. Ersetzen über alle Verwendungen erzeugt überprüfbare Entwürfe. Eine physische Löschung ist gesperrt, solange Entwürfe, Revisionen mit Aufbewahrungspflicht, Ableitungen oder unterstützte Releases sie benötigen.

## 4 · Freigabeprotokoll

1. **Auswählen.** Aktive Generation und Release lesen. Unveränderte Mitglieder übernehmen, ausgewählte Entwurfsversionen darüberlegen, explizite Rücknahmen entfernen. Ein unveröffentlichtes neues Ziel muss mit ausgewählt werden. Keine automatische Übernahme eines fremden Entwurfs. Eine Einzelfreigabe ist eine Auswahl der Größe eins.
2. **Prüfen.** Revisionen fixieren. Typen, beide Sprachen, Graphen, Pfade, Rechte und Medien verifizieren. Abhängige Ausgaben zunächst vollständig neu berechnen. Dateien privat vorbereiten, Hash und Verfügbarkeit aller Pflichtrollen prüfen. Resolver-Version, Ausgaben, Routen und Dateimenge versiegeln. Ein fehlgeschlagener Versuch aktiviert nichts. Verwaiste private Vorbereitungen lassen sich später aufräumen.
3. **Vorschau.** Nur mit Eigentümersitzung und kurzlebigem, an das konkrete Release gebundenem Vorschauzugang. Gleiche Ausgaben und identische Dateiversionen, geschützter Transportweg, `private, no-store` und `noindex`. Der Delivery-Schlüssel kann keine Vorschau auswählen. Keine Vorschau-URLs oder Schlüssel in öffentlichen Daten.
4. **Aktivieren.** In kurzer Transaktion ausgewählte Dokumente in fester Reihenfolge sperren und Versionen gegenprüfen. Gesperrte bzw. unvollständige Dateien ausschließen. `active_release` sperren, erwartete Generation vergleichen. Bei Abweichung abbrechen, neu vorbereiten und Unterschiede zeigen. Sonst neue Aktivierung mit Generation + 1 eintragen, öffentliche Dateien markieren und Zeiger auf diese Generation setzen. Alles gemeinsam committen. Auch A → B → A erhöht die Generation. Ein alter Kandidat für A kann dadurch keine neuere Entscheidung überschreiben.
5. **Lesen.** Pro Seitenanfrage eine gebündelte Projektion aus einer DB-Sicht bzw. einem konsistenten Lesesnapshot. Menü, Seite, Modelle und Einstellungen teilen die Release-ID. Keine Abfrage je Section. Interne Leserolle sieht nur aktive Views und zulässige Medien. Blog-Suche, RSS und Sitemap verwenden denselben Bestand. Keine globalen Caches ohne Release-Schlüssel. Bei Störung nur einen vollständigen kompatiblen Stand oder einen definierten Fehler liefern.
6. **Zurückgehen.** Vorheriges versiegeltes Release samt Dateien und API-Kompatibilität erneut prüfen und als weitere Aktivierung wählen. Keine Neuberechnung mit aktuellen Entwürfen. Die aktive Ausgabe springt vollständig zurück, Entwürfe und Historie bleiben erhalten. Früher veröffentlichte unveränderliche Medien-URLs bleiben wie in 0.3 abrufbar. Ein Widerruf von Rechten braucht einen gesonderten Sperrprozess, der betroffene Rücksprünge mit blockiert.

Das [Labor](../../lab/0.4a/) prüft den Mechanismus mit kleinen Beispielen. Das endgültige SQL-Schema, Zugriffsschutz der neuen Views und das Umschalten des echten Blogs sind Gegenstand der nächsten Entscheidung.
