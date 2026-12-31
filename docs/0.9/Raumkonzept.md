# Entscheidung 09 · Räumliche Komposition

Status für die lokale Erprobung · 0.9

## Grenze

Ein räumliches Dokument ist ein content_item mit dem zusätzlichen Diskriminator spatial und schema 1. resource beschreibt genau eine unveränderliche Datei mit Rolle, Prüfsumme, Decoderanforderungen und gegebenenfalls Bounds. object bindet die technische Identität, die für Screenreader und Darstellung verwendeten Namen, das Standardziel sowie eine Ressource oder das bereits versionierte Modell. scene bindet über Dokument-UUID und Section-Schlüssel die Kameras, Umgebung und Platzierungen sowie explizite Verbindungen. Material- und HTML-Flächen behalten ihre eigenen Schlüssel. Ein Objekt mit domain aus 0.8 bleibt im bisherigen Vertrag. Die GLB-Vorschau eines Bausatzes hat weiter ihre eigene Dateiversion.

Die Tabellen für Dokumente, Revisionen, Dateien, Verwendungen und Freigaben bleiben führend. Für jede Revision und Sprache werden Kanten zu Seite, Ressource, Modell, Platzierungspartnern und Zielen indiziert. Die Bindung gehört zur Szene. So lässt sich eine Szene ergänzen, ohne einen neueren Seitentext desselben Dokuments veröffentlichen zu müssen. Die aufgelöste Ausgabe gehört zur gewählten Seitenfassung in der gemeinsamen Freigabe. Alte Katalogbasen und versiegelte Ausgaben bleiben erhalten.

## Auflösung

Die Datenbank vergibt UUIDv7 für Dokumente. Platzierungsschlüssel sind dauerhaft innerhalb ihrer Szene eindeutig. Eine Kopie erhält einen neuen Schlüssel. Die technische Objekt-ID verbindet Vorkommen über Szenenwechsel hinweg. Titel, Dateiname, Pfad, Sprache und Listenposition sind keine Identitäten. Bei internen Zielen entscheidet die ausgewählte Dokument-UUID über den kanonischen Pfad. Anker und geordnete Parameter ergänzen den Pfad. Eine fehlende Vorgabe erbt, null unterbindet ein Ziel, ein expliziter Wert ersetzt es.

Eine Objektvorgabe wird zuerst aufgelöst. Die Platzierung überschreibt nur explizite Werte. Darauf folgen Hochformat bzw. kompakte Kamera. Koordinaten und Euler-Winkel bleiben als Zahlen in der Einheit des Renderers erhalten. Sprachabhängige Bezeichnungen sind getrennt von Posen. Für die Modellübersicht werden die wirksamen Posen bei Übernahme festgehalten. Für Zugänge dient der technische Schlüssel zur stabilen Zuordnung. Bausatz, Detailseite und Inspektion bleiben Aufgaben der Modellprojektion.

## Adapter

Ein separater, geprüfter Export in der Testkopie erstellt ein privates Datenpaket. Der Importer liest ausschließlich Daten und geprüfte Dateien unter dem freigegebenen statischen Wurzelverzeichnis. Er importiert keine Module aus der Website. Technik wie Decoderprogramme, Interpolation, Kameraprofile und das Rendern bleiben in den Paketen bzw. in kleinen typisierten Adaptern. Die Daten bestimmen die Bindung und die unterstützten Parameter.

Die serverseitige Projektion löst pro Sprache innerhalb einer Auswahl auf. Die Website erhält nur die für den angeforderten Inhalt benötigten Daten. Eine fehlende Verbindung ermöglicht normale Navigation. Fehlende Pflichtressourcen und ungültige Zuordnungen sperren die Freigabe. Die skriptfreie Vorschau bleibt bestehen. Eine interaktive Ansicht verwendet ausschließlich die authentifizierte Sitzung und private Medien-URLs. Die alte Installation und der frühere Build bleiben als Paar für eine vollständige Rückkehr erhalten.

## Import und Referenztests

Die Offline-Quelle hat die Versionsnummer 1. Sie trägt parallele Szenenlisten de und en, Pfad und SHA-256 je Datei, die gewünschten Szenenpaare, Monitorfenster und optional ein Portal. Der Import prüft den realen Pfad im statischen Verzeichnis, Dateityp, Inhaltshash, Container, externe Abhängigkeiten und deklarierte Decoder. Nur aufgelistete lokale Dateien werden zu Ressourcen. Fehlende Einträge geben keine Dateien zur Löschung frei. Für Log-HDR und Radiance bleibt die Formaterkennung des Loaders über ein Suffix im Query erhalten. Der Dateischlüssel ist unverändert. Das Material der Monitorfläche muss im verwendeten GLB vorkommen.

1. `npm run scenes -- plan PACK STATIC` liest den Arbeitsstand und die geprüfte Quelle. Die Signatur umfasst beide. Der Plan benötigt die lokale Studio-Konfiguration.
2. `npm run scenes -- prepare PACK STATIC HASH` prüft erneut und legt Revisionen, Abhängigkeiten und einen versiegelten Kandidaten an. Vorhandene Übernahmen mit gleicher Quelle liefern ihren Beleg. Nachträgliche lokale Änderungen werden gemeldet. Eine abweichende Quelle wird bei bereits vorhandenen Szenen abgewiesen.
3. `npm run scenes -- preview ID` gibt die aufgelösten Szenen des Kandidaten aus. Ausschließlich privat prüfen. Erst nach fachlicher Kontrolle folgt `npm run scenes -- activate ID`. Danach erneut planen. Die Anzahl Änderungen muss null sein.

Die Referenzproben laufen in einer isolierten Installation mit STUDIO_INSTANCE=rehearsal. Für die erste Strecke nur ein Objekt auf zwei Seiten vorbereiten. `npm run test:spatial` prüft beide Richtungen, eine lokale und eine gemeinsame Änderung, Gerätekamera, öffentliche Dateigrenze und beide Rückwege. Auf einer frischen vollständigen Übernahme prüft `npm run test:spatial-loader` die tatsächlich gebundenen Geometrien mit dem installierten Decoder und zwei Instanzen pro Ressource. `npm run test:spatial-site` benötigt die aktivierte Testkopie. SPATIAL_MATRIX=yes erweitert die Prüfung auf beide Sprachen, Ansichten und Themes. Dieser letzte Test prüft Ersatzdarstellungen und DOM. Er belegt keine gerenderte Kamerafahrt.

Die installierte lokale Integration verwendet Spatial Elements 1.3.0. Der Referenzstand nennt 1.5.0. Das lokale Modell des Editors benötigt keine Paketänderung. Die Hero-Auflösung und die Geometrieverwaltung stammen aus dem installierten Paket. Ein kleiner Adapter übergibt die gewählten Posen und Ziele auch beim Vorladen und bindet die Szenen- oder Rückwegdaten der aktuellen Antwort an die vorhandenen Komponenten.
