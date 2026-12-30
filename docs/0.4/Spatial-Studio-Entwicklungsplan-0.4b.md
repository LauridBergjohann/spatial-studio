# Spatial Studio · Entwicklungsplan ab 0.4b

**Stand 30. Dezember 2026 · Zielbild und Reihenfolge für Codex**

Aktuell freigegeben ist **0.6** mit [Seiten und Navigation](../0.6/Redaktion.md) sowie [Verlinkung und Vorschau](../0.6/Delivery.md). 0.7 ist der nächste geplante Schritt und wartet auf eine eigene Freigabe. Der [historische Auftrag für Spatial Studio 0.4b](CODEX-Spatial-Studio-0.4b.md) bleibt erhalten. Die weiteren Etappen geben Orientierung für die Schnittstellen und das Datenmodell. Jede Etappe ab 0.5 erhält einen eigenen Auftrag. Bis einschließlich 0.10 bleiben Anwendung, Datenbank, Medien und Website-Integration lokal. Der geprüfte Studio-Quellcode wird fortlaufend auf GitHub gesichert.

## 1. Zielbild

Spatial Studio wird das zweisprachige Headless CMS für bergjohann.com. Die Redaktion kann Inhalte, Medien, Navigation und räumliche Konfigurationen gemeinsam veröffentlichen. Ein neuer Beitrag, eine zusätzliche Seite oder ein weiteres Modell mit vorhandenen Bausteinen braucht kein Website-Deployment. Ein neuer Renderer, ein zusätzlicher Effekt oder eine neue Kamerainteraktion bleibt eine Softwareänderung.

| Bereich | Zuständigkeit |
| --- | --- |
| Spatial Studio | Eine SvelteKit-Anwendung mit getrennten Modulen für Redaktion, Versionierung, Validierung, Vorschau, Veröffentlichung und lesende Content Delivery API. |
| PostgreSQL | Integrität für Dokumente, Revisionen, Identitäten, Routen, Verweise, Releases und Berechtigungen. Typisierte JSONB-Blöcke für variable Inhalte. |
| Dateispeicher | Unveränderliche Dateien, Originale soweit vorhanden, Varianten und zusammengehörige Medienpakete. Lokaler Speicherzugriff, später optional ein kompatibler Objektspeicher. |
| `page-sections` | Wiederverwendbare Inhaltsbausteine, darstellungsbezogene Typen, Validierung, Textextraktion und Rendering. |
| `spatial-elements` | Räumliche Datentypen, Darstellung, Interaktionen und Übergänge. Das Studio konfiguriert die angebotenen Funktionen. |
| `bergjohann-com` | Serverseitiger Abruf, Sprachwahl, Routing, HTTP-Antworten, Design und Rendering. Öffentliche Feeds, Sitemap und Suche verwenden denselben veröffentlichten Stand. |

Die Delivery API ist ein eigenständiger Vertrag innerhalb von Spatial Studio. Eine zweite Serveranwendung ist für den geplanten Umfang entbehrlich. Komponenten erhalten aufgelöste Inhalte. Ein Wechsel des Speicheranbieters soll weder redaktionelle Referenzen noch das Ausgabeformat ändern.

## 2. Bestätigte Entscheidungen aus dem Review von 0.4a

