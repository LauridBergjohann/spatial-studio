# Fachobjekte und Modellseiten

## Entscheidung

Ein Modell mit bestehender Route erweitert sein eigenes Katalogdokument. Die Daten in `basis` bleiben durch den bisherigen Trigger geschützt. `original()` liest sie für `catalogHash()`. Der Abgleich beim Aktivieren bleibt unverändert. Neue Modelle verwenden ausschließlich `page` mit der Vorlage `model`, einen neuen technischen Schlüssel und eine eigene UUIDv7. Damit bleibt der Umfang des Importkatalogs fest. Für beide Varianten gelten dieselben Routen, Revisionen, aktiven Mitglieder, Permalinks und historischen Ansprüche.

`domain_entries` ergänzt die Typen um eine relationale Kennung und einen je Familie eindeutigen Fachschlüssel. Ein verzögerter Trigger prüft die Bindung in der Schreibtransaktion. Eigenständige Einträge ohne Adresse verwenden die vorhandene Identität `object` mit einem eigenen diskriminierten Datenvertrag `domainSpec: 1`. Die alte Form mit `resourceId` bleibt eigenständig. Die Navigation und die Website-Gruppen behalten ihren Vertrag. Alte Revisionen ohne Diskriminator verwenden weiterhin ihren ursprünglichen Adapter.

| Eigentümer | Stand und Verwendung |
| --- | --- |
| Modell | Position und Titel, SEO, Altersangabe, Bildauswahl, Geschichte, enthaltene Teile, optionale Beschriftungen, geordnete Empfehlungen und Sammlungsverwendungen, Downloadentscheidungen |
| Designer und Serie | Eigenständige Namen, unabhängig von Website-Autor und Herkunft der Bauteile |
| Externe Referenz | Stringkennung, zweisprachiger Titel und Bildtext, Bild, Webadresse |
| Sammlung | Gemeinsame Überschrift, Einleitung, Kartengröße und Vorgabe. Eine Verwendung kann die konkrete Liste, den Titel oder die Einleitung ersetzen |
| Bausatz | Technischer Stand, Kamerawerte, Baufolge, Quelldateien, Prüfwerte, Dokument und ausgewählte Seiten. Gleiche Ressourcen können an weiteren Modellen verwendet werden |
| Quellen | Geordnete Namensliste für den Lizenznachweis. Keine Personenverknüpfung allein aufgrund übereinstimmender Namen |

`_key` identifiziert eine Zeile über Verschiebungen hinweg. Kleinteile und Baufolgen besitzen bereits ihre eigenen technischen Kennungen. Reihenfolge und Abweichungen sind Teil der übergeordneten Revision. Fremdschlüssel auf `content_refs` und `release_files` sichern typisierte Ziele und konkrete Dateiversionen. Die öffentliche Auswahl und die gespeicherten Listen werden aus dem gewählten Release berechnet. Das Studio hat weiterhin genau eine aktive Generation.

```mermaid
erDiagram
  CONTENT_ITEMS ||--o| DOMAIN_ENTRIES : typ
  CONTENT_ITEMS ||--o{ CORE_REVISIONS : version
  CORE_REVISIONS ||--o{ CONTENT_REFS : verweist
  CONTENT_REFS }o--o| CONTENT_ITEMS : ziel
  CORE_REVISIONS ||--o{ RELEASE_MEMBERS : auswahl
  RELEASE_MEMBERS ||--|{ RELEASE_OUTPUTS : sprachen
  RELEASE_MEMBERS ||--o{ RELEASE_FILES : rolle
  ASSETS ||--o{ RELEASE_FILES : dateifassung
  ASSETS ||--o| DOMAIN_FILES : pruefsumme
  RELEASES ||--o{ RELEASE_MEMBERS : umfang
  RELEASES ||--o| DOMAIN_IMPORTS : beleg
  RELEASES ||--o{ ACTIVATIONS : stand
```

## Beispiel für eine weitere Abfrage

Ein Raster für zwei Modelle ab zwölf Jahren braucht keine neuen Seiten und keine neue Tabelle. Für eine spätere Erweiterung den Namen `ageTwelve` in `querySchema` und in der Auswahl von `ModelList.svelte` zulassen. In `selectModels` nach den allgemeinen Ausschlüssen zusätzlich auf `q.name !== 'ageTwelve' || x.age >= 12` filtern. Die vorhandene Sortierung, die UUID bei Gleichstand und die Begrenzung bleiben bestehen.

Ein synthetischer Test wählt `{ name: 'ageTwelve', order: 'age', limit: 2 }` für die Alter 10, 12 und 14. Erwartet werden 12 und 14. Ein weiterer Treffer mit 12 verdrängt 14. Der Freigabevergleich muss Eintritt, Reihenfolge und Wegfall melden, auch wenn am Raster nichts bearbeitet wurde. Außerdem beide Sprachen, keine Treffer und den Rücksprung prüfen. Die Website empfängt das vorhandene Kartenformat. Das Beispiel beschreibt eine mögliche Erweiterung. Die drei eingebauten Abfragen sind `overview`, `series` und `similar`.
