# Spatial Studio 0.4b · Inhaltskern und Freigabe

Dieser Stand ersetzt die Identitäts-, Pfad- und Freigabeentscheidungen des [historischen Reviews](README.md). [Auftrag und Abnahmekriterien](CODEX-Spatial-Studio-0.4b.md) · [Entwicklungsplan](Spatial-Studio-Entwicklungsplan-0.4b.md) · [Betriebsanleitung](Wechsel.md) · [Abnahme](Abnahme.md)

## Verantwortlichkeiten

PostgreSQL 18 erzeugt für jede Herkunft und jeden Schlüssel einmalig eine UUIDv7. `identity` kapselt die Vergabe. `source_hash` bezeichnet den Ausgangsstand. Bei der Übernahme in eine weitere Instanz werden nur geprüfte Zuordnungen mit gleichem Hash wiederverwendet. Eine redaktionelle Kopie erhält einen neuen Quellschlüssel. Die UUID codiert weder den Veröffentlichungszeitpunkt noch eine Sortierentscheidung.

Eine Sprache ist Teil einer Ausgabe. Titel und Segment sind redaktionelle Werte derselben Entwurfsversion. Der alte Blog behält zusätzlich `documents`, `document_revisions` und seine Text-ID. Neue Blog-IDs folgen weiterhin `blog-…`. `content_items.origin='post'` und `source_key=documents.id` ordnen sie eindeutig der UUID zu. Dadurch bleiben alte JSON-Prüfungen und Feed-GUIDs gültig. Aktive Sprachzeilen und `released_version` spiegeln das aktivierte Release in derselben Transaktion. Die alten Snapshots bleiben unverändert. Eine private Zuordnungsliste erzeugt `transfer export`.

`migrations` bezeichnet das Schema. `format` bestimmt den Inhaltsadapter, 1 für den bestehenden Blog und 2 für neue Entwurfsstände. Die API hat davon unabhängig die Version v1. Die fachliche Dokumentversion steigt beim Speichern, die Revision friert eine konkrete Version ein. Eine erneute Projektion benötigt keine neue Revision. Alte und neue Revisionsnummern verwenden denselben Sequenzraum. Lücken sind zulässig.

```mermaid
erDiagram
  DOCUMENTS ||--o{ DOCUMENT_REVISIONS : Textschluessel
  DOCUMENTS o|--|| CONTENT_ITEMS : Blogadapter
  CONTENT_ITEMS ||--o{ CORE_REVISIONS : "UUID und Typ"
  CONTENT_ITEMS ||--o{ CONTENT_REFS : Quelle
  CORE_REVISIONS o|--o{ CONTENT_REFS : "Version und Revision"
  CONTENT_ITEMS ||--o{ ASSETS : Medium
  ASSETS o|--o{ CONTENT_REFS : "Medium und Datei"
  CONTENT_ITEMS ||--o{ ROUTE_CLAIMS : dauerhaft
  RELEASES ||--o{ RELEASE_CLAIMS : vorgeschlagen
  RELEASES ||--o{ RELEASE_MEMBERS : Auswahl
  CORE_REVISIONS ||--o{ RELEASE_MEMBERS : "Dokument, Revision, Typ"
  RELEASE_MEMBERS ||--|{ RELEASE_OUTPUTS : "DE und EN"
  RELEASE_OUTPUTS ||--o| RELEASE_ROUTES : Hauptpfad
  RELEASE_OUTPUTS ||--o{ RELEASE_FILES : "Fundstelle und Rolle"
  ASSETS ||--o{ RELEASE_FILES : Dateiversion
  RELEASES ||--o{ ACTIVATIONS : Ereignis
  ACTIVATIONS ||--o| ACTIVE_RELEASE : Generation
  TAKEOVERS o|--o| RELEASES : Startstand
  CONTENT_ITEMS {
    uuid id PK
    text kind
    text origin
    text source_key
    int version
    int format
    jsonb draft
  }
  RELEASES {
    uuid id PK
    bigint base_generation
    jsonb selection
    text resolver
    text catalog_hash
    text digest
    timestamptz sealed_at
  }
  ROUTE_CLAIMS {
    text namespace PK
    text path PK
    uuid document_id FK
  }
```

