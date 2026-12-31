# Abnahme 0.9

Die Tests mit Datenbestand gehören in eine **entbehrliche Wiederherstellung**. Die Skripte für leere Testdatenbanken erzeugen ihre eigenen synthetischen Inhalte. Die Proben mit Website und Szenen erwarten die persönlich eingerichtete lokale Testkopie. Der öffentliche Checkout enthält keine privaten Ausgangsdaten, Anmeldedaten oder Medien.

## Prüfpfad

Auf der [Abnahme von 0.8](../0.8/Abnahme.md) aufbauen. Node 24, npm, lokaler Docker-Kontext mit PostgreSQL 18 Alpine, Playwright Chromium und die dort genannten PDF-Werkzeuge verwenden. Die vier zusätzlichen Regressionen bilden die Tests für Position, Kartenreserve, gemeinsames Bildfeld und Empfehlungsanker. Sie scheiterten vor der Korrektur einzeln und bestanden danach.

~~~powershell
npm ci
npm run setup
npm run check
npm run build
npm run test:rich
npm run test:catalogue
npm run test:review-08
npm run test:review-07
npm run test:review-save
npm run test:domains
npm run test:review-04b
npm run test:review-05
npm run test:review-06
npm run test:core
npm run test:upgrade
npm run test:media
npm run test:resources
npm test
~~~

Für die nächsten drei Befehle muss die getrennte lokale Testwebsite neben Studio liegen. In dieser Kopie `npm run build:preview` ausführen. `TEST_SITE_BUILD` auf das absolute Stammverzeichnis der gebauten Kopie setzen.

~~~powershell
npm run test:sources
npm run test:migration
npm run test:integration
~~~

## Tests mit bestehendem Inhalt

Je Testkopie eigene Anwendungskonfiguration, Medien, Website-Lesekonfiguration und Ports verwenden. `STUDIO_INSTANCE=rehearsal` mit Systemkennung und privatem Medienpfad einrichten. Für den Studio-Server, den Website-Server und die Probe getrennte Terminals verwenden. Die beiden Server während Veröffentlichung und Rücksprung weiterlaufen lassen. Mit `$config` und `$siteConfig` sind private Dateien der jeweiligen Wiederherstellung gemeint.

~~~powershell
node --env-file=$config scripts/serve.ts
# Im Website-Ordner
node --env-file=$siteConfig node_modules/vite/bin/vite.js preview --mode preview --host 127.0.0.1 --port $sitePort --strictPort
# Im Studio-Ordner
node --env-file=$config tests/rich-site.ts
~~~

Weitere Tests im dritten Terminal ebenso direkt mit Node ausführen. In der Testkonfiguration `ORIGIN` auf Studio und `WEBSITE_ORIGIN` auf den Testserver richten. Bei `npm run test:…` die Konfiguration im Prozess bereitstellen. Die für die Übernahme erforderlichen Befehle stehen in [Wechsel](Wechsel.md). Die Namen in der Matrix bezeichnen Dateien in `tests/` mit der Endung `.ts`.

