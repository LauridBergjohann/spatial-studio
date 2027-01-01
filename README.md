# Spatial Studio 0.9

**Räumliche Inhalte** verbindet Szenen, Objekte und versionierte Dateien mit der bisherigen Redaktion. Eine Platzierung lässt sich unabhängig vom gemeinsam verwendeten Objekt bearbeiten. Seitentext und Links stehen im Lesefluss. Optionen einer Überschrift gehören direkt zum Textfeld. Bei einem Bild wählt der Browser aus den freigegebenen Größen des Motivs.

[Developer, OpenAPI und eigene Sammlungen](docs/0.9/Developer.md) · [Titelmedien, Sammlungstypen und 3D-Vorschau](docs/0.9/Redaktion.md) · [Fließtext und Links](docs/0.9/Text.md) · [Abschnitte](docs/0.9/Sections.md) · [Medien](docs/0.9/Medien.md) · [Szeneneditor](docs/0.9/Szeneneditor.md) · [Modell](docs/0.9/Raumkonzept.md) · [Delivery](docs/0.9/Delivery.md) · [Import und Rückweg](docs/0.9/Wechsel.md) · [Abnahme](docs/0.9/Abnahme.md) · [Review](docs/0.9/Review.md) · [Entwicklungsplan](docs/0.9/Entwicklungsplan.md)

## Lokal starten