Die Blogzuordnung oben ist logisch, nur für Beiträge. Die genauen Schlüssel, Trigger und Views stehen in [004](../../migrations/004_core.sql) und [005](../../migrations/005_delivery.sql).

## Projektion und Verwendungen

[records.ts](../../src/lib/server/records.ts) validiert Identitäten und Formate. [projection.ts](../../src/lib/server/projection.ts) liest die ausgewählten Revisionen und den gesamten Adressbestand zusammen. JSON Pointer beziehen sich auf die jeweilige lokalisierte Struktur. Zwei Vorkommen desselben Links bleiben zwei Fundstellen. Der Index lässt sich mit `npm run release -- reindex` rekonstruieren. Störungen im Entwurf erscheinen als `issue`. Die Freigabe ermittelt alle Abhängigkeiten erneut. Verweise bilden beliebige Graphen. Eltern und Einbettungen müssen zyklenfrei sein.

- Ein Medium kann mehrere konkrete Dateien besitzen. Die Zuordnung wird je Sprache, Rolle und konsumierendem Dokument festgehalten. Ein Vergleich mit Hell- und Dunkelbild hat mehrere Einträge. Ein Textlink besitzt keine Bildabhängigkeit. Bei einer Timeline-Aktion gewinnt ein eigenes Bild vor der Vorschau am Anker der Publikation.
- Eine Seite kann eine Szene einbetten. Deren Platzierungen verweisen auf Objekte mit gemeinsamer Ressourcengruppe. Maßstab und Position gehören zur einzelnen Platzierung. Niedrige und hohe Auflösung, Poster, Aufbau und Inspektion müssen als vollständige passende Gruppe vorliegen. Die Tests verwenden synthetische Dateien.
- Der versionierte Übergangskatalog entsteht aus den Seiten, Modellen und `previousSlugs` der unabhängigen Testwebsite. Er erfasst Projektziele, Anker, technische Reservierungen und die tatsächlichen Hero-Video- und Posterquellen samt lokalen Posterprüfsummen. Eine externe Video-URL bleibt eine Quellenangabe. Der bisherige Website-Renderer verwendet weiterhin das Projektvideo. Studio importiert keine Videos und fragt bei einer Freigabe keinen Website-Ordner ab. Ein anderer Katalogstand verlangt eine neue Kompatibilitätsprüfung. Beim späteren Import bleiben Herkunft und UUID der Katalogziele erhalten.

## Adressen und redaktionelles Beispiel

Das Blogfeld enthält nur das Segment, etwa `mein-atelier`. Der Adapter speichert in `slugs.de` kompatibel `blog/mein-atelier`. Bis zur ersten Aktivierung folgt `auto` dem Titel. Eingaben oder der Vorschlagsknopf fixieren genau eine Sprache. Nach der ersten Aktivierung verhindert der dauerhafte Anspruch eine unbeabsichtigte Änderung, auch nach Rücknahme. Prüfung und Freigabe kontrollieren Kollisionen erneut.

Bei Seiten bestimmen Hauptposition und Elternkette die Breadcrumbs. `move` sichert standardmäßig die früheren Pfade als explizite Vorgaben. Bei Neuberechnung enthält die Vorschau alle geänderten Sprachpfade mit eingehenden Fundstellen. Nur die Startseite kann den leeren Pfad erhalten. Menüs erzeugen keine Pfade.

Für einen Verweis die UUID im Zielbeitrag unter **Interne Ziel-ID** kopieren. Im Quellbeitrag eine Rich-Text-Section wählen. In **JSON** den Absatz innerhalb von `blocks` entsprechend ergänzen. Die hier gezeigten Beispielwerte durch die echte UUID und eine vorhandene Section-ID ersetzen.

```json
{
  "type": "paragraph",
  "text": [
    {
      "type": "link",
      "text": "Zur Werkstatt",
      "href": {
        "type": "internal",
        "targetId": "0198a6c2-7b41-70f3-8a12-9c4e6f812b30",
        "query": [["tag", "t3"], ["tag", "werkstatt"]],
        "anchor": "restoration"
      }
    }
  ]
}
```

