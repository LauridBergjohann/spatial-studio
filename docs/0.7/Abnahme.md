# Abnahme und Rückkehr

## Reproduzierbar ohne Website-Daten

Node 24, npm, den lokalen Docker-Kontext mit Linux-Containern, PostgreSQL 18 Alpine und Playwright Chromium verwenden. In einem frischen Checkout `npm ci` und `npm run setup` ausführen. Die beim Setup lokal erzeugte `.env` liefert das für die Build-Analyse benötigte Authentifizierungsgeheimnis. Für einen reinen Testlauf keine privaten Umgebungsvariablen laden. Die isolierten Datenbanktests richten jeweils einen eigenen kurzlebigen Cluster mit getrennten Rollen, Ports und einem eigenen Medienverzeichnis ein. Die Tests dürfen keine laufende Redaktionsinstanz verwenden.

```powershell
npm run check
npm run build
npm run test:catalogue
npm run test:review-04b
npm run test:review-05
npm run test:review-06
npm run test:core
npm run test:upgrade
npm run test:media
npm run test:resources
npm test
```

`samples.ts` enthält zweisprachige Beispiele einschließlich der Typen, die in den örtlichen Quellen nicht vorkommen. `types.ts` prüft Bearbeitung, Duplikat, fehlerhafte Eingaben und öffentliche Projektion. Die übrigen Katalogtests prüfen zusätzliche Felder, alte Formen, Medienzweige, Links, Rich Text, Links in Markdown und Vorlagen. Die Tests im synthetischen Redaktionsablauf starten die gebaute Anwendung einschließlich Anmeldung und Freigabe. Eigene Editor-Testdaten außerhalb des Testlaufs beschreibt die [README](../../README.md).

## Lokale Integration

In der eigenständigen Testwebsite den Vorschau-Build mit `npm run build:preview` erstellen. In Studio `TEST_SITE_BUILD` auf das absolute Stammverzeichnis dieses Builds setzen und `npm run test:migration` und `npm run test:integration` ausführen. Die Blogprüfung verwendet auch den älteren Lesepfad. `npm run test:sources` liest ausschließlich die benachbarte Website-Kopie. `npm run verify:blog` prüft die lokal laufende Website lesend.

Für die folgenden Tests pro schreibendem Ablauf eine neue Wiederherstellung verwenden. `STUDIO_INSTANCE=rehearsal`, tatsächliche PostgreSQL-System-ID, eigene Anmeldedaten, Datenbank-Port außerhalb der Arbeitsports 5481 bis 5485, Medienverzeichnis außerhalb des Arbeitsbestands und zwei eigene HTTP-Ports eintragen. Für die Website `BLOG_SOURCE=studio`, `SPATIAL_STUDIO_URL` und `SPATIAL_STUDIO_READ_TOKEN` auf diese Kopie ausrichten. Keine privaten Daten oder generierten Dateien in Git aufnehmen. Beide Programme aus dem passenden Build starten. Zugangsdaten über private Umgebungsdateien laden.

```powershell
# In Studio, $config bezeichnet nur die Wiederherstellung
node --env-file=$config scripts/serve.ts
# In der Website-Kopie, mit separater Konfiguration und freiem Port
node --env-file=$siteConfig node_modules/vite/bin/vite.js preview --mode preview --host 127.0.0.1 --port $sitePort --strictPort
# Im zweiten Studio-Terminal den jeweils passenden Einstieg direkt ausführen
node --env-file=$config tests/imported.ts
```

Bei schon geladener Testumgebung sind die entsprechenden npm-Skripte gleichwertig. Unter Node 24 mit separater Umgebungsdatei die Testdatei direkt aufrufen. `--run` kann die Datei beim Start des Folgebefehls übergehen. Die Zielprüfung weist diesen Fall ab. `TEST_SHOTS` ist ein optionaler absoluter Pfad außerhalb von Git.