Beim Wechsel von einem früheren 0.9-Stand zuerst die [Hinweise zu Migration 017 und 018](docs/0.9/Redaktion.md#lokale-prüfung) beachten. Auf einer bereits aktualisierten Installation im Studio-Ordner ausführen.

~~~powershell
docker compose up -d --wait
npm start
~~~

Im zweiten Terminal in der eigenständigen Website-Testkopie `npm run preview:blog` starten. [Studio öffnen](http://127.0.0.1:5181) und die [Website](http://127.0.0.1:5183/de) parallel aufrufen. Bei einer Inhaltsänderung genügt nach der Freigabe ein Neuladen. Für den Umstieg von 0.8 zuerst [Sicherung und getrennte Übernahme](docs/0.9/Wechsel.md) lesen. Für die bestehende Installation sind weder eine neue Owner-Einrichtung noch ein erneuter Import erforderlich.

## Weitere Bereiche

**Sammlungen** verbindet Modellseiten mit Designern, Serien, Referenzen, Sammlungen und geprüften Bausätzen. Eine Freigabe aktualisiert Karten, Detail, Downloads, Suche, Teilen-Link und Sitemap in beiden Sprachen. Die laufende lokale Testwebsite zeigt den neuen Stand beim nächsten Abruf.

[Sammlungen bearbeiten](docs/0.8/Rundgang.md) · [Datenmodell und Beispiel](docs/0.8/Modell.md) · [Übernahme und Dateiaustausch](docs/0.8/Import.md) · [Delivery](docs/0.8/Delivery.md) · [Abnahme](docs/0.8/Abnahme.md) · [Rückweg](docs/0.8/Rueckweg.md) · [Korrekturen an 0.7](docs/0.8/Review.md) · [Entwicklungsplan](docs/0.8/Entwicklungsplan.md)

Seiten und Beiträge teilen sich einen zweisprachigen Editor für die 16 eingebauten Page Sections. In **Website** lassen sich die globalen Texte und Markenbilder getrennt bearbeiten. Die Vorschau zeigt einen Freigabestand als Ganzes. Beim Aktivieren werden nur ausgewählte Revisionen übernommen.

[Redaktion](docs/0.7/Rundgang.md) · [Editorarchitektur](docs/0.7/Editor.md) · [Bausteine](docs/0.7/Bausteine.md) · [Globale Inhalte](docs/0.7/Website.md) · [Import](docs/0.7/Import.md) · [Abnahme und Rückweg](docs/0.7/Abnahme.md) · [Korrekturen an 0.6](docs/0.7/Review.md)

[Bisherige Seitenübernahme](docs/0.6/Seiten.md) · [Seiten und Navigation](docs/0.6/Redaktion.md) · [Links und Delivery](docs/0.6/Delivery.md) · [Review 0.5](docs/0.6/Review.md)

[Mediathek und Einzelwechsel](docs/0.5/Medien.md) · [Medienprofile und Grenzen](docs/0.5/Profile.md) · [Korrekturen an 0.4b](docs/0.5/Review.md)

[Abnahmetests](docs/0.4/Abnahme.md) · [Datenmodell und API](docs/0.4/Kern-0.4b.md) · [Übernahme und Rückkehr](docs/0.4/Wechsel.md) · [Historischer Plan](docs/0.4/Spatial-Studio-Entwicklungsplan-0.4b.md)

## Neuinstallation

Lokale Redaktion für Deutsch und Englisch mit SvelteKit, Better Auth, Page Sections 0.14 und PostgreSQL 18. Eine Freigabe aktualisiert beide Sprachen und die Medien gemeinsam. Die lokale Website-Kopie zeigt neue Freigaben nach einem normalen Neuladen. Es gibt keine Verbindung zur produktiven Website.

Für einen eigenständigen Test ohne Website oder Originalinhalte erzeugt `npm run import:example` einen synthetischen Entwurf mit zwei Bildern. Die folgenden Einrichtungsschritte gelten für eine neue Installation.

## Einrichten

Node 24, npm und Docker Desktop mit Linux-Containern verwenden. Die Befehle im Studio-Ordner ausführen. Docker Desktop muss laufen.

```powershell
npm ci
npm run setup
docker compose up -d --wait
# Mit Website-Kopie zuerst den Schritt "Katalog" unten ausführen.
npm run migrate
npm run owner
```

`setup` erzeugt einmalig eine private `.env` mit zufälligen, voneinander unabhängigen Schlüsseln. Die Datei zusammen mit den lokalen Daten aufbewahren. `migrate` spielt die nummerierten SQL-Dateien aus `migrations/` in einer Transaktion ein. Der PostgreSQL-Port ist ausschließlich über `127.0.0.1:5487` erreichbar.

Bei `owner` eine lokale E-Mail-Adresse und zweimal ein Passwort mit 12 bis 128 Zeichen eingeben. Die Eingabe des Passworts bleibt unsichtbar. Es wird keine E-Mail verschickt. Es gibt genau ein Konto. Die Einrichtung ist nur im Terminal möglich.

### Inhalte auswählen

#### Katalog

Nur für eine **neue** Installation mit Website-Kopie vor dem ersten `npm run migrate` den Katalog erzeugen und im gleichen Terminal bereitstellen. Bereits migrierte Bestände überspringen diesen Abschnitt.

```powershell
New-Item -ItemType Directory -Force .local
npm run catalog -- ../bergjohann-com-studio-test .local/catalog.json
$env:STUDIO_CATALOG = (Resolve-Path .local/catalog.json).Path
```

Für den vollständigen Blogbestand zuerst die Quelle und den Plan prüfen. `--dry-run` ist schreibfrei. Nur `--apply` übernimmt neue Dokumente und gibt bereits veröffentlichte, zum Stichtag sichtbare Artikel lokal frei.

```powershell
npm run import:blog -- --dry-run ../bergjohann-com-studio-test
npm run import:blog -- --apply ../bergjohann-com-studio-test
```

Der optionale letzte Parameter ist ein ISO-Zeitpunkt mit Zeitzone. Ohne Angabe gilt der Startzeitpunkt. Entwürfe und zukünftige Artikel bleiben privat. Ein späterer Lauf kann unveränderte, inzwischen fällige Importe freigeben. Änderungen in Studio werden erhalten. Ein Konflikt bleibt zur redaktionellen Entscheidung stehen. Fehlerhafte Dokumente werden ausgelassen und führen zu Exitcode 1. Korrigierte Dateien können erneut importiert werden.

Für **nur einen Entwurf** gibt es weiterhin den Einzelimport.

```powershell
npm run import:example -- ../bergjohann-com-studio-test
```

Der Import liest ausschließlich `blog-relaunch.json` und die Dateien `day.webp` und `night.webp`. Alle Verwendungen desselben Bildes teilen sich eine Medien-ID. Das Beitragsdatum bleibt im ursprünglichen Format erhalten. Der einmalige Import erzeugt einen Entwurf. Bei vorhandener ID bleibt der Stand in Studio unverändert. Danach ist das Quellprojekt entbehrlich.

Ohne Nachbarprojekt erzeugt derselbe Befehl ohne Argument einen zweisprachigen Testbeitrag mit zwei lokal generierten Testbildern. Beide Beispiele können nebeneinander liegen.

```powershell
npm run import:example
```

### Starten und ausprobieren

```powershell
npm run build
npm start
```

[Studio öffnen](http://127.0.0.1:5181) und anmelden. Beim nächsten Start reichen `docker compose up -d --wait` und `npm start`. Nach Codeänderungen erneut bauen. Für die Entwicklung funktioniert alternativ `npm run dev` auf demselben Port.

1. Öffne den Beitrag. Beim Pilot ist der Bildvergleich ausgewählt. Unter **Beitragsdaten** stehen Titel, Beschreibung, Slug, Datum, IDs und das Titelbild. Die Datumsangabe erwartet ISO 8601 mit Zeitzone, beispielsweise `2026-11-01T00:00:00+01:00`. Tags und Projekt-IDs mit Komma trennen.
2. Wechsle zwischen DE und EN. Die Reihenfolge und gemeinsame Bildauswahl gelten für beide Sprachen. Die Pfeiltasten-Schaltflächen unten links lassen sich mit Tab und Eingabe bedienen. Auf schmalen Bildschirmen wechselst du zwischen Struktur, Vorschau und Eigenschaften.
3. Klicke eine Section in der Liste oder Vorschau an. Im Modus **Vorschau** lassen sich der Regler und andere Komponenten direkt bedienen. Zum Bearbeiten zurückwechseln. **Speichern** erlaubt Lücken. Ein veralteter Tab kann neuere Änderungen weder speichern noch freigeben.
4. **Speichern** hält den Beitrag privat. Mit `npm run client -- de` den veröffentlichten Stand überprüfen. Im Freigabevergleich nur die gewünschten Fassungen auswählen, beide Sprachen prüfen und aktivieren.
5. Die Abfrage im zweiten Terminal wiederholen und die Website neu laden. Für das Anlegen eines weiteren Modells dem [Rundgang](docs/0.8/Rundgang.md) folgen.

Zum Beenden im Serverterminal Strg+C drücken. `docker compose stop` stoppt die Datenbank. Das Volume bleibt erhalten. Für eine vollständige Sicherung gehören das Datenbank-Volume, `.local/studio-09/` und die private Konfiguration zusammen.

## Content Delivery API v1

Der Client in `scripts/client.ts` verwendet ausschließlich HTTP und liest den Schlüssel aus der lokalen Prozessumgebung. Er setzt `Authorization: Bearer <DELIVERY_KEY>`. Den Schlüssel ausschließlich im Server oder einem lokalen HTTP-Client verwenden. Er gehört weder in eine URL noch in Browsercode, Screenshots oder Logs. Mit `npm run setup -- --rotate` austauschen und den Server danach neu starten.

```powershell
npm run client -- de
npm run client -- de blog/warum-ich-wieder-blogge
npm run client -- en blog/why-im-blogging-again
npm run client -- de blog/lichtwechsel
npm run client -- en blog/changing-light
```

| Anfrage | Inhalt |
| --- | --- |
| `GET /api/v1/posts?locale=de` | `{"posts":[]}` vor der ersten Freigabe. Danach Teaser nach Beitragsdatum absteigend. |
| `GET /api/v1/posts?locale=de&view=search` | Alle Teaser mit lokalisiertem Text `body` aus den freigegebenen Sections |
| `GET /api/v1/posts/blog/warum-ich-wieder-blogge?locale=de` | Deutscher Beitrag mit Sections |
| `GET /api/v1/posts/blog/why-im-blogging-again?locale=en` | Englischer Beitrag mit Sections |
| `GET /api/v1/site?locale=de&view=discovery` | Such- und Sitemap-Daten aus einer Aktivierung |
| `GET /api/v1/site?locale=en&model=<key>` | Modell mit umgebender Seite und Medien gemäß [Vertrag](docs/0.8/Delivery.md) |
| `GET /media/<uuid>` | Freigegebene Dateiversion, ohne Schlüssel abrufbar |

Die API liefert die vollständige Liste pro Sprache ohne Seitennavigation. Bei gleichem Beitragsdatum entscheidet die ID. Seit 0.3 enthält die Freigabe den tatsächlichen Bildtyp `imageMime`, optional die Projekt-ID `teaserFrom` und das redaktionelle Änderungsdatum `updatedAt`. Bei der ersten Freigabe gilt das Datum aus der Quelle, sofern vorhanden. Eine spätere inhaltliche Neufreigabe setzt das Änderungsdatum für beide Sprachfassungen. Der normale Teaser enthält weder Sections noch Suchtext. `npm run migrate` erzeugt den Suchtext für bestehende 0.2-Freigaben aus ihren öffentlichen Daten.

Beispiel einer Detailantwort mit verkürztem Inhalt und illustrativer Bild-ID. Die Liste enthält dieselben Felder ohne `sections`. Tags und Projekte werden als IDs geliefert. `publishedAt` ist das Beitragsdatum. Seit 0.2 enthalten neue Freigaben außerdem beide `slugs` und die Lesezeit `minutes` (aufgerundet bei 200 Wörtern pro Minute, mindestens eine Minute). Der Freigabezeitpunkt bleibt intern. Vorhandene Freigaben aus 0.1 werden nicht automatisch verändert. Soll eine solche Fassung die neue Website speisen, erst die Entwurfsänderungen prüfen und dann erneut freigeben.

```json
{
  "id": "blog-demo",
  "locale": "de",
  "slug": "blog/lichtwechsel",
  "slugs": { "de": "blog/lichtwechsel", "en": "blog/changing-light" },
  "minutes": 1,
  "imageMime": "image/webp",
  "title": "Lichtwechsel",
  "description": "Zwei Farben im Vergleich.",
  "publishedAt": "2026-10-25T10:00:00+01:00",
  "tags": ["design"],
  "projectIds": [],
  "image": {
    "src": "http://127.0.0.1:5181/media/9049c15d-5b88-42b7-8cb6-7003307fd572",
    "srcDark": "http://127.0.0.1:5181/media/32f9243f-af50-4a2d-8821-655c192833df",
    "alt": "Heller Himmel",
    "width": 960,
    "height": 420
  },
  "sections": [
    {
      "id": "intro",
      "type": "richText",
      "title": "Einleitung",
      "blocks": [{"type":"paragraph","variant":"lead","text":"Ziehe den Regler über den Himmel."}]
    }
  ]
}
```

Fehler liefern JSON mit `error`. Fehlende oder falsche Schlüssel ergeben 401, fehlende, doppelte oder ungültige Sprachen 400, unbekannte oder unveröffentlichte Slugs 404 und Schreibmethoden mit gültigem Schlüssel 405. Die Lesefunktion hat eigene PostgreSQL-Zugangsdaten mit SELECT ausschließlich auf zwei Freigabe-Views.

## Grenzen und Speicherung

- Der gemeinsame Editor unterstützt die [16 eingebauten Bausteine](docs/0.7/Bausteine.md). Für den Modellbestand gibt es eigene Formulare. Der lokale Bausatzimport benötigt `pdfinfo` und `pdftoppm` aus Poppler. Er akzeptiert Anleitungen bis 96 MiB in einem geprüften Ordner. Das normale Uploadlimit bleibt bestehen.
- Private Bilder sind über `/private/<uuid>` nur mit Sitzung lesbar. Unterstützt werden einzelne JPEG-, PNG- und WebP-Bilder bis 12 MiB, 32 Megapixel und 8192 Pixel pro Seite. Sharp decodiert und orientiert die Bilder und speichert sie ohne Originalmetadaten neu. Die Bilddateien können sich daher vom Original unterscheiden.
- Jede Ersetzung bekommt eine neue ID. Eine Freigabe prüft die gespeicherten Dateien einschließlich Prüfsumme, legt eine unveränderliche Revision an und schaltet Sprachfassungen sowie Bildversionen in einer Transaktion frei. Bereits freigegebene Datei-URLs bleiben bis zu Sperre oder Fristablauf gültig. Rücknahmen und Rücksprünge erfolgen über den Freigabebefehl.
- Die Anwendung ist ausschließlich für den lokalen Einzelplatzbetrieb vorgesehen. Der Leseschlüssel gewährt keinen Redaktionszugang. Better Auth verwendet serverseitige Sitzungen. Öffentliche Auth-Endpunkte sind nicht eingebunden.

## Prüfen

Die [Abnahme von 0.9](docs/0.9/Abnahme.md) enthält den vollständigen Ablauf mit isolierten Datenbanken, den Website-Proben und den benötigten Ausgangsständen.

Docker starten, `npm run setup` und `docker compose up -d --wait` ausführen. Falls Chromium für Playwright fehlt, einmalig `npx playwright install chromium` ausführen.

```powershell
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
npm run test:media
npm run test:resources
npm run test:upgrade
npm test
npm test -- ../bergjohann-com-studio-test
```

Die letzte Zeile ist optional. Jeder Lauf erstellt eine eigene Datenbank, Leserolle, Medienablage, Zufallszugänge und einen Server an einem eigenen lokalen Port. Die Tests prüfen unter anderem Doppelimport, Zugriffsschutz, Freigabe über Chromium, den externen HTTP-Client, Dateiausfall, konkurrierende Änderungen, Editoren, Fachdaten und einen Serverneustart. Die isolierten Daten werden nach dem Test entfernt. Screenshots bleiben lokal unter `.local/test/`.

## Spätere Optionen

Für Neon die beiden PostgreSQL-Verbindungen in `src/lib/server/db.ts` auf TLS-Verbindungen umstellen und die Migrationen sowie Berechtigungen an die verfügbaren Rollen anpassen. Für Cloudflare R2 die Speicherfunktionen in `media.ts` durch einen privaten Bucket ersetzen und die Prüfung vor dem Bildabruf beibehalten. Für GitHub-Login in Better Auth einen OAuth-Provider ergänzen, das bestehende Konto kontrolliert verknüpfen und den Zugang an die feste GitHub-Konto-ID binden. Keine dieser Optionen ist eingerichtet.
