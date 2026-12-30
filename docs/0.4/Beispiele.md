# Vier Redaktionsfälle und die Schnittstellen

[Übersicht](README.md) · [Datenmodell](Datenmodell.md) · [Synthetische Eingaben](../../lab/0.4a/examples.ts) · [Regeln](../../lab/0.4a/preview.ts) · [Tests](../../lab/0.4a/model.test.ts)

## Ausführen

Aus dem Studio-Verzeichnis mit Node 24, den installierten gesperrten Projektabhängigkeiten und für den letzten Test einem lokalen Docker mit vorhandenem Image `postgres:18-alpine`. Bei frischem Checkout zunächst `npm ci`. Keine Studio-Konfiguration oder Migration erforderlich.

```powershell
node node_modules/typescript/bin/tsc -p lab/0.4a
node --test lab/0.4a/model.test.ts
node --test lab/0.4a/postgres.test.ts
```

Die ersten sieben Tests laufen im Speicher. Der [achte Test](../../lab/0.4a/postgres.test.ts) erzeugt einen eigenen lokalen PostgreSQL-18-Container mit flüchtigem Speicher, zufälligem Zugang und dynamischem Loopback-Port. Er prüft Datenbank und Benutzer, nutzt zwei Sitzungen und stoppt genau diesen Container. Er lädt kein Image und benötigt keine Projektgeheimnisse. Die Tests verändern keine Anwendungstabellen.

Das Labor benutzt verkürzte IDs, flache Timeline-Ereignisse und nur die fachlich entscheidenden Felder. `rev` bezeichnet eine Entwurfsfassung, `format` den Leser. Die tatsächliche Revision hat zusätzlich ihren eigenen relationalen Schlüssel. Alle folgenden IDs und Nutzdaten sind Beispiele.

## 1 · Nur dieses Titelbild ersetzen

```json
{
  "id": "blog-harbour", "kind": "post", "rev": 1, "format": 2,
  "paths": {"de": "blog/hafen", "en": "blog/harbour"},
  "title": {"de": "blog-harbour", "en": "blog-harbour"},
  "cover": {
    "light": {"media": "day", "file": "day-1"},
    "dark": {"media": "night", "file": "night"},
    "alt": {"de": "Der Hafen", "en": "The harbour"}
  },
  "sections": [{
    "id": "light", "type": "comparison",
    "a": {"media": "day", "file": "day-1"},
    "b": {"media": "night", "file": "night"}
  }]
}
```

Die zweite Seite `landing` nutzt `day-1`. Die Redaktion wählt im Artikel nur für `/cover/light` die neue Fassung `day-2`. Beide gehören zum logischen Medium `day`. Dieselbe Datei unter einer falschen Medien-ID blockiert die Vorbereitung.

| Fundstelle | Erstes Release | Zweites Release |
| --- | --- | --- |
| `blog-harbour/cover/light` | day-1 | **day-2** |
| `blog-harbour/cover/dark` | night | night |
| `blog-harbour/sections/0/a` | day-1 | day-1 |
| `blog-harbour/sections/0/b` | night | night |
| `landing/cover/light` | day-1 | day-1 |

Der Test fragt die aus den Feldern erzeugten Kanten ab, prüft die tatsächliche aufgelöste Bild-URL und vergleicht das frühere Release byteweise als JSON. Die zweite Seite bleibt auf der ersten Revision.

## 2 · Ein Lebenslauf verweist auf eine Publikation

```json
{
  "type": "timeline", "id": "jobs",
  "events": [{"target": "publications", "anchor": "paper"}]
}
```

Die Ziel-Section trägt `id=paper` und zwei Vorschauen. In der Website wird dafür heute ein Abschnitt der Publikationsseite ausgewertet. Das Labor fasst diese Rolle als `publication` zusammen. Ein gewöhnlicher Link von dort zurück zum Lebenslauf bleibt zulässig.

| Sprache | Vorher | Nach Änderung nur der Zielseite | Vorschau |
| --- | --- | --- | --- |
| de | `/de/profil/schriften#paper` | `/de/buch#paper` | `/media/paper-de` |
| en | `/en/profile/papers#paper` | `/en/book#paper` | `/media/paper-en` |

