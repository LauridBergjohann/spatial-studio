# Spatial Studio · Entwicklungsplan zum Headless CMS

**Arbeitsfassung für Codex · 30. Dezember 2026 · Ausgangspunkt 0.3**

Dieser vollständige Entwicklungsplan beschreibt das Ziel bis zum Produktivbetrieb. Für die laufende Version gilt der beigefügte [Auftrag für 0.4](CODEX-Spatial-Studio-0.4.md). Beginne mit 0.4a. Nach der gemeinsamen Modellprüfung folgt 0.4b. Die späteren Stufen dienen als Kontext für Architekturentscheidungen.

## 1. Ziel und Reihenfolge

Spatial Studio wird die redaktionelle Quelle für die gesamte Website. Laurid kann eine zweisprachige Seite anlegen, ihr Medien und eine Szene zuordnen, sie ins Menü aufnehmen, gemeinsam mit verknüpften Änderungen veröffentlichen und bei Bedarf auf den vorigen Stand zurückgehen. Ein neuer Inhalt mit vorhandenen Bausteinen benötigt kein Website-Deployment. Ein neuer Renderer, eine neue Interaktion oder ein neuer Szenentyp bleibt eine Softwareänderung.

Den fachlichen Kern entwerfen wir für die ganze Website. Wir testen ihn anhand der schwierigsten Beispiele, bevor wir den Bestand von 0.3 umstellen. Die Bedienoberfläche kann anschließend je Inhaltsbereich wachsen. Alle Schritte bis einschließlich 0.10 laufen lokal. Die Sicherung des Studio-Quellcodes im öffentlichen GitHub-Repository ist davon unabhängig.

### Etappen im Überblick

| Stand | Was danach möglich ist |
| --- | --- |
| 0.3 sichern | Quellcode, Datenbank und Medien unabhängig wiederherstellen. |
| 0.4a und 0.4b | Gemeinsames Datenmodell prüfen, danach 0.3 verlustfrei übernehmen. |
| 0.5 | Medien einmal ablegen, versionieren und an mehreren Stellen gezielt verwenden. |
| 0.6 | Zweisprachige Seiten samt Pfaden und Menüs ohne Codeänderung veröffentlichen. |
| 0.7 | Alle vorhandenen redaktionellen Sections und globalen Texte bearbeiten. |
| 0.8 | Neue Modelle und weitere strukturierte Einträge über Sammlungen pflegen. |
| 0.9 | 3D-Inhalte, Szenen und Zielverknüpfungen mit Vorschau konfigurieren. |
| 0.10 | Die ganze Website lokal aus Studio betreiben und redaktionelle Änderungen mit Codex vorbereiten. |
| Nach lokaler Abnahme | Getrennte Testumgebung aufbauen, Umstellung proben und kontrolliert live gehen. |

### Ausgangslage