| Testdatei in `tests/` | Voraussetzung und fachliche Prüfung |
| --- | --- |
| rehearsal.ts | Vor dem Seitenimport, erste Aktivierung. Historische Beiträge, Entzug, URLs, Feeds, Rücksprung |
| pilot.ts | Nach dem Pilotimport. Inhalte, alte Projektbezüge, Übernahmegrenze |
| pages.ts, links.ts | Nach Pilot und Menüs. Transaktionen mit Rollback, Konflikte, tausend zusätzliche Ziele |
| page-desk.ts | Derselbe Ausgangsstand. Öffnen ohne Änderung, leere Option, Abbruch, Sprache, Tastatur und schmale Navigation |
| site.ts, tour.ts | Je eine frische Kopie mit Pilot und Menüs. Zwei Sitzungen, Ablauf, Logout, Archiv, Altpfade, Links, Seite mit Kind, Medien, Navigation und Beitrag gemeinsam veröffentlichen |
| editor-flow.ts | Pilot und Beitrag mit Bildvergleich. Gemeinsamer Editor, Verlauf, Sprachwechsel, Vorschau, Aktivierung und Rücksprung |
| publications.ts | Publikationen und Werdegang übernommen. Seiten, Verweise, Alias, eigenes Bild, abgeleitete Vorschau, private Quelle und entzogener Download |
| components.ts, project.ts | Hobbys, Beispielseite und Videoprojekt. Raster, Karussell, Kapitelzeiten, Projektteaser und Renderer |
| globals.ts | Sechs globale Gruppen. Vorlagen, Ausnahmen, Logos, einzelne und gemeinsame Freigaben, HTML, RSS, Sitemap und Rollback |
| imported.ts | Alle Vorlagen übernommen. HTML, API, Sprachfassungen, Überschriften, Modelle und Auffindbarkeit. `TEST_BACK=yes` nur bei dokumentierter Ausgangsgeneration 3 mit Pilot und Menüs |
| roundtrip.ts, conflicts.ts | Auf wegwerfbaren vollständigen Kopien. Tatsächlich speichern und neu lesen, einzelne Titel ändern, Konflikt und geschützte Position prüfen |
| long-pages.ts | Vollständige Kopie. Abrufe und Größe der Daten, Gliederung, Tastatur, Szenenwechsel und Zurück |

Zusätzlich die Website in einer isolierten Arbeitskopie ohne frühere Seiten, Blogdateien, Navigations- und Textquellen bauen. Die historischen Schnittstellen dort mit leerem Inhalt bzw. einer beim Zugriff fehlschlagenden Funktion versehen. `imported.ts` ohne `TEST_BACK` wiederholen. Die technischen Modelldaten bleiben dabei erhalten. Für die Ansichtskontrolle vor und nach der Übernahme identische Anker, Fenstergrößen, Schriftladezustände, Farbschemata und reduzierte Bewegung verwenden.

## Zwei getrennte Rückwege

**Aktivierung** · Unter Freigaben den früheren Stand wählen. Alternativ mit `npm run release -- status` die aktuelle Generation und die frühere Release-ID bestimmen. `npm run release -- rollback $releaseId $generation` aktiviert den gewählten geprüften Stand. Entwürfe bleiben bestehen. Die frühere Auslieferung braucht die zugehörigen Dateien und Lesepfade.

**Installation** · Vor dem Umstieg die Quellstände beider Projekte als überprüfbare Git-Bundles und beide Builds privat sichern. Datenbank über einen konsistenten PostgreSQL-Snapshot mit Rollen, Rechtezuordnung, vollständigem Medienbestand und beiden Konfigurationen sichern. Prüfsummen getrennt verzeichnen. Mit leeren Verzeichnissen und einem neuen Cluster proben. `pg_restore --exit-on-error` in die leere Datenbank mit den zugehörigen Rollen ausführen. Tabellen, Eigentümer, Rechte, System-ID des Ziels, Dateien und Freigabesignaturen verifizieren. Alte Software mit passender Konfiguration starten und Delivery und Website vergleichen.

Vor einem Rückwechsel neuere Arbeit separat sichern und beide HTTP-Dienste anhalten. Die alte Kombination aus Programm, Website-Ausgabe, Konfiguration, Datenbank und Medien starten. 0.6 verwendet `spatial-studio-pages`, Port 5484 und `.local/studio-06`. 0.7 verwendet `spatial-studio-sections`, Port 5485 und `.local/studio-07`. Alte Datenvolumes bestehen lassen. Ein Git-Wechsel allein stellt keine Datenbank wieder her.