| Nr. | Probe und Ausgangspunkt | Ergebnis der lokalen Abnahme |
| --- | --- | --- |
| 1 | Review-Suiten, `review-publish`, migrierte Kopie vor Szenenübernahme | Bestanden. Negative und reparierte Fälle, Indexaufbau, Vorschau, Veröffentlichung, Rücksprung. |
| 2 | `rich` und `rich-site` vor Übernahme | Bestanden. ProseMirror, fünf Links, Satzzeichen, Auswahl und Zwischenablage, weicher und harter Umbruch, unabhängige Sprachen und geordnete Tag-Parameter. |
| 3 | `heading` und `components` vor Übernahme | Bestanden. Semantik, berechnete Größe, Ausrichtung, Vorschauseiten und Timeline. Alle 16 Typen im Editor. |
| 4 | `pictures` vor Übernahme | Bestanden. Motiv in Karte und Hero, konkrete Browserauswahl bei mehreren Pixeldichten, Austausch und Rücksprung. |
| 5 | Jeweils frische Kopie für `removal` und `videos` | Bestanden. Exklusive Ableitungen, historische und inaktive Bezüge, konkurrierende Verwendung, Wiederanlauf. Direkte Quellen und Anbieter, lokale Formate, Spuren, Kapitel und Bereiche. Externe Wiedergabe ohne echte Anbieterzugriffe simuliert. |
| 6 | `spatial` nach Vorbereitung der ersten Strecke. `spatial-ui` auf der vollständigen Übernahme | Bestanden. Echte Mesh-Auswahl, getrennte Posen, Übernahme der Kamera und erneutes Öffnen, gemeinsames Objekt, Freigabe und Rückweg. |
| 7 | `spatial-loader` mit vorbereiteter Übernahme, `spatial-site` nach Aktivierung | Bestanden. Decoder und zwei Instanzen pro Ressource, 29 Platzierungen in fünf Szenen je Sprache, Materialfenster und Ebenen. Browserprüfung auf der vollständigen und der entkernten Website. |
| 8 | `seventh` → `model-journey` → `place-model` → `model-stage` auf einer eigenen Übernahme | Bestanden. Siebtes Modell, historische Adressen und Kurzlink, Übernahme des Positionsvorschlags, umgekehrte Reihenfolge bei stabilen Posen, Baufolge und Teileauswahl. |
| 9 | `new-scene` auf einer vollständigen Übernahme | Bestanden. Neue Seite, Kamera, zwei Instanzen mit separaten Zielen und Rückweg. Gemeinsame Aktivierung mit der Navigation in zwei Sprachen. Keine neue Route. |
| 10 | `transitions` und `spatial-fallback` nach Übernahme | Bestanden. Fünf Paare in beide Richtungen, ausgeschlossene Paarung, Detail, Fotos, Software und Blog mit zwei Artikeln. Messung der 3D-Zustände und separate Navigationstests bei reduzierter Bewegung, Tastatur, Touch, Fragment und Abbruch. |
| 11 | `release-guard`, `space-guard`, `domain-desk`, `exchange` und separater API-Ausfall | Bestanden. Versionen, Datei und Material, zwei Sitzungen, abgelehnte Freigabe. Die Website ohne alte redaktionelle Quellen lieferte bei abgeschalteter API Fehlerstatus. |
| 12 | `release-guard`, `place-model`, `reuse` und gesonderte Komplettwiederherstellung | Bestanden. Aktivierungswechsel mit erhaltenen Arbeitsständen, frühere Verträge und unabhängige Wiederherstellung beider Anwendungen. |

`release-guard` simuliert vorübergehend einen Dateiausfall. Die Abnahme verwendet separate Wiederherstellungen vor den Schreibproben. `collections-race` braucht den Stand vor der Modellübernahme. Die sechs ursprünglichen Modelle vor dem siebten Modell mit `model-sources`, `model-delivery`, `model-lists`, `guide-previews` und `import-collections` prüfen. `catalogue-load` fügt zahlreiche Testentwürfe hinzu und läuft zuletzt auf seiner Kopie.

## Auswertung

`SPATIAL_MATRIX=yes` aktiviert die 72 Seitenaufrufe der DOM-Matrix ohne WebGPU. `STAGE_BROWSER=chrome` wählt für die Bühnenproben lokal installiertes Chrome. Die Vorgabe verwendet Chromium mit Software-WebGPU. `STAGE_CLOCK=step` macht die Animation bei niedriger Bildrate in Teilschritten prüfbar. Die tatsächliche Laufzeit separat messen. `TEST_SHOTS` darf nur auf einen privaten absoluten Pfad zeigen. Dateien und Traces lokal halten.

Der Schreibtisch benötigte in beiden Ständen je 13 verschiedene GLBs und 4.937.844 Bytes. Bei drei Rückwegen blieb die Anzahl an HTTP-Anfragen gleich. Das übertragene Volumen stieg von rund 1,47 auf 2,71 MB. Der Browser darf die widerrufbaren Medien nicht dauerhaft vorhalten. Das bleibt ein Optimierungspunkt. Die Messung stellt keine Zusage für andere Geräte dar. Reale Mobilgeräte, komplette Website-Testmatrix, zusätzliche Grafikkarten und unabhängige Bewegung der HTML-Teilflächen bleiben offen. Die ausführlichen Messungen, das Datenprotokoll und die Bilder sind Teil der privaten Übergabe.
