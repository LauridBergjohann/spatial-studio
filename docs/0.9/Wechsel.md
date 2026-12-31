# Sicherer Wechsel von 0.8

## Vorbereiten

Neue lokale Installationen verwenden den Compose-Projektnamen `spatial-studio-scenes`, den Datenbankport 5487 und `.local/studio-09`. Eine unkonfigurierte Installation enthält keine privaten Szenen. Bei einem vorhandenen 0.8-Bestand die frühere Instanz mit Port 5486 und ihrem Dateispeicher erhalten. Eine Änderung der Portnummer allein überträgt keine Daten.

1. Schreibzugriffe koordinieren. Die alten Studio- und Website-Versionen, npm-Lockfiles, zugehörigen Builds, private Konfigurationen, Datenbank mit Rollen, Login und Rechten sowie den vollständigen Dateispeicher außerhalb beider Arbeitsbäume sichern. Die flache Historiengrenze eines Git-Bundles bei Bedarf mitsichern. Die Basis und alle benötigten Vorgänger überprüfen.
2. Mit demselben PostgreSQL-Hauptstand eine separate leere Instanz aus der Sicherung aufbauen. Dump und Medien vom selben Zeitpunkt verwenden. Dateinamen und SHA-256 gegen den Bestand prüfen. Die Rolle für Delivery muss ihre Views lesen können und darf keinen Zugriff auf die Entwurfstabellen haben. Vor der Migration alle Tabellen und Freigabemanifeste vergleichen. Die ältere Anwendung und die Website testweise mit der Wiederherstellung starten.
3. Für Proben getrennte Loopback-Ports, Schlüssel, Medienverzeichnisse und Systemkennung verwenden. Nur Wegwerfkopien als `rehearsal` kennzeichnen. In der neuen Studio-Kopie `npm ci`, `npm run check` und `npm run build` ausführen. `npm run migrate` ausschließlich mit der Zielkonfiguration starten. 013 ergänzt die Bildbeziehungen, 014 den Löschbeleg, 015 die Videoquellen und 016 die Importbelege. Der Versionswechsel erfordert keine erneute Owner-Einrichtung.
4. Eine vorbereitete lokale Website benötigt den bisherigen serverseitigen Delivery-Zugriff und den kompatiblen Adapter. Vorab im Testprojekt `npm run build:preview` ausführen. Die produktive Website bleibt davon getrennt.

## Import in der neuen Kopie

Der Exporter der jeweiligen Website erstellt lokal die [Offline-Quelle](Raumkonzept.md). `$pack` und `$static` sind absolute Pfade zum privaten Datenpaket und dessen statischem Quellordner. `$privat` liegt außerhalb von Git. Die Beispiele benutzen PowerShell 7 und Node 24. Vor jedem Folgeschritt den Rückgabecode und die Ausgabe prüfen.

~~~powershell
$env:STUDIO_PICTURE_RECEIPT = $null
npm run pictures -- plan
~~~

Bei eindeutigen Vorschlägen das Ergebnis nach fachlicher Kontrolle ausdrücklich übernehmen. Bei unklaren Zuordnungen zunächst die angezeigten Verwendungen klären. Der Beleg darf nur neu bestätigte Bildgruppen enthalten. Bei einer reinen Szenenübernahme entfällt dieser Schritt.

~~~powershell
$receipt = Join-Path $privat 'bildgruppen.json'
node --env-file=.env scripts/pictures.ts apply $bildSignatur > $receipt
if ($LASTEXITCODE) { throw 'Bildübernahme prüfen' }
$env:STUDIO_PICTURE_RECEIPT = $receipt
npm run pictures -- plan
npm run scenes -- plan $pack $static
~~~

Der optionale Beleg verbindet die vorbereiteten Medienfassungen mit der Szenenauswahl. Der Server vergleicht Versionsnummern, bisherige Metadaten und den unveränderten Anfang der Variantenliste. Für die neu angehängten Beziehungen müssen die passenden Prüfergebnisse vorliegen. Die Signatur des Szenenplans berücksichtigt diese Auswahl.

~~~powershell
npm run scenes -- prepare $pack $static $planSignatur
npm run scenes -- preview $kandidat
~~~

Beide Sprachen prüfen. Zu kontrollieren sind Seitenbindung, Schlüssel, Standard- und Hochformatpose, Kamera, Ziele, Rückwege, Umgebung und Dateiauswahl. Adressen, Aliasse, Artikeldaten und eigene Entwürfe mit der Sicherung vergleichen. Für die Abnahme den Kandidaten zuerst auf der Testinstanz aktivieren und den Rückweg prüfen. Auf dem echten Ziel mit neuer, abgeglichener Sicherung neu planen und vorbereiten. Nie die Testdatenbank als Arbeitsstand einsetzen.

~~~powershell
npm run scenes -- activate $kandidat
npm run scenes -- plan $pack $static
$env:STUDIO_PICTURE_RECEIPT = $null
npm run release -- status
~~~

Die Wiederholung derselben Quelle liefert den Importbeleg und null neue Änderungen. Spätere Änderungen an übernommenen Einträgen sind separat erkennbar. Bei einem veralteten Plan helfen ein erneuter Vergleich und eine neue Signatur. Bei abweichenden Quellen nach erfolgter Übernahme zunächst die betroffenen Dokumente prüfen. Die erneute Einspielung überschreibt sie nicht.

## Rückweg

Über den Freigabeverlauf den gewünschten Stand auswählen oder die Release-ID und die **aktuelle** Generation aus der Statusausgabe verwenden.

~~~powershell
npm run release -- status
npm run release -- rollback $releaseId $generation
npm run release -- status
~~~

Der Rücksprung erzeugt eine weitere Aktivierung. Arbeitsstände bleiben erhalten. Die Rückkehr zu einer 0.8-Ausgabe setzt einen kompatiblen Website-Build mit den früheren Ressourcen voraus. Die entkernte Abnahmekopie kann diese Rolle nicht übernehmen. Bei einer Mediensperre zunächst den Grund klären. Eine gesperrte Datei darf auch über den Verlauf nicht wieder ausgeliefert werden.

Für einen vollständigen Rückwechsel den neuen Stand zuerst separat sichern. Beide Anwendungen beenden und die vorherigen Git-Stände mit ihren eigenen Builds, Konfigurationen, Datenbank und Medien gemeinsam starten. Bei Bedarf die Sicherung auf einer leeren Instanz wiederherstellen und die Inventarprüfung wiederholen. Keine alte Datenbank mit dem neuen Speicher kombinieren. Die jüngeren Entwürfe bleiben im neuen Stand und stehen der alten Installation erst nach einem gesonderten Abgleich zur Verfügung.