| Thema | Beschluss |
| --- | --- |
| Identität | UUIDv7 pro logischem Dokument, stabil über beide Sprachen, Entwürfe, Revisionen und Umzüge. Frühere Text-IDs werden eindeutig zugeordnet. Bestehende v1-IDs und RSS-GUIDs bleiben gültig. |
| Titel und Adresse | Je Sprache automatisch vorgeschlagener und manuell editierbarer Slug. Automatische Änderungen enden bei manueller Bearbeitung oder erster Veröffentlichung. Der vollständige Pfad stammt aus der Hierarchie oder einer expliziten Vorgabe. |
| Seitenstruktur | Die Hauptposition bestimmt Breadcrumbs. Menüs und Footer sind eigene Inhalte. Bei Umzügen ist URL-Erhalt die Voreinstellung. Änderungen an Pfaden werden vorab geprüft und bewusst freigegeben. |
| Interne Verweise | UUID, optional stabiler Anker und geordnete Query-Parameter. Das Release liefert einen direkten lokalisierten Link. Rollen und Fundstellen bleiben getrennt prüfbar. |
| Teilen | Ein kurzer unveränderlicher öffentlicher Schlüssel pro routenfähigem Inhalt. `/go/<publicKey>` führt mit einem Redirect zur aktuellen Sprachfassung. Bekannte alte neutrale und lokalisierte URLs bleiben derselben UUID zugeordnet. |
| Medien | Ein logisches Medium kann mehrere unveränderliche Dateien haben. Jede Verwendung bestimmt ihre konkrete Fassung. Der Verwendungsnachweis berücksichtigt auch abgeleitete und eingebettete Ausgaben. |
| Veröffentlichung | Ein vollständiger Stand für DE und EN. Bewusste Auswahl der Änderungen, versiegelte Revisionen und Dateien, atomare Aktivierung. Die erwartete Generation ist an den Kandidaten gebunden. |
| Rücksprung | Früheres Release erneut als neue Generation aktivieren. Historische URL-Zuordnungen und Entwürfe erhalten. Die erneute Bereitstellung gesperrter Dateien verhindern. |
| Zugriff | Geschützte Redaktion und Vorschau. Die Website liest über einen serverseitigen Schlüssel ausschließlich veröffentlichte Projektionen. Dauerhafte Links vermitteln keine besonderen Rechte. |
| Entwicklung | SQL-Struktur, Inhaltsformat und API-Vertrag getrennt versionieren. Eine neue Section benötigt üblicherweise einen typisierten Leser, Eingabeprüfung, Editor, Vorschau und Renderer. Strukturelle Änderungen erhalten eigene Migrationen und Rückfalltests. |

## 3. Etappen und Abnahme

### 0.1 bis 0.3 · Bestehende lokale Basis

Studio, Blogeditor und Blogveröffentlichung mit lokaler Website-Kopie sind vorhanden. Beiträge, Suche, RSS und Sitemap bilden die Referenz. Die aktuelle Datenbank und die zugehörigen Medien sind für die Migration maßgeblich. Verzeichnisinhalte der ursprünglichen Website dienen zum Abgleich.

### 0.4a · Modellprüfung abgeschlossen