Die Karriere-Revision bleibt unverändert. Entfernen des Ziels scheitert mit `career/sections/0/events/0 -> publications#paper`. Ein leerer englischer Titel, eine nicht mitgewählte Zielseite und zyklische Einbettungen scheitern ebenfalls. Ein eigenes Ereignismedium soll wie in der Website Vorrang vor abgeleiteten Vorschauen haben.

## 3 · Eine Seite zusammen mit der Navigation freigeben

```json
[
  {
    "kind": "page", "id": "dinghy", "parent": "ships", "rev": 1, "format": 2,
    "paths": {"de": "schiffe/jolle", "en": "ships/dinghy"},
    "title": {"de": "dinghy", "en": "dinghy"}, "sections": []
  },
  {
    "kind": "menu", "id": "nav", "rev": 2, "format": 2,
    "items": [{"target": "ships"}, {"target": "dinghy"}]
  }
]
```

`ships` und das alte Menü sind aktiv. Die Menüänderung allein scheitert. Gemeinsam ergeben sich `/de/schiffe/jolle` und `/en/ships/dinghy` samt Menülinks. Ein weiteres Release entfernt nur den neuen Menüeintrag. Beide Routen bleiben erhalten. Die Testfälle decken auch doppelte englische Pfade, technische Pfade, mehrdeutige Schreibweisen, konkurrierende Aliasse, gültige und fehlende Weiterleitungsziele und Schleifen ab.

Die PostgreSQL-Probe liest mit zwei Verbindungen dieselbe Generation. Eine will die Seite samt Menü aktivieren, die andere ein abweichendes Menü. **Genau eine gewinnt.** Die sichtbare Nutzlast stimmt vollständig mit ihrem Vorschauobjekt überein. Ein simulierter Abbruch nach Umschalten des Zeigers und Eintragen von fünf Dateifreigaben, aber vor dem Commit, hinterlässt die vorige Nutzlast und keine der fünf Freigaben. Auch beim konkurrierenden Speichern eines Entwurfs kommt genau eine Änderung durch.

## 4 · Derselbe VW T3 auf zwei Bühnen

```json
[
  {"id":"t3","kind":"object","format":2,"rev":1,"resource":"van-files"},
  {"id":"desk","kind":"scene","format":2,"rev":2,
   "placements":[{"id":"parked","object":"t3","x":9,"scale":1}]},
  {"id":"garage","kind":"scene","format":2,"rev":1,
   "placements":[{"id":"parked","object":"t3","x":3,"scale":1}]}
]
```

`home → desk → t3 → van-files` und `workshop → garage → t3 → van-files` sind getrennte Verwendungspfade. Im ersten Versuch wandert nur die Platzierung auf dem Schreibtisch von 1 auf 9. Die Werkstatt bleibt unverändert. Im Labor verlangt das absichtlich strenge Ressourcenprofil Low, High, Poster, Baufolge und Inspektion. Ein realer VW-T3-Datensatz braucht nur die zu seinem Profil gehörenden Rollen.

**Welche veröffentlichten Seiten nutzen noch Version 1?** `consumers(release, 'van-1-high')` steigt von der Datei über alle einbettenden Verweise auf. Vor dem Ressourcentausch sind es `home` und `workshop`. Nach gemeinsamer Umstellung ist die Liste leer. Im PostgreSQL-Versuch kehren durch Reaktivierung der früheren Ausgabe die ursprüngliche Platzierung, alle fünf Dateizuordnungen und beide Verwendungen zurück. Eine fehlende Rolle, eine nicht verfügbare Datei oder gemischte Paketstände verhindern eine neue Freigabe.

Für die spätere relationale Abfrage genügt bei vollständig materialisierter Dateimenge je Seite folgender Leseweg. Die Abfrage ist ein Entwurf für 0.4b.

