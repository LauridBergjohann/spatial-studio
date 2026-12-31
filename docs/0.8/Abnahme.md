# Lokale Abnahme 0.8

## Öffentliche Tests

Node 24, npm, Playwright Chromium, ein lokaler Docker-Kontext mit Linux-Containern, PostgreSQL 18 Alpine und für den Dateiimport Poppler mit `pdfinfo` und `pdftoppm` im Suchpfad. Die Tests starten für schreibende Proben eigene Instanzen. Keine Arbeitskonfiguration ins Testterminal importieren.

```powershell
npm ci
npm run setup
npm run check
npm run build
npm run test:catalogue
npm run test:review-04b
npm run test:review-05
npm run test:review-06
npm run test:review-07
npm run test:review-save
npm run test:domains
npm run test:core
npm run test:upgrade
npm run test:media
npm run test:resources
npm test
```

## Mit Website-Testkopie

Die unabhängige Kopie muss für die Migrationstests direkt neben Studio als `bergjohann-com-studio-test` liegen. In der getrennten Website-Kopie mit den installierten Paketen einmal `npm run build:preview` ausführen. `TEST_SITE_BUILD` auf das absolute Stammverzeichnis dieser Kopie mit dem fertigen Build setzen. `npm run test:migration` und `npm run test:integration` verwenden den früheren Blogvertrag. Im Studio neben der Website `npm run test:sources` ausführen. Die bisherigen Szenarien und Ausgangsgenerationen stehen in der [Abnahme von 0.7](../0.7/Abnahme.md). Insbesondere braucht `rehearsal.ts` die erste Aktivierung und `pilot.ts` die erste Seitenübernahme. Ein fertiger Modellbestand hat einen späteren Stand.

Je schreibendem Test eine wiederherstellbare Instanz mit eigener Datenbank, System-ID, Dateikopie, privaten Schlüsseln und freien Loopback-Ports verwenden. `STUDIO_INSTANCE=rehearsal` setzen. Die dreistufige [Übernahme](Import.md) auf einer Wiederherstellung ausführen. Die Testdateien laden die expliziten Variablen direkt über Node. Bei `npm run` die Variablen zuvor im Testprozess bereitstellen. Optional `TEST_SHOTS` als absoluten privaten Pfad angeben.

```powershell
# Server 1 im Studio
node --env-file=$config scripts/serve.ts
# Server 2 im Website-Projekt, mit separater Lesekonfiguration
node --env-file=$siteConfig node_modules/vite/bin/vite.js preview --mode preview --host 127.0.0.1 --port $sitePort --strictPort
# Drittes Terminal im Studio
node --env-file=$config tests/model-delivery.ts
```

| Datei in `tests/` | Erwartung |
| --- | --- |
| `guide-previews.ts` | Gewählte PDF-Seiten rendern und den gelieferten Bildern über die kleinste mittlere Grauwertabweichung zuordnen |
| `model-sources.ts` | Nur lesend, direkt nach dem Import. Sprachfassungen, Zuordnung und Reihenfolge, Dateien gegen die benachbarte Website-Kopie |
| `collections-race.ts` | Einzig vor dem Import auf einem migrierten 0.7-Bestand ausführen. Paralleler Schreibvorgang und veralteter Plan, eigener Entwurf bleibt bestehen |
| `import-collections.ts` | Ungültige Fassung, nicht vorhandene Datei, Entwurfskonflikt, Quellenschutz, gesperrter Rücksprung. Transaktionen werden verworfen |
| `model-lists.ts` | Zweites Raster mit Filter, Eintritt und Austritt, Verdrängung, leeres Ergebnis, Rücksprung |
| `domain-desk.ts` | Zwei Sitzungen, blockierte Eingaben während des Speicherns, Sprachwechsel, Tastatur, Mobilansicht, Inventar |
| `model-delivery.ts` | Sechs Modelle, beide Sprachen, SSR, Suche, Sitemap, Rollen, reale Dateien und HTTP-Messungen |
| `seventh.ts` | Nur über die Oberfläche anlegen und aktivieren, privater Rahmen, Downloads, Umbenennen, Verschieben, alte Links, Archiv und Rücksprung. Nur auf der Wegwerfkopie verbleiben sieben Modelle |
| `model-journey.ts` | Anschließend die siebte Karte mit der Tastatur öffnen, Zurück, Sprachwechsel mit Parametern und Anker, schmaler Bildschirm ohne WebGPU |
| `reuse.ts` | Gemeinsame Angaben, lokale Ausnahme, zurückgehaltener Entwurf, Versionswechsel unter Lesezugriffen und Aktivierung des direkten Vorgängers aus 0.7 |
| `exchange.ts` | Ordnervergleich, Fremd-PDF und geänderte Auswahl zurückweisen. Vorschaubilder erzeugen. PDF zurückhalten und später freigeben |
| `catalogue-load.ts` | 1.000 zusätzliche synthetische Entwürfe. Abrufzahl, Größe, Zeit und Suche |
| `model-stage.ts` | Chromium mit Software-WebGPU, kleine und große Baufolge und Teileauswahl |

Für einen unabhängigen Lauf aus einer weiteren Website-Kopie die bisherigen Modelle, Sammlungen, Referenzen, Vorschaudaten, Dokumenttabellen und Autorenlisten entfernen. Auch alte Anleitungen und Modellassets aus dem statischen Verzeichnis herausnehmen. Die technischen Raum- und Thumbnail-Ressourcen erhalten. `node node_modules/vite/bin/vite.js build --mode preview` ausführen. Dieser separate Lauf prüft den eigentlichen Build ohne die alten Quellen. Die zusätzlichen historischen Prüfscripte von `build:preview` benötigen absichtlich die alten Quelldateien. `model-delivery.ts` gegen den isolierten Build laufen lassen. Nur den zugehörigen Prüfserver von Studio beenden. API, Detail, Suche und Sitemap müssen einen vorübergehenden Ausfall melden.