[Gesicherter Review-Stand](https://github.com/LauridBergjohann/spatial-studio/tree/9e75075860d9dc1e89a3759f75c08c601ef4907e) mit Anwendung 0.3, Architekturentwurf, Bestandsaufnahme, Migrationskonzept und Labor. Text-IDs im Entwurf, pfadbasierte Redirect-Ziele und die vereinfachte Generationsprüfung werden durch die Beschlüsse in Abschnitt 2 abgelöst.

### 0.4b · Gemeinsamer Kern, URLs und lokale Übernahme

Implementiere den Kern einmal für die unterschiedlichen Inhalte. Nutze ihn im Blog und in den vier realitätsnahen Szenarien aus 0.4a. Verankere UUIDv7, lokalisierte Slugs, Pfadmodi, dauerhafte Adressen, Medienversionen, Rückverweise und atomare Releases vor der Migration. Ergänze die Blogbedienung und ermögliche das Teilen in der Testwebsite.

**Abnahmekriterium**

Die 0.3-Daten sind vollständig zugeordnet. Historische Ausgaben, Medien und Links bleiben nutzbar. Neue interne Links liefern direkt die richtige Sprachfassung. Wiederanlauf, Freigabekonflikte, vollständiger Rücksprung und Wiederherstellung von 0.3 sind nachgewiesen. Der Wechsel des Arbeitsbestands erfolgt erst nach diesen Prüfungen.

### 0.5 · Zentrale Mediathek

**Umsetzung** · [Bildworkflow](../0.5/Medien.md), [Typen und überprüfbare Beispiele](../0.5/Profile.md) und [Reviewkorrekturen](../0.5/Review.md). Die Umsetzung der unmittelbar folgenden Stufe ist unter 0.6 dokumentiert. Eine Freigabe für Produktion ist damit nicht verbunden.

- Gemeinsamer Medienwähler, Upload, Suche, Filter, Sammlungen, Metadaten, Alternativtexte pro Sprache, Rechte, Herkunft, Vorschau und Versionsverlauf. Verwendungen je Datei und logischem Medium mit direktem Sprung zur Fundstelle zeigen.
- Zuerst Bilder, PDFs und Dokumentseiten. Danach Videos, externe Quellen, GLB, HDR-Umgebungen und zusammengehörige Modellpakete. Originale, bewusst gewählte Alternativen und regenerierbare Ableitungen getrennt behandeln.
- Austausch gezielt für eine Verwendung oder nach Auswahl für mehrere Verwendungen anbieten. Auswirkungen vor der Veröffentlichung zeigen. Rechtebedingte Sperren und betroffene ältere Releases nachvollziehbar machen.

**Abnahmekriterium**

Ein Bild lässt sich an einer Stelle ersetzen. Die übrigen Stellen verwenden die bisherige Fassung. Eine Dokumentvorschau und ein Modellpaket lassen sich versionieren, auf Vollständigkeit prüfen und wiederherstellen.

### 0.6 · Seiten, Navigation und komfortable Verlinkung

**Umsetzung** · [Architektur und Pilot](../0.6/Seiten.md), [Bearbeitung](../0.6/Redaktion.md), [HTTP-Vertrag](../0.6/Delivery.md). Die Pilotseite und neue Standardseiten verwenden den Abschnittseditor für Text und Bild. Weitere Spezialvorlagen, Videoquellen und Branding folgen erst im nächsten Auftrag.

Vor der Umsetzung den Übergang von `catalog` zu redaktionellen Seiten entwerfen. Der bestehende Identitätsschutz verhindert einen direkten Typwechsel. Die Übernahme muss die bisherige UUID, den Permalink, alle historischen URLs und die Wiederherstellbarkeit früherer Releases erhalten.

- Seitenbaum für Anlegen, Duplizieren, Verschieben, Sortieren, Archivieren und Wiederherstellen. Pfade, SEO, Anker, Breadcrumbs, Menüs und Footer über die vorhandenen Regeln aus 0.4b bearbeiten. Beim Umzug URL-Erhalt oder Neuberechnung mit Folgen für Nachfahren anzeigen.
- Linkauswahl über Titel, Slug oder ID, optional mit Abschnitt. Eingefügte eigene Adressen erkennen. Freien Linktext oder aktuellen übersetzten Seitentitel unterstützen. Eingehende Verweise, bisherige Pfade und „Link kopieren“ auf allen routenfähigen Inhalten anbieten.
- Eine einfache Seite wie „Schiffe“ und eine neue Unterseite zuerst ausliefern. Standardseiten über generisches Routing bedienen. Spezialvorlagen registrieren. Die echte lokale Website als geschützte Vorschau nutzen.

**Abnahmekriterium**

Eine zweisprachige Unterseite ohne Build anlegen, im Menü verlinken, umbenennen, zweimal verschieben und aus dem Menü entfernen. Direkte Links, Altpfade, Teilen-URL und Sichtbarkeit verhalten sich jeweils wie vorgesehen.

### 0.7 · Page Sections und globale Inhalte

Den Medienwähler von 0.5 für sämtliche passenden Felder wiederverwenden.

- Die tatsächlich verwendeten Section-Typen in einem Verzeichnis mit Formatversion, Defaults, Validierung, Eingabefeldern und Vorschau erfassen. Für Timeline, verschachtelte Grids, Dokumentvorschauen, Vergleich und Videokapitel passende Bearbeitungsansichten ergänzen.
- Alle Standardseiten einschließlich der Beispielseite sowie globale Texte, Website-Name, Autorenangaben, Social Links, SEO-Vorgaben, Markenelemente und Footer übernehmen. Platzhalter und technische Schlüssel schützen. Die übernommenen Seiten behalten die UUIDs des Übergangskatalogs.
- Die einfachen Seiten vollständig migrieren. Aufwendige räumliche Bereiche für 0.9 kennzeichnen. Harte URLs in wiederverwendbaren Inhalten in geprüfte Referenzen überführen.

**Abnahmekriterium**

Standardseiten, Werdegang, Veröffentlichungen und Hobbys sind ohne manuelle JSON-Bearbeitung pflegbar. Öffnen und erneutes Speichern verliert keine Felder. Suche, Navigation und Sitemap bleiben getrennt steuerbar.

### 0.8 · Sammlungen und wiederverwendbare Fachdaten

Überführe Modellkatalog, Zusammenstellungen, Autoren, Anleitungen, Teilelisten und Downloads in strukturierte Einträge. Erzeuge Karten, Listen und Empfehlungen über benannte Abfragen mit klaren Filtern, Sortierung und Grenzen. Verwende stabile IDs für routenfähige Einträge. Löse Publikationen nur bei echtem Wiederverwendungsbedarf aus ihren Seiten heraus und erhalte die bisherigen Anker.

**Abnahmekriterium**

Ein siebtes Testmodell erscheint mit Detailseite, Vorschau, Downloads, Verweisen, Suche, Teilen-Link und Sitemap. Dafür braucht es weder eine handgepflegte zweite Karte noch eine zusätzliche SvelteKit-Route.

### 0.9 · Räumliche Inhalte und Szenen

Objekte, Platzierungen und Szenen auf versionierten Ressourcenpaketen aus 0.5 aufbauen.

| Ebene | Redaktionell gepflegte Informationen |
| --- | --- |
| Ressource | Zusammengehörige Geometrien, Varianten, Texturen, Poster, Baufolge und Inspektionsdaten |
| Objekt | Fachliche Identität, Beschriftungen, Details, Medien und Verweise, etwa für den VW T3 |
| Platzierung | Position, Maßstab, Ausrichtung, Ziel und Verhalten innerhalb einer bestimmten Szene |
| Szene | Umgebung, Licht, Kameras, responsive Ansichten, Platzierungen und unterstützte Übergangsprofile |

Bearbeite Schreibtisch, Monitor, Software-Hero, Blogfenster, Modellbau und Werkstatt anhand ihrer tatsächlichen Daten. Beginne mit numerischen Eigenschaften, Auswählen in der Vorschau und Übernahme der Kamera. Algorithmen, Shader und Ausführung der Kamerafahrten verbleiben in den Bibliotheken.

**Abnahmekriterium**

Der T3 lässt sich auf dem Schreibtisch unabhängig platzieren. Die Freigabe einer gemeinsamen Ressource erreicht alle gewählten Verwendungen. Monitorübergang, Dark Mode, mobile Ansicht, Bauanleitung und Inspektion funktionieren weiter.

### 0.10 · Gesamte Website lokal abnehmen und Codex anbinden

- Sämtliche redaktionellen Werte einschließlich Texte in Komponenten, alternativer Medien, Fehlerseiten und Modellbeschriftungen gegen den echten lokalen Stand prüfen. Jedem Wert eine Quelle, Bearbeitungsmöglichkeit und Prüfung zuordnen.
- Einen frischen Website-Build ohne Zugriff auf frühere redaktionelle JSON-Quellen oder statische Originalmedien testen. Technische Ressourcen bleiben verfügbar. DE/EN, Desktop/Mobil, Hell/Dunkel, Direktaufrufe und Navigation, RSS, Suche, Sitemap, Altlinks, Medien, Ausfall und Wiederherstellung prüfen.
- Codex über lokalen Import und Export oder eine kleine CLI an dieselbe Redaktionslogik anbinden. Vorschläge als Entwurf mit Versionsprüfung, Änderungsansicht und Validierung übernehmen. Die Veröffentlichung bleibt eine bewusste Aktion in Studio. Eine MCP-Schnittstelle bleibt optional.

**Abnahmekriterium**

Eine neue Seite mit Navigation, wiederverwendeter Szene, Bild und verknüpftem Blogbeitrag gemeinsam veröffentlichen und vollständig zurücknehmen. Beide Vorgänge funktionieren ohne Website-Deployment. Eine zweite lokale Umgebung lässt sich aus einer Sicherung reproduzieren.

### Nach gesonderter Freigabe · Testumgebung und Produktivbetrieb

1. Kosten anhand des tatsächlichen Speicher- und Übertragungsbedarfs prüfen. Separate Testumgebung mit Neon, optional R2 und passendem Hosting einrichten. Zugriffsschutz, Entwürfe, Medien, Schlüsselwechsel, Sicherung und Restore testen.
2. Generalprobe in leerer Zielumgebung mit Dateiprüfsummen, Sprachrouten, Links, HTTP-Vergleich, Leistung und zuletzt geänderten Inhalten. Nur ein führendes Redaktionssystem betreiben.
3. Übernahme der Website-Integration separat prüfen und freigeben. Getesteten Inhaltsstand aktivieren. Vorherigen Website-Build und kompatiblen Inhaltsstand für einen Rückweg bereithalten. Jüngere redaktionelle Änderungen sichern.
4. Alte lokale Quellen und Übergangsadapter erst nach stabiler Abnahme und geprüftem Rückweg entfernen.

## 4. Arbeitsweise für alle Entwicklungsaufträge

Entwickle auf einem überprüften Studio-Arbeitsbranch und sichere abgeschlossene Quellcode-Stände nach Tests auf [GitHub](https://github.com/LauridBergjohann/spatial-studio). Vergleiche lokale und entfernte Commit-ID. Halte Projektanleitung und Entscheidungen im Repo aktuell. Datenbank, Originalmedien, Entwürfe, private Berichte und Zugangsdaten werden separat gesichert. Änderungen an Originalwebsite, Paketen und produktiven Systemen benötigen eigene Aufträge.

Für jede Etappe gehören eine kleine durchgängige Funktion, wiederholbare Tests, eine nachvollziehbare Übernahme bestehender Daten und ein passender Rückweg zur Abnahme. Eine zusätzliche Suchinfrastruktur oder ein eigener Delivery-Dienst kommt erst bei nachgewiesenem Bedarf infrage.

## 5. Bestandsliste für den Abgleich

Diese Momentaufnahme bezieht sich auf den [geprüften Website-Stand](https://github.com/LauridBergjohann/bergjohann-com/tree/3cebce6475dae9aedba8f74a3cd6504af971efce) und den [lokalen Abgleich aus 0.4a](https://github.com/LauridBergjohann/spatial-studio/blob/9e75075860d9dc1e89a3759f75c08c601ef4907e/docs/0.4/Bestand.md). Die 20 Quellseiten mit 78 Sections auf der obersten Ebene und zwei weiteren innerhalb eines Grids, die drei Blogquellen und die sechs Modelle sind Vergleichswerte. Zähle bei jedem Import neu. Die bisherigen Textschlüssel dienen zur Zuordnung der neuen UUIDv7.

Die Stufen geben an, wann ein Bereich vollständig abgenommen werden soll. Seitenstammdaten können früher importiert werden. Mehrfach vorkommende Section-Typen erscheinen je Seite nur einmal. Die Zuordnung ist ein Plan, kein Bericht über abgeschlossene Migrationen.

| Seite | Bisheriger Schlüssel | In den JSON-Daten verwendete Typen | Ziel | Besondere Prüfung |
| --- | --- | --- | --- | --- |
| Startseite | `home` | heading, cardGrid, features | 0.9 | Schreibtisch, Monitor, Navigation und neueste Beiträge |
| Blog | `blog` | heading | 0.7 | Seitenkopf und dynamisches Magazin getrennt pflegen. Fensterübergang in 0.9 |
| Software | `projects` | hero, cardGrid | 0.9 | Software-Hero, Ebenen, Projektfenster und Links |
| Page Sections | `page-sections` | hero, cardGrid, panel | 0.7 | Projektkarten und Verknüpfungen zu Beiträgen |
| Spatial Elements | `spatial-elements` | hero, heading, videoChapters, panel | 0.7 | Video-Kapitel und Teaser für den Blog |
| b-different.games | `b-different-games` | hero, mediaText | 0.7 | Medien, externe Links und verknüpfte Artikel |
| Modellbau | `model-making` | heading, cardGrid | 0.9 | Modellbautisch und Ziele der Gegenstände |
| Brick-Design | `brick-design` | richText | 0.9 | Generiertes Kartenraster, Szenenvorschau und Modell-Detailseiten |
| Fahrzeuge | `vehicles` | hero | 0.7 | Hero und Bildvarianten |
| Schiffe | `ships` | richText | 0.7 | Einfache Textseite als früher Test für 0.6 |
| Modellwelt | `model-world` | hero, mediaText | 0.7 | Bild-Text-Kombinationen und Medien |
| Werkstatt | `workbench` | heading, richText | 0.9 | Garage, Platzierungen und Übergang zur Detailseite |
| VW T3 California | `vw-t3-california` | heading, richText | 0.9 | Gemeinsames Modell, Fotogalerie und Detailansicht |
| Über mich | `about` | hero, cardGrid, richText, features, panel | 0.7 | Zielseiten der Karten, Features und Panel |
| Werdegang | `career` | hero, timeline | 0.7 | Timeline, Kategorien, Ereignisse und Vorschauen aus Publikationen |
| Veröffentlichungen | `publications` | richText, mediaText | 0.7 | Dokumentvorschauen und stabile Section-Ziele |
| Hobbies und Interessen | `hobbies` | hero, grid, carousel, richText, panel | 0.7 | Verschachtelte Grid-Blöcke und Karussell |
| Datenschutzerklärung | `privacy` | hero, richText | 0.7 | Strukturierte Texte und Anker |
| Impressum | `imprint` | hero, panel, richText | 0.7 | Verlinkung aus dem Footer und mehrsprachiger Text |
| Beispiele für Seitenabschnitte | `sections` | hero, richText, cardGrid, image, video | 0.7 | Sichtbarkeit der Beispielseite in Navigation, Suche und Sitemap prüfen |

**Blog** · Die drei Referenzbeiträge sind `blog-relaunch`, `blog-birka-beta` und `blog-spatial-elements-100`. Zusammen decken sie Vergleich, Rich Text, MediaText, sprachabhängige Bilder und ein extern referenziertes Projektvideo ab. Die bestehende Freigabe und das Verhalten aus 0.3 bilden ab 0.4 den Regressionstest.

**Modellkatalog** · Kleiner Polizei-Pickup, Polizei-Pickup, Großer Polizei-Pickup, Geländewagen, Feuerwache mit Hubschrauberlandeplatz, Mobile Einsatzzentrale. Neben den Modellen gehören Sammlungen, Autoren, Teilelisten, Downloads, Vorschauen, Umgebungen und Verknüpfungen zum Abgleich.

**Dateibestand** · Unter `static/` wurden 1.072 WebP-Dateien, 47 GLB-Dateien und sechs PDFs gezählt. 664 der WebP-Dateien liegen unter `assets/inspection/`. Mehrere Dateien können zu einem einzigen redaktionellen Medium gehören. Vor dem Import klären, welche Dateien Originale, Varianten, Modellbestandteile, technische Hilfsdateien oder neu erzeugbare Vorschauen sind.
