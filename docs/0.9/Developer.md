# Content Delivery API für Seiten und Sammlungen

## Veröffentlichen

1. **Sammlungen → Felder & Sammlungstypen** öffnen und einen eigenen Typ wählen oder anlegen.
2. Unter **Einträge** beide Titel und die gewünschten Werte erfassen. **Entwurf speichern** hält die Änderungen in der Redaktion.
3. **Veröffentlichen** wählen und die Freigabe für beide Sprachen bestätigen. Über **In der API öffnen** gelangst du direkt zum freigegebenen Eintrag.
4. Über **Veröffentlichung zurücknehmen** verschwindet der Eintrag aus der API. Der Entwurf bleibt editierbar. Sobald kein Eintrag eines Typs aktiv ist, verschwindet auch der Typ aus der Übersicht.

Jeder Eintrag verwendet die Felddefinitionen seiner eigenen letzten Freigabe. Umbenennen, Umsortieren, Hinzufügen und Ausblenden werden erst mit der nächsten Freigabe des jeweiligen Eintrags wirksam. Eine neue Bezeichnung für einen Typ erscheint in der Übersicht, sobald eine Fassung mit dieser Typversion aktiv ist. Felder deshalb über ihre ID zuordnen. Eine alte Freigabe kann noch ein Feld enthalten, das inzwischen im Editor ausgeblendet ist. Zum Entfernen aus der API die betroffenen Einträge erneut freigeben oder zurücknehmen.

Gespeicherte private Einträge aus früheren Installationen werden erst bei einer bewussten Veröffentlichung übernommen. Erforderlich sind die Titel DE und EN. Ein fehlender Feldwert erscheint als `null`. Zweisprachige Felder liefern den Wert der angefragten Sprache ohne automatischen Ersatz. Text, Zahl, Auswahl und Ja/Nein verwenden gemeinsame Werte.

Optionale Basisangaben erscheinen unter `eyebrow`, `subtitle` und `description`. Detail-Sections stehen unter `entry.sections` in redaktioneller Reihenfolge. Wie bei Seiten werden Texte lokalisiert und Links und Dateien beim Freigeben aufgelöst. Die entsprechenden Schlüssel fehlen in früheren Fassungen ohne diese Inhalte.

Die eigenen Typen erzeugen keine Seiten, Suchtreffer oder Feed-Einträge auf einer konsumierenden Website. Die Anwendung entscheidet, wie sie den Inhalt darstellt. Die integrierte Sammlung **Modelle** hat weiterhin ihren eigenen Vertrag. Deren redaktionelle Zusatzfelder bleiben privat.

## Developer

**Developer** bietet Leseabfragen über dieselben GET-Routen wie die Website. Wähle eine Operation und die Parameter. Die Ansicht zeigt Adresse, Status, Dauer und JSON. **cURL für den Server** erzeugt ein Beispiel mit einer Umgebungsvariable. Die Anzeige lässt sich auch als Link mit den gewählten Parametern teilen. Der Empfänger benötigt eine eigene Sitzung.

**Raw JSON** und **JSON-Baum** zeigen dieselbe Antwort. Im Baum öffnest du Objekte und Listen mit einem Klick oder über die Tastatur. **JSON kopieren** übernimmt immer die vollständige Antwort. Der Link merkt sich auch die gewählte Ansicht.

Für eine Seitenabfrage unter `/site` im Baum **content** und darunter **sections** öffnen. Das Einklappen verändert die übertragene Datenmenge nicht.