Die Blogmigration einschließlich Suche, RSS und Sitemap ist laut Rückmeldung in 0.3 lokal gelungen. Das [öffentliche Studio-Repository](https://github.com/LauridBergjohann/spatial-studio) ist lesbar. Bei der Prüfung enthielt `main` nur den [Initial-Commit mit README](https://github.com/LauridBergjohann/spatial-studio/commit/6c763d0f852fbb24ea4c16ceefe31bf48092feb9). Für die Beurteilung des implementierten 0.3-Stands ist daher der lokale Checkout maßgeblich. Den aktuellen Remote-Stand vor der Arbeit neu ermitteln. Das vorgeschlagene Modell bezeichnet fachliche Verantwortlichkeiten. Es legt weder neue Tabellennamen noch eine pauschale Neuanlage existierender Tabellen fest.

Im geprüften [Website-Stand `3cebce6`](https://github.com/LauridBergjohann/bergjohann-com/tree/3cebce6475dae9aedba8f74a3cd6504af971efce) liegen 20 Seitendokumente, 3 Blogbeiträge und 6 Brick-Design-Modelle. Die Seiten enthalten 78 Sections auf oberster Ebene und zwei weitere in einem Grid. Zusammen mit dem Blog sind 14 Section-Typen in diesen Dokumenten vertreten. Weitere Inhalte entstehen zur Laufzeit. Die Zählung beschreibt den öffentlichen Stand. Vor dem Umbau hat der Abgleich mit der lokalen Testkopie Vorrang.

Drei konkrete Abhängigkeiten bestimmen die Architektur.

- **Werdegang und Veröffentlichungen.** Ein Timeline-Ereignis verweist auf eine bestimmte Section einer Veröffentlichung. Die Website leitet daraus die Dokumentvorschau ab. Das Studio muss Links auf einzelne Sections auflösen und betroffene Seiten anzeigen können.
- **Startseite und Werkstatt.** Der VW T3 nutzt dieselbe Modellressource in verschiedenen Szenen. Kamera, Position, Maßstab, Linkziel und mobiles Layout gehören zur jeweiligen Verwendung. Die Ressource selbst soll nur einmal gepflegt werden.
- **Brick-Design.** Eine Modellseite entsteht aus Modelldaten, einer Sammlung, Medien, einer Bauanleitung und Teileinformationen. Die Übersicht wird daraus erzeugt. Eine zusätzliche handgepflegte Kopie des Kartenrasters würde beim nächsten Modell veralten.

## 2. Zuständigkeiten

| Bereich | Verantwortung |
| --- | --- |
| Spatial Studio | Redaktion, Mediathek, Inhaltsmodelle, Referenzen, Seitenstruktur, Vorschau, Freigabe, Rücknahme, Importe und lesende Delivery API. Eine SvelteKit-Anwendung mit getrennten Modulen. |
| PostgreSQL | Stabile Identitäten, Versionen, Beziehungen und Regeln. Typisierte JSONB-Daten für variable Inhalte. Bestehende Datenbanktechnik aus 0.3 weiterverwenden. |
| Dateispeicher | Unveränderliche Originale und erzeugte Varianten. Lokal über den heutigen Speicherzugriff, später optional über R2. Die Datenbank enthält Schlüssel und Metadaten. |
| `page-sections` | Wiederverwendbare Section-Typen, Validierung, Textgewinnung und Darstellung. Die redaktionellen Formulare bleiben in Studio. |
| `spatial-elements` | Räumliche Datentypen, Validierung, Rendering, Interaktionen und Übergänge. Studio konfiguriert unterstützte Funktionen mit Daten. |
| `bergjohann-com` | Dünne SvelteKit-Website mit serverseitigem Abruf, Routing, Design und Rendering. Seiten erhalten fertig aufgelöste Daten. Auch Suchergebnisse, Feeds und Sitemap behalten ihre bestehenden öffentlichen URLs. |

```mermaid
flowchart TD
    UI["Studio-Editor"] --> W["Redaktion und Validierung"]
    CLI["Import und Codex"] --> W
    W --> DB["PostgreSQL · Entwürfe und Revisionen"]
    W --> FS["Privater Dateispeicher"]
    DB --> P["Vorschau und Freigabe prüfen"]
    FS --> P
    P --> V["Geschützte Vorschau"]
    P --> R["Freigegebener Stand"]
    R --> API["Delivery API"]
    R --> M["Versionierte Medien"]
    API --> SITE["bergjohann.com"]
    M --> SITE
```

Der freigegebene Stand ist ein logisches Modell innerhalb derselben Anwendung. Die Vorschau nutzt eine getrennte, geschützte Sitzung. Der Leseschlüssel der Website erlaubt ausschließlich den Abruf freigegebener Daten. Es braucht dafür keinen zusätzlichen Dienst und keine zweite Datenbank.

## 3. Was langfristig stabil bleiben soll

| Baustein | Entscheidung | Konsequenz für die Redaktion |
| --- | --- | --- |
| Inhalt | Stabile ID und definierter Typ wie Seite, Beitrag, Modell, Szene, Menü oder Website-Einstellungen. Bestehende fachliche IDs beibehalten oder dauerhaft zuordnen. | Titel und URL dürfen sich ändern. Blog-GUIDs und interne Ziele bleiben erhalten. |
| Entwurf und Revision | Bearbeitbarer Entwurf mit Versionsprüfung beim Speichern. Unveränderliche Revisionen mit Inhaltstyp und Formatversion. | Keine stillen Überschreibungen zwischen Browser, Import und Codex. Frühere Fassungen lassen sich vergleichen und als Entwurf übernehmen. |
| Sprachfassungen | Eine Identität, gemeinsamer Aufbau, sprachabhängige Felder für Texte, Pfade, Medien und Links. DE und EN zunächst gemeinsam freigeben. | Eine Section wird einmal verschoben. Für Birka sind unterschiedliche Titelbilder je Sprache möglich. Fehlende Pflichtübersetzungen verhindern die Freigabe. |
| Sections | Geordnete, typisierte Daten mit innerhalb eines Dokuments über Revisionen stabilen IDs. Wiederverwendbare Inhalte bekommen nur bei eigenständiger Pflege eine eigene ID. | Ein Textabsatz bleibt Teil der Seite. Dieselbe Publikation oder ein Modell kann an mehreren Stellen verwendet werden. |
| Referenzen | Ziel-ID, optional Section-ID, Rolle und Fundstelle aus den Feldern der Revision ableiten. Referenzen für Rückwärtssuche und Prüfungen relational indizieren. | „Wo wird das verwendet?“ zeigt auch verschachtelte Blöcke, Entwürfe, Szenen und freigegebene Stände. Das Register kann neu erzeugt werden. |
| Medien | Logisches Asset, unveränderliche Dateiversion, daraus erzeugte Varianten und Verwendung trennen. Jede Verwendung bestimmt z. B. Ausschnitt, Alt-Text und Sprache. | Ein neues Original überschreibt keine veröffentlichte URL. Hell und Dunkel können zwei bewusst ausgewählte Motive sein. |
| Seiten und Pfade | Hierarchie mit Eltern-ID und Reihenfolge. Sprachabhängige Routen mit Eindeutigkeit innerhalb des Releases, Weiterleitungen und reservierten Pfaden. | Eine Seite kann im Baum umziehen und ihre URL behalten. Bei Pfadwechseln zeigt Studio vorab alle Folgen für Unterseiten und Weiterleitungen. |
| Menüs | Geordnete, separat versionierbare Verweise auf Ziele, mit optionalem Menütitel. Breadcrumbs verwenden eine definierte Hauptposition. | Eine Seite kann ohne Menüeintrag existieren oder in Hauptmenü und Footer erscheinen. |
| Freigabe | Ein Release hält die ausgewählten Revisionen, aufgelösten Referenzen und Medienversionen fest. Ein aktiver Verweis bestimmt den öffentlich lesbaren Stand. | Ein Beitrag kann allein erscheinen. Eine neue Seite kann mit Menü, Medien und Weiterleitungen in einem Schritt live gehen. |
| Auslieferung | Aus einer Freigabe entstehen die benötigten sprachbezogenen Seiten, Listen, Suchtexte und URLs. Die bestehende Blog-API bleibt während des Umbaus kompatibel. | Die Website benötigt keinen Datenbankzugriff und keine Schleife, die jede Section einzeln abruft. |

### Schnittstellen an einem Beispiel

Ein redaktioneller Link im Werdegang speichert die Ziel-ID `publications` und die ID der verlinkten Section. Studio prüft beim Freigeben beide Ziele und erzeugt die deutsche und englische URL mit Anker sowie die für dieses Ereignis gewählte Dokumentvorschau. Die Website bekommt die aufgelösten Felder im passenden Format von Page Sections. Ein Wechsel zu einer neuen URL erfordert damit keine manuelle Suche nach Textpfaden in allen Artikeln.

Die schreibende Seite des Studios bearbeitet Entwürfe. Der veröffentlichte Lesezugriff liefert nach und nach neben Beiträgen auch Seiten nach Sprache und Pfad, globale Einstellungen, Menüs, Sammlungen, Modelle und Szenen. Bei gelöschten oder verschobenen Pfaden kann die Website eindeutig zwischen Seite, Weiterleitung und unbekanntem Ziel unterscheiden. Vorhandene Endpunkte und die Such- und Feedlogik aus 0.3 werden über Adapter weitergenutzt. Der redaktionelle Datensatz und das ausgelieferte Format dürfen sich unabhängig entwickeln.

### Drei unabhängige Arten von Änderungen

1. **Datenbankstruktur.** Neue Beziehungen, Eindeutigkeitsregeln oder Indizes können SQL-Migrationen benötigen. Ergänzen, vorhandene Daten nachziehen, Ergebnisse vergleichen, Leser umschalten und alte Strukturen erst nach der Rückfallfrist entfernen.
2. **Inhaltsformat.** Neue Felder oder Blockvarianten bekommen definierte Regeln. Ein Leser kann ältere Fassungen in die aktuelle Arbeitsform überführen. Beim Speichern entsteht eine neue Fassung. Alte freigegebene Revisionen bleiben unverändert. Formatversionen sind unabhängig von npm-Paketversionen.
3. **Delivery API.** Öffentliche Antwortformate nur gezielt ändern. Ergänzungen über Vertragstests absichern. Bei inkompatiblen Änderungen eine Übergangszeit mit beiden Versionen vorsehen.

Für einen neuen Section-Typ genügen im Normalfall ein definiertes Schema, Editor, Validierung und Renderer. Ein neuer Datenbankentwurf pro Section entfällt. PostgreSQL bleibt für Identität, Eindeutigkeit, Integrität und gezielte Abfragen zuständig. Große Binärdaten oder generierte Teilelisten werden über Referenzen eingebunden. Ein frei konfigurierbarer Datenmodell-Editor, Mandantenfähigkeit und eine universelle Tabelle mit beliebigen Schlüsseln bringen für diese Website derzeit wenig Nutzen.

## 4. Wie Redakteure arbeiten

Die dreispaltige Arbeitsfläche aus 0.1 bleibt erhalten. Die linke Navigation wechselt zwischen **Seiten**, **Beiträge**, **Sammlungen**, **Medien**, **Szenen**, **Navigation**, **Releases** und **Website**. Im jeweiligen Editor stehen links Struktur und Auswahl, in der Mitte die Vorschau und rechts die Eigenschaften. Ein Verwendungsnachweis, DE/EN-Vergleich, Änderungsvorschau und Versionsverlauf funktionieren übergreifend. Für die eigenen Publikationen im Bereich „Über mich“ empfiehlt sich der Sammlungsname „Publikationen“, für die technische Freigabe „Releases“.

### Eine Änderung veröffentlichen

1. **Auswählen.** Studio zeigt die gewählten Entwürfe und ihre Abhängigkeiten. Für jede weitere Referenz gilt zunächst der zuletzt freigegebene Stand. Noch unveröffentlichte Ziele müssen bewusst in die Freigabe aufgenommen werden.
2. **Prüfen.** Die Vorschau verwendet genau den geplanten Stand. Sie zeigt betroffene Seiten, fehlende Übersetzungen, fehlende Dateien, ungültige Section-Ziele, doppelte Routen und Weiterleitungsschleifen. Enthaltene Verweise werden auf Zyklen geprüft. Normale gegenseitige Seitenlinks bleiben erlaubt.
3. **Vorbereiten.** Medienvarianten und die benötigten Ausgaben für beide Sprachen vorbereiten. Der neue Stand ist bis zur Aktivierung nur in der geschützten Vorschau verfügbar. Dateien müssen vor der Aktivierung vollständig vorhanden sein.
4. **Aktivieren.** Den aktiven Stand in einer kurzen Datenbanktransaktion wechseln. Bei einem konkurrierenden Release erneut prüfen. Eine Seitenanfrage bindet Menü, Seite und abhängige Daten an dieselbe Release-ID. Suchdaten, RSS und Sitemap beziehen denselben freigegebenen Bestand.
5. **Zurückgehen.** Die vorangegangene Freigabe kann als Ganzes reaktiviert werden. Soll nur eine Seite zurückgesetzt werden, ihre alte Revision als neuen Entwurf übernehmen und erneut prüfen. Die Aufbewahrung von Medien muss den unterstützten Rücksprungzeitraum abdecken.

**Beispiel mit einem geteilten Bild.** Ein Bild erscheint in einem Artikel und auf der Startseite. In der Mediathek wird eine zweite Version hochgeladen. Die Redaktion kann die neue Version für den Artikel auswählen und ausschließlich diesen veröffentlichen. Die Startseite behält die frühere Version. Eine Funktion „Überall ersetzen“ erstellt zunächst eine prüfbare Änderungsliste. Das endgültige Löschen bleibt gesperrt, solange geschützte Verwendungen bestehen.

**Technisch klein anfangen.** Bei der aktuellen Größe genügt ein Release-Verzeichnis mit Verweisen auf unveränderliche Revisionen und Dateiversionen. Für jedes Release dürfen die wenigen aufgelösten Seitendaten zunächst komplett neu berechnet werden. Binärdateien werden nicht kopiert. Erst bei messbarem Bedarf einzelne Ausgaben inkrementell aufbauen.

## 5. Umsetzungsplan mit Abnahmekriterien

Die Versionsnummern sind vorgeschlagene, einzeln testbare Entwicklungsstände. Jede Stufe erhält ein eigenes Ergebnis. Ein Wechsel der Quelle erfolgt jeweils zuerst in der vorhandenen lokalen Testwebsite.

### Vor 0.4 · Stand 0.3 sichern

- Das öffentliche Repository [LauridBergjohann/spatial-studio](https://github.com/LauridBergjohann/spatial-studio) als Ziel für den Studio-Quellcode nutzen. Vor dem ersten Push Ziel, Sichtbarkeit, Remote-Historie, lokale Historie und ignorierte Dateien prüfen. Vorhandene Remote-Commits und die lokale Arbeit erhalten. Keine erzwungenen Pushes. Vorbereiten und Veröffentlichen bleiben getrennte Schritte.
- Code, Lockfile, Migrationen, Dokumentation und synthetische Testdaten versionieren. Keine Secrets, privaten Entwürfe, importierten Originalinhalte, Uploads oder Datenbanksicherungen einchecken. Den geprüften 0.3-Stand lokal markieren. Bei späterer ausdrücklicher Beauftragung des Pushs die auf GitHub angekommene Commit-ID prüfen.
- Die Website-Integration aus 0.2 und 0.3 getrennt sichern. Ausgangscommit, Patchreihenfolge und geprüfte Patches oder ein lokales Git-Bundle geschützt aufbewahren. Die öffentliche Website bleibt unverändert.
- Gemeinsam eine Datenbanksicherung, die dazugehörigen unveränderlichen Mediendateien und ein Manifest mit Dateiprüfsummen sichern. Eine geschützte zweite Kopie auf einem anderen Speichermedium vorsehen. Wiederherstellung in leeren lokalen Verzeichnissen proben.

**Abnahme** · Aus dem gesicherten Quellstand und den separaten Daten lassen sich Studio und Testwebsite starten. Beiträge, Medien, RSS-GUIDs und URLs stimmen mit dem Ausgangszustand überein.

### 0.4a · Datenmodell an vier Beispielen prüfen

- Den echten 0.3-Stand dokumentieren und vorhandene Tabellen, Services, API-Verträge, Migrationsskripte und Tests den Verantwortlichkeiten aus Abschnitt 3 zuordnen. Jede Struktur als „weiterverwenden“, „ergänzen“ oder „ablösen“ kennzeichnen.
- Mit kleinen, ausführbaren Beispielen auf isolierten Daten vier Fälle durchspielen. Erstens Blogbeitrag mit geteiltem Tag-Nacht-Bild. Zweitens Timeline mit Section-Verweis zur Publikation. Drittens neue Seite mit zwei Sprachpfaden und Menüänderung. Viertens ein Modell in zwei Szenen mit eigener Platzierung sowie einer versionierten Ressourcengruppe.
- Zusätzlich einen neuen Section-Typ und eine ältere Inhaltsversion testen. Vor dem Umbau typische Rückfragen der Redaktion beantworten, etwa welche veröffentlichten Seiten noch eine alte Modellversion nutzen.

**Abnahme** · Datenmodell, API-Beispiele, Übergang von 0.3 und Rückfallweg sind nachvollziehbar. Die Beispiele benötigen keine eigene Tabelle pro Section. Die bestehende Entwicklungsdatenbank bleibt unberührt.

### 0.4b · Gemeinsamen Kern lokal einführen

- Nur die bestätigten Lücken schließen. IDs, typisierte Revisionen, Medienversionen, Referenzen, Sprachpfade und Release-Mitgliedschaft gemeinsam umsetzen. Vorhandene Blogveröffentlichungen als ersten freigegebenen Stand abbilden. Ältere Revisionen, unveröffentlichte Änderungen und Originalzeitpunkte erhalten.
- Erst eine wiederhergestellte 0.3-Kopie migrieren. Mit bisherigen API-Antworten, URLs, Suchtreffern, Feed-GUIDs und Sitemap vergleichen. Unterstützte alte Inhaltsversionen explizit testen. Den erneuten Lauf und den Abbruch mit anschließendem Wiederanlauf prüfen.
- Erst nach bestandener Probe den lokalen Arbeitsbestand gesichert umstellen. Den umfangreichen Editor-Ausbau danach starten.

**Abnahme** · Der Blog verhält sich wie in 0.3. Ein gescheitertes Release ändert weder Daten noch sichtbare Medien. Ein erfolgreicher Rücksprung stellt den früheren Stand vollständig her.

### 0.5 · Zentrale Mediathek

- Gemeinsamer Medienwähler, Upload, Suche, Filter, Sammlungen, Metadaten, Quelle, Rechtehinweise, Vorschau, Dateiversionen und Verwendungsnachweis. Aus dem Editor direkt zu den verknüpften Verwendungen springen.
- Mit Bildern, PDFs und Dokumentseiten beginnen. Danach Video, externe Quellen, GLB, Umgebungsbilder und zusammengehörige Dateien unterstützen. Je Medientyp zulässige Formate und Prüfungen festlegen.
- Originale, redaktionell gewählte Alternativen und regenerierbare Ableitungen unterscheiden. Für PDF-Vorschauen, Bauteilbilder und 3D-Pakete Erzeugungsregeln oder Herkunft festhalten. Technische Dateien wie Schriftarten, Decoder und Runtime-Code bleiben Teil der Anwendung.

**Abnahme** · Ein gemeinsam genutztes Bild gezielt nur in einer Verwendung aktualisieren. Ein PDF mit Vorschauseiten und ein Modellpaket lassen sich versionieren, vollständig prüfen und auf die vorige Fassung zurückstellen.

### 0.6 · Seiten, URLs und Navigation

- Seitenbaum mit Anlegen, Duplizieren, Verschieben, Sortieren, Archivieren und Wiederherstellen. Lokalisierte URLs, SEO-Felder, interne Ziele, Section-Anker, Weiterleitungen, Hauptmenü, Footer und Breadcrumbs bearbeiten.
- Zuerst eine einfache Seite und eine neue Unterseite vollständig über Studio ausliefern. Standardseiten werden über eine generische Route aufgelöst. Spezielle Vorlagen und reservierte technische Routen werden explizit registriert.
- Die echten Seiten in der Testkopie für eine angemeldete Vorschau verwenden. Entwürfe sind für Suchmaschinen und die Delivery API unsichtbar.

**Abnahme** · Eine neue zweisprachige Unterseite ohne Build anlegen, im Menü verlinken, umbenennen und verschieben. Alte URLs werden korrekt weitergeleitet. Eine Seite darf aus dem Menü verschwinden und weiterhin unter ihrer URL erreichbar sein.

### 0.7 · Alle verwendeten Page Sections und globalen Texte

- Ein gemeinsames Verzeichnis von Blocktypen ordnet jedem Typ Validierung, Standardwerte, Vorschau, Editor und Formatversion zu. Felddefinitionen für einfache Eingaben wiederverwenden. Für Timeline, Grid, Dokumente, Video-Kapitel und Vergleiche passende Fachansichten bereitstellen.
- Die 14 in Seiten und Beiträgen ermittelten Typen abdecken. Verschachtelte Sections, Karten, Aktionen und verlinkte Inhalte vollständig bearbeiten. Alle 20 Seitendokumente einlesen, den Seitentyp „Beispiele“ explizit behandeln und besondere Hero-Bereiche für 0.9 markieren.
- Website-Name, Autorenangaben, Social Links, globale SEO-Vorgaben, Brand-Medien, Footer und nutzerseitige Texte über strukturierte Einstellungen pflegbar machen. Technische Schlüssel und Platzhalter validieren.

**Abnahme** · Die vorhandenen redaktionellen Felder der Standardseiten sind ohne JSON-Handarbeit pflegbar. Öffnen und unverändertes Speichern verliert keine Inhalte. Werdegang, Publikationen und Hobbys sind die anspruchsvollsten Vergleichsseiten.

### 0.8 · Sammlungen und wiederverwendbare Fachdaten

- Modellkatalog, Zusammenstellungen, Referenzen, Autoren, Anleitungen, Teilelisten und Downloads in strukturierte Einträge überführen. Den Schritt von den sechs vorhandenen Modellen zu einem siebten durchspielen.
- Karten, Übersichten und verwandte Beiträge über definierte Abfragen aus freigegebenen Einträgen erzeugen. Jede Abfrage hat klare Filter, Reihenfolge und Grenzen. Keine frei ausführbaren Datenbankabfragen aus dem Editor.
- Publikationen und weitere Inhalte nur bei tatsächlichem Wiederverwendungsbedarf aus ihren Seiten herauslösen. Feste Ziel-IDs oder eine geprüfte Zuordnung bewahren bestehende Links und Anker.

**Abnahme** · Ein siebtes Testmodell erscheint mit Detailseite, Vorschau, Downloads, Verweisen, Suche und Sitemap. Dafür ist keine zusätzliche handgepflegte Karte und keine neue SvelteKit-Route erforderlich.

### 0.9 · Räumliche Inhalte und Szenen

- Vier Ebenen trennen. Die **Ressource** enthält Geometrie und technische Varianten. Das **Objekt** beschreibt etwa den VW T3 mit Titel und Medien. Eine **Platzierung** definiert Position, Größe, Ziel und Verhalten an einem bestimmten Ort. Die **Szene** enthält Umgebung, Licht, Kameras, responsive Ansichten und Platzierungen.
- Daten aus Schreibtisch, Software-Hero, Blogfenster, Modellbau und Werkstatt inventarisieren. Inhaltliche Einstellungen wie Motive, Beschriftungen, Materialvarianten, Links, Fensterinhalte, Beleuchtung und Kamerawerte über typisierte Felder und Live-Vorschau bearbeiten. Ein vorhandenes Übergangsprofil kann gewählt werden. Algorithmen, Shader und Ausführung der Kamerafahrten bleiben im Code.
- Bei zusammengehörigen Ressourcen die gesamte kompatible Gruppe fixieren, etwa Geometrie, Vorschaubild, Baufolge und Inspektionsdaten. Fehlende Bestandteile vor der Freigabe erkennen. Gemeinsame Ressourcen behalten eine konsistente Identität für den Übergang zwischen Szenen.
- Mit numerischen Eigenschaften, Auswählen in der Vorschau und Übernahme der aktuellen Kamera beginnen. Freies Modellieren, CAD und ein vollständiger 3D-Editor sind für die redaktionelle Pflege nicht erforderlich.

**Abnahme** · Den VW T3 auf dem Schreibtisch anders platzieren, ohne seine Stellung in der Werkstatt zu verändern. Eine neue Modellfassung gezielt freigeben. Monitorübergang, Dark Mode, mobile Ansicht, Bauanleitung und Inspektion bleiben funktionsfähig.

### 0.10 · Gesamte Website lokal abnehmen

- Das Verzeichnis aller Inhalte gegen den lokalen Stand abschließen. Für jeden redaktionellen Wert einen Editor, eine validierte Quelle und einen Test benennen. Auch Texte in Svelte-Komponenten, Fehlerseiten, alternative Medien, Modellbeschriftungen und bislang hart kodierte Ziele prüfen.
- Veröffentlichte Daten aus Studio für alle Verbraucher der Testwebsite aktivieren. Der letzte Abnahmelauf startet aus einem sauberen Build, in dem frühere redaktionelle JSON-Dateien und statische Originalmedien als Quellen gesperrt sind. Technische Ressourcen bleiben verfügbar. Keine verdeckten Ersatzdaten.
- DE und EN, Desktop und Mobil, Hell und Dunkel sowie Direktaufrufe und Navigation vergleichen. Suche, RSS, Sitemap, Metadaten, Redirects, Medienfreigabe und Rücknahme testen. Den Ausfall des Studios simulieren und den letzten freigegebenen Stand beziehungsweise einen definierten Fehler prüfen.
- Codex über einen lokalen Import und Export oder eine kleine CLI an dieselbe Redaktionslogik anbinden. Vorschläge als Entwurf mit Versionsprüfung, Änderungsansicht und Validierung übernehmen. Die Veröffentlichung bleibt ein bewusster Schritt in Studio. Eine eigene MCP-Schnittstelle kann später darauf aufsetzen.

**Abnahme** · Eine neue Unterseite mit Navigation, wiederverwendeter Szene, Bild und verknüpftem Blogbeitrag gemeinsam veröffentlichen. Danach exakt auf den vorherigen Stand zurückgehen. Beides funktioniert ohne Website-Deployment. Die komplette Wiederherstellung aus einer Sicherung ist in einer zweiten lokalen Umgebung belegt.

### Erst danach · Testumgebung und Produktion

1. **Getrennte Testumgebung.** Erst nach Freigabe des lokalen Ergebnisses Neon, R2 und Hosting mit eigenen Zugangsdaten einrichten. Zugriff auf das Eigentümerkonto, Entwurfsmedien, Vorschau, Schlüsselwechsel, Sicherungen und Wiederherstellung prüfen. Kosten anhand tatsächlicher Speichergrößen, Zugriffe und Übertragungen bewerten.
2. **Generalprobe.** In einen leeren Zielbestand importieren. Dateiprüfsummen, Referenzen, alle Sprachrouten, HTTP-Antworten und reale Ladezeiten mit lokal vergleichen. Vor der Umschaltung neue redaktionelle Änderungen erfassen oder eine kurze Bearbeitungspause vereinbaren. Keine zwei gleichzeitig führenden Redaktionssysteme.
3. **Produktiver Wechsel.** Website-Integration separat prüfen und übernehmen. Das getestete Release aktivieren. Vorherigen Website-Build und kompatiblen Inhaltsstand für einen Rückweg bereithalten. Beim Zurückschalten nachträgliche Studio-Änderungen sichern.
4. **Aufräumen.** Bisherige lokale Quellen und Übergangscode erst nach stabiler Abnahme und geprüftem Rückweg entfernen. Änderungen am öffentlichen Website-Repository bleiben ein gesonderter Schritt.

## 6. Entscheidungsregeln für spätere Erweiterungen

| Änderungswunsch | Vorgehen |
| --- | --- |
| Ein zusätzliches Bildfeld in einer Section | Optionales Feld, Standardwert, Editor und Tests. Alte Inhalte bleiben lesbar. |
| Eine neue, eigenständig gepflegte Baureihe | Neuer typisierter Eintrag mit vorhandenen Revisions-, Referenz- und Freigaberegeln. |
| Mehrsprachige Kampagne mit drei neuen Seiten | Mehrere Revisionen in einem Release. Keine neue Tabellenfamilie für die Kampagne. |
| Volltextsuche wird messbar langsam | Suchtexte bereits bei Freigabe erzeugen und gezielt indizieren. Erst mit Messwerten über eine separate Suche entscheiden. |
| Ein neues Feld muss eindeutig sein oder sehr häufig gefiltert werden | Eine passende relationale Spalte, Tabelle oder einen Index ergänzen. Das ist eine begründete Datenbankänderung. |
| Ein neuer interaktiver Szeneneffekt | In der zuständigen Bibliothek entwickeln und veröffentlichen. Anschließend über einen typisierten Parameter in Studio freischalten. |

## 7. Startauftrag für Codex · 0.4a

Die folgenden Absätze fassen den Start zusammen. Der separate Auftrag beschreibt zusätzlich 0.4b und die zugehörigen Abnahmekriterien. In beiden Phasen gelten lokale Commits. Eine Veröffentlichung des Quellcodes auf GitHub erfordert einen eigenen Auftrag.

> Prüfe den tatsächlichen lokalen Stand von Spatial Studio 0.3 und der bestehenden Website-Testkopie. Der erste Auftrag umfasst die Bestandsaufnahme, einen belastbaren Entwurf des gemeinsamen Inhaltsmodells und automatisierte Machbarkeitstests mit isolierten Daten. Dokumentiere vor Änderungen den Sicherungsstand von Studio, Website-Integration, Datenbank und Medien. Halte den Zustand des öffentlichen GitHub-Remotes und einen sicheren Weg zur Quellcodesicherung fest.
>
> Ordne alle redaktionellen Quellen der Website den geplanten Typen zu. Ergänze die nachfolgende Bestandsliste um bislang übersehene Daten aus TypeScript, Svelte, Assembly, Inspection und globalen Texten. Erarbeite im Studio-Repository ein logisches Datenmodell, eine Zuordnung von 0.3 auf das Zielmodell, konkrete Beispielobjekte, einen Migrations- und Rückfallplan sowie die vier Tests aus 0.4a. Nutze bestehende Dienste und Pakete. Zeige, welche neuen Tabellen oder Regeln wirklich erforderlich sind.
>
> Führe die Tests lokal aus und dokumentiere die Ergebnisse einschließlich offener Entscheidungen. Verändere keine bestehende redaktionelle Datenbank, keine Original-Repositories und keine produktiven Systeme. Keine Cloud-Einrichtung und kein automatisches Deployment. Halte die Ergebnisse in getrennten lokalen Commits fest. Beende diesen Auftrag vor der eigentlichen Migration aus 0.4b.

## Anhang · Bestandsliste für den Abgleich

Die Stufen geben an, wann ein Bereich vollständig abgenommen werden soll. Seitenstammdaten können früher importiert werden. Mehrfach vorkommende Section-Typen erscheinen je Seite nur einmal. Die Zuordnung ist ein Plan, kein Bericht über abgeschlossene Migrationen.

| Seite | ID | In den JSON-Daten verwendete Typen | Ziel | Besondere Prüfung |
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

**Dateibestand** · Unter `static/` wurden 1.072 WebP-Dateien, 47 GLB-Dateien und sechs PDFs gezählt. 664 der WebP-Dateien liegen unter `assets/inspection/`. Diese Rohzahlen sind keine Anzahl eigenständiger redaktioneller Assets. Vor dem Import klären, welche Dateien Originale, Varianten, Modellbestandteile, technische Hilfsdateien oder neu erzeugbare Vorschauen sind.

### Quellen und technische Orientierung

- [Seitendaten und Sammlungen](https://github.com/LauridBergjohann/bergjohann-com/tree/3cebce6475dae9aedba8f74a3cd6504af971efce/src/lib/server/data), [Seitenauflösung](https://github.com/LauridBergjohann/bergjohann-com/blob/3cebce6475dae9aedba8f74a3cd6504af971efce/src/lib/server/content.ts), [Blog](https://github.com/LauridBergjohann/bergjohann-com/blob/3cebce6475dae9aedba8f74a3cd6504af971efce/src/lib/server/blog.ts)
- [Szenen und globale Inhalte](https://github.com/LauridBergjohann/bergjohann-com/tree/3cebce6475dae9aedba8f74a3cd6504af971efce/src/lib), [spezielle SvelteKit-Routen](https://github.com/LauridBergjohann/bergjohann-com/tree/3cebce6475dae9aedba8f74a3cd6504af971efce/src/routes), [Dateibestand](https://github.com/LauridBergjohann/bergjohann-com/tree/3cebce6475dae9aedba8f74a3cd6504af971efce/static)
- [PostgreSQL zu JSON-Daten](https://www.postgresql.org/docs/current/datatype-json.html), [Sicherung mit SQL-Dumps](https://www.postgresql.org/docs/current/backup-dump.html), [Beispiel für schrittweise Schemaumstellung](https://www.prisma.io/docs/guides/database/data-migration). Das Migrationsprinzip lässt sich mit dem vorhandenen Werkzeug umsetzen.
