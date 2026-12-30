# Website-Vertrag für Sammlungen

Der bisherige HTTP-Vertrag `/api/v1/site?locale=de` bleibt bei `version: 1`. Die zusätzliche Kennung `modelVersion: 1` gilt für den Modellbestand in der jeweiligen Antwort. `generation` identifiziert die Aktivierung als Zeichenkette. Kein Vergleich mit späteren Aufrufen ist zum Aufbau einer Detailseite erforderlich. Die Website hält den Bearer-Schlüssel ausschließlich im Serverprozess.

| Auswahl | Daten |
| --- | --- |
| `&view=discovery` | Öffentlich sichtbare Seiten mit Steuerfeldern, Suchtexten und Karten. Keine Szenen, Inventare oder Detailkörper |
| `&path=<Pfad>` | Aktuelles Dokument, Menüs, globale Angaben und Beitragsvorschauen aus einer PostgreSQL-Anweisung |
| `&model=<technischer-Schlüssel>` | Gleicher Rahmen mit dem passenden Modell unabhängig von der Position im Seitenbaum. Nur ohne `path` |
| Modellübersicht | `content.models` mit sortierten Kurzangaben, Zielen, Postern, Geometriereferenzen und Aufstellung für die Szene |
| Modellseite | `content.model` mit Geschichte, Galerie, Sammlungen, Empfehlungen ohne weitere Rekursion, Bauanleitung und individuell ausgewählten Downloadrollen |
| Übergeordneter Modellbau | `companion` enthält die zur Szene passende Übersicht in derselben Antwort |

Der Szenenadapter verwendet `getSpatialListItems` für die Darstellung. Die Bibliothek setzt als Ziel aus Basis und technischer ID beispielsweise `/beispiele/fahrzeug-1` zusammen. Nach einem Umzug kann die kanonische Adresse `/sammlung/blauer-wagen` sein. Deshalb übernimmt der Adapter nach der Umwandlung das autoritative `href`. Die Platzierung gehört zur Übersicht. Mehrere Nutzungen desselben Bausatzes haben getrennte Objekt- und Platzierungskennungen. Zusätzliche Aufstellungen verwenden eine vorbereitete Ausweichposition. Szenengestaltung bleibt eine eigene Aufgabe.

Die Teileliste ist eine unveränderliche Datei, an deren Version die Zielgeometrie gebunden ist. Das Modell liefert die beiden konkreten URLs `inventory` und `targets`. Die Website setzt letztere auf `definition.geometry.url`, wendet gewählte Beschriftungen an und übergibt die Teileliste an die vorhandenen Komponenten. Die technische Quelldatei bleibt privat. Redaktionelle Änderungen an Freigaben ändern frühere URLs nicht. Gesperrte Medien bleiben auch bei einem Rücksprung gesperrt.

`/api/models?lang=de`, `/api/models/<id>?lang=en` und `?exists` sind die öffentlichen Website-Endpunkte. Ein fehlender Artikel ergibt 404, eine ungültige Sprache 400. Die dynamischen Routen werden nicht im Browser zwischengespeichert. Nur ein expliziter älterer Vertrag verwendet die damaligen lokalen Quelldateien. Eine fehlende oder unvollständige neue Antwort ist ein Fehler. Die private Vorschau löst die ausgewählte Revision über ein kurzlebiges Ticket auf, liefert das Inventar autorisiert mit und bleibt im skriptlosen Rahmen der Studio-Sitzung. Interaktive 3D-Bedienung wird auf der lokalen Website geprüft.
