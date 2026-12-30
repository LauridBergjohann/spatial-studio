# Bestandsabgleich · 0.3 zum Zielmodell

[Übersicht](README.md) · [Datenmodell](Datenmodell.md) · [Vollständige Seitenliste](Spatial-Studio-Entwicklungsplan-0.4.md#anhang--bestandsliste-für-den-abgleich)

Grundlage sind die drei vorhandenen SQL-Migrationen, die tatsächlich verwendeten Schreib- und Lesewege sowie die lokale Integrationskopie. Auswertungen privater Arbeitsdaten und Rechnerpfade stehen getrennt im lokalen Sicherungsprotokoll. Die folgenden Zahlen beziehen sich auf die Quellen der Website.

## Datenhaltung und Dienste

| 0.3 | Entscheidung | Übergang und Prüfpunkt |
| --- | --- | --- |
| [`documents`](../../migrations/001_studio.sql) | Ergänzen | Text-ID, Entwurf, Versionsprüfung und Änderungszeit bleiben. `kind=post` und Format ergänzen. `released_version` nur während der Umstellung zur Kontrolle mitführen, später aus Mitgliedschaft ableiten. |
| `document_revisions` und `protect_revision` | Ergänzen | ID, Dokument, Versionsnummer, Snapshot, historische Freigabezeit und Unveränderlichkeit sichern. Format und Typ ergänzen. Nur veröffentlichte Fassungen haben heute eine Revision. Keine fehlenden Zwischenstände erfinden. |
| `published_documents` | Ablösen | Heutiges Upsert je Dokument und Sprache durch unveränderliche Mitglieder, Routen und Ausgaben pro Release ersetzen. Erst nach Rückfallfrist entfernen. Datum, Suchtext und öffentliche Nutzdaten initial exakt übernehmen. |
| `assets` | Ergänzen | UUID, Speicherpfad, Prüfsumme, Maße, MIME und Zeitstempel bleiben. Zuordnung zum Medium und Herkunft ergänzen. `released_at` bewahrt die erstmalige öffentliche Lesbarkeit. |
| `delivery_posts`, `delivery_images` | Weiterverwenden | Namen und Spalten des Leservertrags behalten, intern auf aktive Projektionen und freigegebene Dateien umstellen. Den heutigen MIME-Join aus einem URL-Teil durch eine geprüfte Datei-ID ersetzen. |
| [`user`, `account`, `session`, `verification`](../../migrations/002_auth.sql) | Weiterverwenden | Better Auth, Eigentümerkonto, Index für genau einen zulässigen Owner, Cookies, getrennte Leseberechtigung. Keine Übernahme von Sitzungsdaten in Inhalte oder API. |
| [`blog_imports`](../../migrations/003_blog.sql) | Weiterverwenden | `source_digest` schützt die Herkunft. Ein später fälliger Import darf nur den zugehörigen unberührten Erstdatensatz verwenden. Keine Entwürfe mit Quelldateien überschreiben. |
| `migrations`, [Migrationsläufer](../../scripts/migrate.ts), [DB](../../src/lib/server/db.ts) | Ergänzen | Geordnete SQL-Dateien und Transaktionen behalten. Kontrollierte, wiederaufnehmbare Datenübernahme ergänzen. Admin- und Leserrolle weiter trennen. Port und Medienwurzel vor Umstellungsproben explizit isolierbar machen. |
| [`content.ts`](../../src/lib/content.ts), [Redaktion](../../src/lib/server/editorial.ts) | Ergänzen | `parseDraft` ist heute an `blog-` gebunden, `resolvePost` prüft Pflichtangaben, Datum, IDs und Pfade. `validateSections` und Sprachauflösung in typisierte Leser einbetten. Versionsvergleich auch für Batch und CLI. |
| [Editor](../../src/lib/Editor.svelte), `Blocks`, `Properties`, `Picture`, `Field` und `editor.ts` | Weiterverwenden | Dreispaltige Bearbeitung und JSON-Erhalt. Vier strukturierte Typen sind Rich Text, Bild, Bild und Text, Vergleich. Zusätzlich unterstützt die Validierung heading, code, panel und hero. Das ist noch kein vollständiges Typenverzeichnis. |
| [Veröffentlichung](../../src/lib/server/publication.ts), [Suchtext](../../src/lib/server/search-body.ts) | Teilweise ablösen | Direkten Schreibpfad vom Speichern zum Einzel-Upsert durch gemeinsame Vorbereitung und Aktivierung ersetzen. Beibehalten werden Positivliste, Dateiprüfung, DE/EN, Ausblendung zukünftiger Beiträge und semantischer Vergleich für `updatedAt`. Lesezeit und Suchtext nur aus freigegebenen Feldern ableiten. |
| [Medien](../../src/lib/server/media.ts), [privat](../../src/routes/private/), [öffentlich](../../src/routes/media/) | Ergänzen | JPEG, PNG und WebP werden geprüft und für normale Uploads mit Sharp orientiert und neu kodiert. Gespeicherte Bytes exakt erhalten. Rohoriginal nicht voraussetzen. Private Pfade auflösen, `/media/{uuid}` stabil halten. |
| [Auth](../../src/lib/server/auth.ts), `session.ts`, [Hooks](../../src/hooks.server.ts), `owner.ts`, `provision.ts` | Weiterverwenden | Kein offenes Signup. Passwort und Owner über CLI. Geschützte Vorschau künftig an Sitzung und konkrete Freigabe binden. |
| [Zugriff](../../src/lib/server/access.ts), [Delivery](../../src/lib/server/delivery.ts), `scripts/serve.ts` und [Routen](../../src/routes/api/v1/posts/) | Weiterverwenden | Nur GET/HEAD mit serverseitigem Bearer. `locale` genau einmal de oder en. Teaser ohne Sections, optional `view=search` mit Body, Detail mit `imageMime`. Autorisierung und Fehlerstatus erhalten. |
| [`scripts/source.ts`](../../scripts/source.ts), `import-blog.ts`, `import.ts` | Ergänzen | Quellprüfung, Mediendigest, private Zuordnung, Kollisionsschutz und Probelauf bewahren. Beispielimport als Entwurf. Neue Übernahme aus DB und Dateibestand, keine erneute Blogmigration aus dem Website-Verzeichnis. |
| `setup.ts`, `connect.ts`, `client.ts` | Weiterverwenden | Getrennte lokale Konfiguration, Server-Schlüssel und unabhängiger HTTP-Client als Referenz für v1. |
| [Testläufer](../../scripts/test.ts) und [Tests](../../tests/) | Ergänzen | `browser` für Editor und Freigabe, `releases` für Schutz und Fehler, `migration` für Import, `website` und `discovery` für integrierte Ausgaben, `verify` für externen Vergleich. Das [Modelllabor](../../lab/0.4a/) ergänzt diese Prüfungen vor der Umstellung. |

## Website-Kopie gegen den Plan

Gezählt wurden die 20 Einträge in `src/lib/server/data/pages/index.json` mit 78 Sections auf oberster Ebene und zwei weiteren innerhalb eines Grids. Die drei Blogquellen haben zusammen 15 Sections. Die 20 IDs und ihre Typmengen stimmen mit der [Bestandsliste](Spatial-Studio-Entwicklungsplan-0.4.md) überein. Zusammen ergeben sich 14 Typen. Die Blogquellen dienen als Vergleich, der redaktionelle Ist-Stand kommt bei aktiviertem Studio aus dessen API.

| Eingabe | Erhalten und verlagern | Abgeleitete Ausgabe oder Verhalten |
| --- | --- | --- |
| `home`, `blog`, `projects`, `model-making` | Seitenstamm, Überschriften, Karten, Funktionen, Hero und Szenenziele | Neueste Beiträge, Magazin, Monitor, Softwarefenster und Modellbautisch aus Abfragen bzw. Szenen |
| `page-sections`, `spatial-elements`, `b-different-games` | Aktionen, Projektverknüpfungen, Hero, Kapitel und externe Medien | `projectIds`, Teaser und verwandte Beiträge über geprüfte IDs |
| `brick-design`, `vehicles`, `ships`, `model-world` | Text, Überschriften, Motive, Medienalternativen | `content.ts` setzt bei Brick-Design heute Überschrift und Modellraster vor den Text. Weiterhin aus Katalog erzeugen. Schiffe als einfacher Pilot. |
| `workbench`, `vw-t3-california` | Texte, Galerie, verknüpfte Objekte, Platzierungen | Werkstatt, gemeinsame Geometrie, Übergänge und Detailroute |
| `about`, `career`, `publications`, `hobbies` | Verweise, Kategorien, Ereignisse, Dokumentseiten, verschachtelte Blöcke | `publication-previews.ts` indexiert Vorschauen heute nach lokalisiertem Link. `content.ts` ergänzt sie nur bei fehlendem eigenem Medium. Ziel-ID und Anker statt Pfadsuche verwenden. |
| `privacy`, `imprint`, `sections` | Strukturierte Rechtstexte, Footer-Ziele, Beispielseite | `sections` ist direkt erreichbar, fehlt im Hauptmenü und wird in Suche sowie Sitemap ausdrücklich ausgeschlossen. Diese drei Regeln separat übernehmen. |
| `blog-relaunch`, `blog-birka-beta`, `blog-spatial-elements-100` | IDs, Slugs, Zeiten, Tags, Vergleichsbilder, sprachabhängige Medien, Projektverweise | Titelabschnitt, Empfehlungen, Teaservideo, Suchtext, Lesezeit, Feed und Sitemap bleiben abgeleitet. |

**Beispiel für eine versteckte Abhängigkeit.** Das Video am Anfang des Spatial-Elements-Beitrags ist in 0.3 im Feld `teaserFrom` des vollständigen Beitrags-JSON referenziert. „JSON exportieren“ im Editor zeigt diesen Verweis. Der Reiter „JSON“ zeigt nur die gewählte Section. Der Wert `spatial-elements` bezeichnet die Projektseite. `src/lib/server/blog.ts` liest deren Hero-Video und Poster aus `data/pages/spatial-elements.page.json`. Im Beitrag gibt es dafür keine eigene Video-Section und keine hochgeladene Videodatei. Bis zum Wechsel dieser Quelle muss der Adapter das Ziel prüfen. Danach einen expliziten Projekt-/Hero-Verweis mit Rolle `teaser` auflösen.

### Außerhalb der Seiten-JSON

Die Pfade beziehen sich auf `src/lib/` der Integrationskopie. Die Integration benötigt keinen Import aus ihrem Dateisystem zur Laufzeit des Studios.

| Fundstelle | Redaktionell pflegbar | Erzeugen bzw. im Code behalten |
| --- | --- | --- |
| `server/data/navigation.ts`, `server/data/ui.ts`, `site.ts`, `server/site.ts`, `i18n` | Menübaum, Texte, Namen, Sprache, Social Links, Marke und SEO | Sprachwahl, Icon-Register, Typen, Platzhalterprüfung, `pathFor` und Projektion der Navigation |
| `components/header/{Header,Searchbox,Logo}`, `footer/Footer`, `ui/{LanguageSwitch,ThemeSwitch}`, `src/routes/+error.svelte` | Beschriftungen, Hilfetexte, Links, Fallback- und Fehlermeldungen als validierte Nachrichten | Tastatur, Fokus, Suchinteraktion, Theme, Fehlerbehandlung und zugängliche Ausgabe |
| `server/page-store.ts`, `content-model.ts`, `content.ts`, `blog-source.ts`, `blog.ts`, `search.ts`, `discovery.ts` | Tags und Einstellungen zu Sichtbarkeit und Empfehlungen | Quellenwahl, Seitenausgabe, Filter, Suchgewichtung, XML-Serialisierung und öffentliche URLs weiterverwenden. Der heutige Pilot betrifft Start, Blog und Artikel. |
| `server/data/bricks`, `server/data/models.ts`, `server/model.ts` | 6 Modelle, 6 Vorschaukonfigurationen, 7 Zusammenstellungen, 29 Referenzschlüssel und gemeinsame Umgebung. Designer, Beschreibung, Serie, Bauschritte, Downloads und verwandte Modelle | Typisierte Einträge, Referenzen, sortierte Auswahl und Projektionen. Ein siebtes Modell nutzt das bestehende Detailmuster `brick-design/[id]`. Keine zusätzliche handgeschriebene Karte. |
| `bricks/{brick-authors,colors.de,documents}.json`, `messages.ts`, `AssemblyGuide`, `BrickSummary`, `InspectionTable`, `ShowcaseInspection` | Autoren, Farbnamen, Material- und Dokumenthinweise, Vorschautexte | Teilelistenaufbereitung, Layout, Interaktion, Markierungen, Tooltips und Hervorhebung in `inspection*` und `part*` |
| `home.ts`, `deskPrints.ts`, `desk-shadows.json`, `heroNavigation.ts`, `workbench.ts`, `workshop.ts`, `spatialResources.ts`, `spatial-assets.json` | Ziele, Drucke, Objekt-IDs, Transformationen, Licht und Kameraprofile pro Szenenrevision | Laufzeitbindung, Ressourcenladen, Schattenberechnung und Übergangssteuerung. Generierte Manifeste auf Herkunft prüfen. |
| `components/content/{IntroHero,SoftwareHero,CareerHero,Monitor,WindowBar,Editor,ProjectWindows,GamePreview,Blog,BlogPanorama}` | Labels, Fenstertitel, Motive, Links, Beispiele und Panoramaeinstellungen | Darstellung, CSS, Timing, Übergänge, Interaktionen und generierte Karten |
| `career.ts`, `alpine.ts`, `landscape.ts`, `carbonCub.ts`, `cubMarkings.ts`, `cubView.ts`, `cubPose.ts`, `cubFlight.ts` und `cub.worker.ts` | Beschriftungen, auswählbare Ansichten, Motive und Parameter mit Grenzwerten | Flugberechnung, Worker, Geometrie, Algorithmen und Shader |
| `src/routes/[lang=locale]/` und `src/hooks.server.ts` | Slugs und Zuordnung zu erlaubten Vorlagen | Generischer Catch-all, Spezialrouten für Start, Modellbau, Brick-Design, Werkstatt und VW T3. Feeds, Sitemap, API, Sprachwahl und HTTP-Verhalten bleiben technische Verträge. |

### Medien und Typen

- `heading`, `hero`, `richText`, `image`, `mediaText`, `video`, `comparison`, `panel`, `features`, `cardGrid`, `grid`, `carousel`, `timeline` und `videoChapters` bekommen je ein Schema, Lokalisierung, Referenzsuche, Vorschau, Editor und Renderer. Verschachtelte Sections rekursiv behandeln. `code` bleibt für bestehende JSON-Fälle kompatibel.
- `static/` enthält 1.072 WebP, 47 GLB und sechs PDFs wie im Plan. 664 WebP gehören zur Inspektion, 42 zu Anleitungen. Je sechs CSV, XML, BIN und JSON verweisen auf zusammengehörige technische Daten. Weder die Zahl der Dateien noch gleiche Digests bestimmen die Anzahl logischer Medien.
- Vor 0.5 je Quelle erfassen, ob sie eigenes Motiv, gewählte Alternative, Bestandteil, Variante oder technische Laufzeitdatei ist. Ableitungen nur bei belegbarer Reproduzierbarkeit neu erzeugen. Schriften, Decoder, JavaScript und WASM verbleiben im Build. Links zu fremden Videos sind eigenständige externe Quellen.
- Dies ist ein Quellenabgleich für den Modellentwurf. Die vollständige Feld-für-Feld-Abnahme, Migration von Svelte-Texten und Prüfung ohne lokale Inhalts-Fallbacks sind der Prüfauftrag für 0.10.
