# Medienprofile und technische Grenzen

Unter **Medien** zuerst die Dateien hochladen. Für weitere Fassungen **Versionen → Neue Dateiversion** verwenden. **Freigaben** öffnet die eigenständigen Beispiele. Links eine vorhandene Zusammenstellung für eine neue Fassung wählen oder mit **Neu** beginnen. Zu jeder Rolle das Medium und seine konkrete Datei wählen. **Zur Freigabe prüfen** speichert einen Entwurf und erzeugt eine zeitlich begrenzte Vorschau. Die Aktivierung ist ein eigener Schritt. Im Blog erscheinen weiterhin ausschließlich passende Bilddateien.

Die Beispiele sind versionierte `resource`-Inhalte ohne öffentliche Seitenroute. Die redaktionellen Dateien stehen unter `/private/<Datei-UUID>`, ausgelieferte Dateien unter `/media/<Datei-UUID>`. Bei Medienwechseln kann dieselbe Medien-UUID gleichzeitig in mehreren Dateifassungen vorkommen. Eine Freigabe fixiert die Auswahl je Rolle, Revision und Ausgabe. Bereits gelieferte Dateien bleiben unter ihrer bisherigen URL bis zum Widerruf erreichbar. Beim Prüfen und Aktivieren sowie vor einem Rücksprung werden das Profil, seine Bindungen, Rechte und Dateiprüfsummen kontrolliert.

## PDF und Dokumentseiten

- Lokale Voraussetzung sind `pdfinfo` und `pdftoppm` aus Poppler im Suchpfad des Studio-Prozesses. Getestet mit 26.11.0. Es gibt keinen externen Verarbeitungsdienst. Für die lokale Installation nur vertrauenswürdige eigene Dokumente verwenden.
- Unverschlüsselte PDFs mit bis zu 5.000 Seiten. Für die Freigabe 1 bis 24 einzelne Seiten in redaktioneller Reihenfolge eingeben, etwa `3, 1`. **Seitenvorschau erzeugen** prüft die Seitenzahl und erzeugt private PNG-Dateien mit maximal 1.400 Pixeln an der langen Kante.
- Die Ableitung verweist auf die konkrete Quelle. Parameter, Werkzeugversionen und Prüfsumme sind gespeichert. Eine Wiederholung prüft bestehende Ableitungen gegen das neu erzeugte Ergebnis. Die Beispiel-Timeline übernimmt die Publikation als Verweis. Nur ein angehaktes Downloadfeld gibt das PDF selbst als `application/pdf` frei. Der Widerruf der Quelle betrifft auch die abgeleiteten Dateien.

## Lokales und externes Video

- MP4 mit Videospur und WebM mit Videoblöcken werden strukturell auf Container und verfügbare Metadaten geprüft. Die Datei wird ohne Transcodierung gespeichert. Welche Codecs sich wiedergeben lassen, hängt vom Player ab. Ein eigenes Poster ist zwingend.
- Für `video/mp4` und `video/webm` unterstützt die Auslieferung einen Bytebereich einschließlich Suffix, 206 und 416. Zur Integritätsprüfung liest der Ursprung auch bei Teilabrufen die lokale Datei vollständig. Das eignet sich für die lokale Abnahme kleiner Dateien.
- Externe Quellen verwenden eine HTTPS-Adresse und ein lokales Poster. Studio lädt die externe Quelle nicht herunter. Der Rücksprung stellt den gespeicherten Link wieder her. Verfügbarkeit und Bytes am fremden Ursprung bleiben veränderlich. Die vorhandene Projektvideo-Integration über den Katalog bleibt erhalten.

## Modellpaket und Umgebung

Ein Modellpaket besteht aus fünf Pflichtrollen. Die Gruppenkennung bezeichnet eine Fassung, zum Beispiel `atlas-1`. Zwei eigenständige GLB-Dateien enthalten eingebettete Dreiecksgeometrie mit Float-Positionen. Im glTF-Kopf steht zum Beispiel `"asset":{"version":"2.0","extras":{"group":"atlas-1","role":"low"}}`. In der zweiten Datei steht `high` und ihre Dreieckszahl muss größer sein. Das Profil prüft Header, Puffergrenzen und die Zuordnung der Rollen. Ein separates, bewusst gewähltes Bild dient als Poster. Die Vorschau zeigt dieses Motiv und die technischen Kenndaten der beiden GLBs. Die Darstellung einer interaktiven Szene bleibt der späteren Szenenbearbeitung vorbehalten.

Die beiden weiteren Dateien sind UTF-8-JSON. Die Baufolge nummeriert die Teile ab 1. Jeder Inspektionspunkt muss sich auf ein Teil der Baufolge beziehen.

```json
{"group":"atlas-1","role":"assembly","steps":[{"order":1,"part":"base"}]}
```

```json
{"group":"atlas-1","role":"inspection","points":[{"part":"base","label":"Grundplatte"}]}
```

Als eigenständige Umgebung ist Radiance HDR mit RGBE, Ausrichtung `-Y +X` und flachen oder pro Scanline komprimierten Daten vorgesehen. Die Modell-, JSON- und HDR-Dateien werden mit `model/gltf-binary`, `application/json` und `image/vnd.radiance` als Download geliefert. Keine Paketbestandteile werden beim Öffnen der Mediathek als Original geladen.

## Betrieb und Tests

Die Standardkonfiguration begrenzt den gesamten Request auf 13 MiB. Für größere lokale Dokumente, Videos und Modelle kann `BODY_SIZE_LIMIT=65M` in der privaten Konfiguration gesetzt werden. Danach Studio neu starten. Die Obergrenze für diese Dateien beträgt 64 MiB pro Datei. Für redaktionelle Einzelbilder bleiben es 12 MiB.

`npm run test:resources` verwendet denselben isolierten Teststarter wie `npm run test:media`. Der Test erzeugt alle Medien lokal, einschließlich mehrseitigem PDF, kurzem WebM ohne Ton, Geometrie, Baufolge, Inspektion und HDR. Die Prüfungen verwenden PostgreSQL, echte Dateien, HTTP und Chromium. Die Beispieldaten gelangen nicht in eine vorhandene Arbeitsdatenbank.