`href` wird bei jeder Freigabe direkt zum aktuellen lokalen Pfad samt Query und Fragment aufgelöst. Die Reihenfolge mehrfacher Parameter bleibt bestehen. Ältere `pageId/sectionId`-, `target/anchor`- und eindeutige eigene URL-Formen werden beim Speichern adaptiert. Ein lokales Fragment verweist auf das eigene Dokument. Externe HTTP(S)-Links, Telefon und E-Mail bleiben eigenständig. Section-IDs stabil halten. Bei einer erforderlichen Änderung den alten Namen als `"aliases":["alter-name"]` an derselben Section hinterlegen.

## Sichtbarkeit und API

[publication.ts](../../src/lib/server/publication.ts) übernimmt zuerst die aktiven Mitglieder und überschreibt ausschließlich die Auswahl. Eine explizite Rücknahme entfernt ein Mitglied. `prepare` validiert beide Sprachen, berechnet alle Ausgaben, prüft die Dateibytes und versiegelt den gebundenen Stand. Eine Vorschau ist zehn Minuten mit Eigentümersitzung erreichbar. Die Aktivierung prüft Prüfsumme, Resolver, Katalog, Sperren, Entwurfsversionen und gespeicherte Basisgeneration. Sie reserviert Adressen und aktiviert Dateien, Protokoll und Zeiger atomar. Ein Konflikt verlangt erneutes Vorbereiten. Der Rücksprung hat eine eigene Operation mit erwarteter aktueller Generation. Die Generation steigt auch dann, wenn dasselbe Release wiederkehrt.

- `GET /api/v1/posts?locale=de` bleibt die schlanke Liste. `view=search` ergänzt Suchtext. Das Detail `/api/v1/posts/blog/mein-atelier?locale=de` enthält Sections und Bild-MIME. Bei Datumsgleichheit entscheidet die bisherige Text-ID. Die Leserrolle erhält nur Views.
- `GET /api/v1/posts/blog/mein-atelier?locale=de&view=page` liefert Artikel und Teaser für Empfehlungen aus demselben SQL-Statement. `article.sharePath` ist relativ zur öffentlichen Website. Die gebaute Kopie verwendet ihn zum Kopieren. Suchergebnisse, Hauptlinks, Sprache, Sitemap und Feeds behalten die lokalisierten Pfade.
- `GET /api/v1/resolve?locale=de&namespace=go&path=Abc12_deFG` liefert `kind` mit `page` oder `redirect`, `location` und `sharePath`, sonst 404 mit `missing`. Derselbe Vertrag gilt für `neutral`, `de` und `en`. Leseschlüssel nur im Serverprozess halten. GET und HEAD verwenden dieselben Zugriffsregeln.
- `route_claims` enthält alle permanent belegten Adressen. Zehn Base64url-Zeichen aus `randomBytes` sind groß-/kleinschreibungssensitiv. Kollisionen werden vor dem Versiegeln begrenzt neu gezogen. Der Schlüssel gewährt keine Berechtigung. Historische und jüngere Pfade treffen über die UUID direkt die aktive Route. Zurückgezogene Ziele ergeben 404. Neue sprachlose Blogpfade werden nicht automatisch reserviert.
- Die Website liefert für reversible Weiterleitungen 307, `private, no-store` und `Vary: Cookie, Accept-Language`. Explizite Sprache gewinnt vor Sprachcookie und Browserpräferenz. Ohne passende Präferenz gilt Englisch. Eine frühere localStorage-Wahl wird beim ersten HTML-Aufruf in ein Cookie übernommen. Bis dahin kann der Server diese rein lokale Wahl nicht auslesen. Der Browser übernimmt das Fragment. Eine Weiterleitung fügt kein Fragment hinzu.

## Grenze des Stands

Der Blog ist die bedienbare Redaktion. Die anderen Dokumenttypen sind ausführbare Kernfälle mit PostgreSQL-Tests. Die zentrale Mediathek, ein visueller Baum, ein komfortabler Linkdialog und ein Szeneneditor sind nicht Bestandteil dieser Version. Die [Testwebsite](Wechsel.md) hat einen getrennten lokalen Stand. Weder ihre Änderungen noch lokale Sicherungen gehören in dieses Repository.