Die Spezifikation steht nach der Anmeldung unter [OpenAPI 3.1](http://127.0.0.1:5181/developer/openapi.json) zum Lesen und Herunterladen bereit. Für API-Clients gibt es dieselbe Beschreibung mit Bearer-Authentifizierung unter `/api/v1/openapi.json`. Der Serverpfad in der Spezifikation ist relativ zum Studio-Host.

| GET unter `/api/v1` | Parameter und Ergebnis |
| --- | --- |
| `/collections` | `locale` liefert Typ-ID, Namen und Anzahl veröffentlichter Einträge |
| `/collections/{typeId}` | `locale` liefert die lokalisierten Einträge, sortiert nach Titel und ID |
| `/collections/{typeId}/{entryId}` | `locale` liefert genau den Eintrag dieses Typs |
| `/posts` | `locale` und optional `view=search` für Suchtexte |
| `/posts/{slug}` | `locale` und der vollständige Pfad inklusive `blog/`, optional `view=page` |
| `/site` | `locale` und optional `path` oder `model`, `include`, `section` und `shellVersion` für gezielte Abrufe, alternativ `view=discovery` für die Übersicht |
| `/resolve` | `locale`, `namespace` und `path` für Seiten oder Kurzlinks |

`locale` ist jeweils `de` oder `en`. Bei `/site` bedeutet ein fehlender Pfad Übersicht, ein leerer Pfad Startseite. In der Oberfläche steht `/` für den leeren Pfad. Die Sammlung liefert zu jedem Feld `id`, `name`, `kind` und `value`. Auswahlfelder enthalten zusätzlich `choices`. Die ID des Eintrags und die ID des Typs sind UUIDv7. Ungültige Parameter ergeben 400, ein ungültiger Schlüssel 401 und fehlende oder zurückgenommene Einträge 404.

### Nur benötigte Seiteninhalte abrufen

Unter **Developer → Seiten und Modelle** den Seitenpfad wählen. **Nur Inhalt** aktiviert `include=content`. Die Kontrollkästchen stellen weitere Teile zusammen. **Abfragen** zeigt auch die unkomprimierte Größe der kompakten JSON-Antwort in UTF-8. Die Baumansicht sortiert die Antwort nicht um. **Vollständig** setzt die Auswahl und die gespeicherte Version zurück.

| Ziel | GET unter `/api/v1/site?locale=de` ergänzen |
| --- | --- |
| Startseite mit Website-Daten | `&path=&include=content,globals,navigation,footer` |
| Nur die Seite | `&path=beispiel&include=content` |
| Nur einen Baustein dieser Seite laden | `&path=beispiel&section=intro` |
| Navigation und Fußzeile | `&include=navigation,footer` |
| Seitenverzeichnis inklusive Suchtexten | `&view=discovery&include=pages` |
| Integrierter Modellkatalog | `&include=models` |
| Einzelnes Modell mit veröffentlichten Details | `&model=beispiel&include=content` |

`beispiel` und `intro` durch einen veröffentlichten Pfad bzw. die ID aus `content.sections` ersetzen. Die Auswahl einer Section liefert `content` mit ID, Sprache, Slug und genau einem Eintrag in `sections`. Die Suche berücksichtigt auch Abschnitte in Grids. Bei Bedarf weitere Teile explizit mit `include=content,...` anfordern. Für die ganze Seite genügt eine Anfrage für alle Sections zusammen.

`include` akzeptiert eine kommaseparierte Auswahl. `content` und die gegebenenfalls vorhandene Begleitseite `companion` gehören zu Einzelabrufen per `path` oder `model`. `pages` und `models` gehören zur Übersicht ohne Pfad und Modell. `globals`, `navigation`, `footer` und Blogvorschauen unter `posts` sind in beiden Fällen verfügbar. `models` enthält die veröffentlichten Seiten mit der Vorlage `model`. Zum einzelnen Modell führt seine `id`. Die integrierten Hilfsdaten wie Bausätze und Quellen sind keine eigenständigen API-Sammlungen. Redaktionelle Felder bleiben privat.

Ohne `include`, `section` und `shellVersion` bleibt die bisherige Antwort erhalten. `version` und `generation` beschreiben den API-Stand und die Freigabe. `modelVersion` begleitet Seiten- und Modellinhalte. Unbekannte oder doppelte Auswahlwerte, falsche Kombinationen und ungültige Versionen ergeben 400, fehlende Seiten, Modelle oder Sections 404. Die Auswahl gilt für veröffentlichte Inhalte. Die Vorschau mit Einmalticket verwendet weiterhin den vollständigen Abruf.

### Website-Daten bei Seitenwechseln wiederverwenden

1. **Mit Website-Daten** wählen und abfragen. Die vollständige Gruppe `globals,navigation,footer` zusammen mit ihrer `shellVersion` pro Studio und Sprache auf dem Server zwischenspeichern.
2. **Mit Version abfragen** simuliert die Folgeanfrage. Den bisherigen Wert als `shellVersion` zusammen mit `include=content` senden. Wenn sich die Gruppe seitdem nicht geändert hat, fehlen ihre drei Felder in der Antwort. Die zu genau dieser Anfrage gehörende gespeicherte Gruppe weiterverwenden.
3. Bei einer Änderung liefert dieselbe Antwort alle drei Felder und die neue Version. Alle zusammen ersetzen. Entwürfe beeinflussen die Version nicht. Auch nach einer Rücknahme prüft der nächste Seitenabruf den tatsächlich aktiven Inhalt. Ist der Speicher leer, wieder bei Schritt 1 beginnen.

Ohne explizites `include` wählt `shellVersion` den Inhalt bzw. das Seitenverzeichnis. Bei gleichem Wert hat die Versionsprüfung Vorrang vor der Anforderung einzelner Website-Daten. `view=discovery` liefert eine verkürzte Textauswahl und lässt sich daher nicht mit der gespeicherten Version kombinieren. Die Vorschau und Suchausgaben verwenden keinen gemeinsamen Zwischenspeicher.

Die Tests `tests/site-selection.ts` und `tests/site-selection-ui.ts` benötigen eine separate Probeninstallation mit Modellkatalog, redaktioneller Startseite und Testwebsite. Sie prüfen auch eine echte Freigabe mit Rücknahme sowie den hellen Editor bei dunkler Systemeinstellung.

### Serverseitiger Abruf

~~~js
const url = new URL('/api/v1/collections', process.env.STUDIO_URL)
url.searchParams.set('locale', 'de')
const response = await fetch(url, {
  headers: { Authorization: 'Bearer ' + process.env.DELIVERY_KEY }
})
if (!response.ok) throw new Error('Studio ' + response.status)
const { generation, collections } = await response.json()
~~~

Nur der eigene Server erhält den Leseschlüssel. Die Studio-Konsole verwendet einen sitzungsgeschützten Aufruf. Sie konstruiert Pfade aus den dokumentierten Operationen und übernimmt weder externe URLs noch freie Header. Sie bietet keinen Schreibzugriff auf die Delivery API.

## Versionierung und Betrieb

Jede Freigabe verwendet die vorhandenen unveränderlichen Revisionen, das versiegelte Release und die aktive Generation. Vorbereiten und Aktivieren erfolgen in einer Transaktion. Typversion, Entwurfsversion und Generation schützen vor veralteten Eingaben. Einzelne Veröffentlichungen aktualisieren keine anderen Einträge. Eine Rücknahme löscht keine Geschichte. Die Lesesicht `delivery_collections` liefert ausschließlich aktive Projektionen. Ein Abruf liest einen zusammenhängenden Stand. Bei mehreren Abfragen lässt sich die Generation vergleichen.

Beim Aktualisieren einer Installation zuerst Datenbank, Medien und lokale Konfiguration sichern. Dann `npm run migrate` einschließlich Migration 018, `npm run check` und `npm run build` ausführen und Studio starten. Die Website benötigt für diese API-Erweiterung keine Änderung.

Auf einer getrennten Probeninstallation prüfen `tests/collection-delivery.ts` und `tests/developer.ts` die Datenbankregeln, den Rücksprung, den Freigabeablauf und die Browserabfragen. `tests/spatial-ui.ts` prüft zusätzlich die statische Umgebung, das Ein- und Ausblenden, die Auswahl und den Szenenwechsel. Die Browserproben benötigen den laufenden Probenserver. Für die Szenenprobe ist auch die separate Website-Testkopie erforderlich.
