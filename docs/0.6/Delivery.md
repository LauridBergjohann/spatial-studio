# Ausgabe, Verweise und Webvorschau

## Lesen

Die bestehenden Endpunkte für Beiträge und Routen bleiben erhalten. `GET /api/v1/site?locale=en&path=guide/colours` liefert mit dem bisherigen Leserzugang die Daten der passenden Sprachfassung. `HEAD` gilt mit denselben Berechtigungen. Der Pfad hat kein führendes Sprachsegment. Ein leerer Pfad adressiert die Startseite. Ein fehlender Pfad liefert die Übersicht ohne Section-Körper. `view=discovery` ergänzt dort die öffentlichen Suchtexte. Jede Antwort wird für eine einzige Aktivierung in einem SQL-Statement gelesen. Keine Anfragen pro Menüpunkt.

Gekürztes synthetisches Beispiel

```json
{
 "version":1,
 "content":{"id":"colours","template":"standard","title":"Colours",
  "slug":"guide/colours","slugs":{"de":"hilfe/farben","en":"guide/colours"},
  "sharePath":"/go/Kr4_bDLs31",
  "breadcrumbs":[{"label":"Guide","href":"/en/guide"},{"label":"Colours"}]},
 "navigation":[{"id":"eca26566-53d2-48dd-a740-374721957fcb","technicalId":"colours","label":"Paint","href":"/en/guide/colours"}],
 "footer":[],
 "posts":[]
}
```

Mit `version: 0` fordert ein historisches Release ausdrücklich den alten Blog-Leseweg und die bisherigen Vorlagen an. Eine fehlende Route im Seitenvertrag liefert 404. Ausfälle sind Fehler. Bei der Auslieferung absoluter lokaler Medienadressen in Bild- und Posterfeldern gilt der Ursprung der laufenden Studio-Instanz. Eine Wiederherstellung auf einem anderen Port liest so die eigenen Dateien. Die UUID und die versiegelten Quelldaten bleiben erhalten. Die Testkopie rendert `standard` aus den gelieferten Abschnitten und `existing` nur bei übereinstimmender technischer ID. Modellseiten benutzen die bereits vorhandenen Modellrouten. Die Testumgebung für die Abnahme von 0.3 bis 0.5 kann ausdrücklich `SPATIAL_STUDIO_CONTRACT=blog-v1` setzen. Im regulären Betrieb bleibt diese Variable ungesetzt.

## Links

Ein internes Ziel speichert eine UUIDv7. Query ist eine geordnete Liste von Paaren. Der Modus für die Beschriftung steht neben dem Link im Textlauf. Fehlt er, bleibt der vorhandene Text erhalten. Beim Auflösen liest Studio Titel und Pfade aus den Mitgliedern des Kandidaten. Ein neuerer Quellentwurf bleibt unberührt. Für öffentliche Verweise wird direkt die kanonische Sprachadresse ausgegeben. Ein Teilen-Link wird aus der dauerhaft belegten Adresse im eigenen Namensraum gebildet.

## Private Vorschau

Die Freigabeauswahl erzeugt unveränderliche Revisionen und einen versiegelten Kandidaten. Eine Sitzung erhält höchstens zehn Minuten Zugriff. Der private Studio-Endpunkt prüft Sitzung, Siegel, Ziel und Generation. Für einen SSR-Aufruf stellt er ein 30 Sekunden gültiges Einmalticket für genau eine Sprachroute aus. Die Testwebsite legt dieses nur serverseitig zusammen mit dem Leserzugang vor. PostgreSQL verbraucht es atomar und prüft die Sitzung erneut. Der Browser erhält gefiltertes SSR-HTML in einem Frame ohne Skriptausführung und ohne öffentlichen Cache. Das Menü lässt sich am Live-Stand interaktiv testen. In der Vorschau stehen Desktop- und Mobilbreite zur Wahl. Nach Logout, Widerruf, Ablauf oder zwischenzeitlicher Aktivierung ist ein erneuter Abruf gesperrt.

`npm run test:links` arbeitet in einer zurückgerollten Transaktion. `npm run test:site` prüft mit laufender Testwebsite und eigenem wiederhergestelltem Studio den HTTP-Vertrag und die Sitzungstrennung. Er legt Testentwürfe an und stellt die vorherige Aktivierung wieder her. Ausschließlich isolierte Daten verwenden.