```sql
SELECT DISTINCT m.document_id
FROM active_release p
JOIN activations a USING (generation)
JOIN release_files f USING (release_id)
JOIN release_members m USING (release_id, document_id)
JOIN documents d ON d.id = m.document_id
WHERE f.file_id = $1 AND d.kind IN ('page','post')
ORDER BY m.document_id
```

## Formate und ältere Leser

[`read`](../../lab/0.4a/schema.ts) überführt die synthetische Version 1 von `slugs` zu `paths` im Arbeitsspeicher. Dieselbe historische Eingabe bleibt identisch. Revision 8 ergänzt `notice` im bestehenden Array. Der ältere Testclient prüft die bekannte Überschrift zusätzlich mit Page Sections, überspringt nur explizit optionale Neuerungen und verweigert unbekannte Pflichtblöcke. Der Laborleser ist kein Decoder für reale 0.3-Entwürfe. Deren Pilotkonvertierung ist Gegenstand der Migrationsprobe.

## Verträge für die Website

### Heute und während des Übergangs

Serverseitiger Aufruf mit `Authorization: Bearer <Leseschlüssel>`. In Browserdaten kommt dieser Schlüssel nie vor. Die folgenden Beispiele zeigen Ausschnitte. Pflichtfelder und das tatsächliche Format werden unverändert mit den Vergleichsantworten aus 0.3 geprüft.

```http
GET /api/v1/posts?locale=de&view=search HTTP/1.1
```

```json
{"posts":[{"id":"blog-harbour","locale":"de","slug":"blog/hafen","title":"Hafen","body":"Boote und Licht","minutes":1,"imageMime":"image/webp"}]}
```

```http
GET /api/v1/posts/blog/harbour?locale=en HTTP/1.1
```

```json
{
  "id":"blog-harbour","locale":"en","slug":"blog/harbour",
  "slugs":{"de":"blog/hafen","en":"blog/harbour"},
  "title":"Harbour","publishedAt":"2026-01-03T08:00:00Z",
  "image":{"src":"http://127.0.0.1:5181/media/00000000-0000-4000-8000-000000000002","alt":"The harbour","width":1200,"height":800},
  "imageMime":"image/webp","sections":[{"id":"intro","type":"heading","headline":"Harbour"}]
}
```

Ohne `view=search` fehlt `body`. In der Liste fehlen `sections`. Fehlerfälle bleiben 400 für ungültige Sprachwahl, 401 für ungültige Schlüssel, 404 für unbekannte Artikel und 405 für einen authentifizierten Schreibversuch. RSS-GUID `bergjohann.com:en:blog-harbour` bleibt bei Umbenennung stabil. Suche, Feeds und Sitemap behalten die Website-Endpunkte.

### Vorschlag ab Seitenintegration, noch kein Endpunkt

`GET /api/v1/resolve?locale=de&path=schiffe%2Fjolle` liefert ein aufgelöstes Seitenpaket mit passendem Hauptmenü. Die Website benötigt weder einzelne Section-Abfragen noch Zugriff auf Entwürfe. Ein interner Redirect wird als Datenantwort übertragen. Erst die Website setzt den HTTP-Status und den geprüften relativen Zielpfad.

```json
{
  "release":"r12","kind":"page","locale":"de",
  "page":{"id":"dinghy","title":"Jolle","sections":[]},
  "navigation":[{"label":"Schiffe","href":"/de/schiffe"},{"label":"Jolle","href":"/de/schiffe/jolle"}]
}
```

```json
{"release":"r12","kind":"redirect","status":308,"location":"/de/schiffe/jolle"}
```

Ein unbekannter Pfad ergibt 404. Vorschau läuft über einen gesonderten Sitzungskanal. Der öffentliche Leseweg akzeptiert keine frei wählbare Kandidaten-ID.

**Grenze des Nachweises.** Der Testcontainer fasst die Mitglieder und Projektionen als eine JSONB-Nutzlast zusammen. Im Labor repräsentiert ein Dateikatalog Verfügbarkeit und Gruppenzugehörigkeit. Getestet sind die Regeln, ein echter Transaktionskonflikt und die Rücknahme. Das endgültige relationale Schema, eine produktive Paketvalidierung und die 0.4b-Websiteabnahme sind offen.
