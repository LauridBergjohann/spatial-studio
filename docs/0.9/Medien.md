# Medien in 0.9

## Bild auswählen

Unter Medien das Motiv öffnen und „Versionen“ wählen. Jede Fassung ist ein eigener, unveränderlicher Dateistand. Darunter stehen die Ableitungen mit Abmessungen, Bytes und Rolle. Verwendungen nach Dateistand prüfen. Ein zusätzlicher Ausschnitt, Hochformat, ein Theme oder ein anderes Format braucht eine ausdrückliche Zuordnung in der Verwendung. Die Galerie verwendet ihr eigenes Vorschaubild. Nur geprüfte Breiten derselben Komposition sind Größenkandidaten.

`npm run pictures -- plan` prüft die expliziten Referenzen der Modellgalerien, das Dateiprofil, die Proportionen und den herunterskalierten Bildinhalt auf heller und dunkler Fläche. Bei transparenten Vorschaubildern kann die Komposition nur auf einem Hintergrund passen. Solche Vorschauen sind nie Breitenkandidaten. Den Vorschlag privat prüfen. `npm run pictures -- apply HASH` mit der aktuellen Signatur wiederholt die Prüfung und ergänzt die Zuordnung als neue Medienrevision. Ein unveränderter zweiter Aufruf von plan meldet null Änderungen. Die Buttons bei der Dateifassung ermöglichen die manuelle Zuordnung und Trennung. Alle Dateikennungen und bisherigen Verwendungen bleiben erhalten.

Beim Upload geeigneter Fotos entstehen lokale WebP-Breiten bis 1280 Pixel. Technische Dateien und Dokumentseiten brauchen ihre jeweiligen Importwege. Ein Austausch erfordert die Kontrolle der konkreten Verwendungen, beispielsweise eines separat benutzten Posters. Bei einer Freigabe enthält die Auswahl auch die freigegebenen Breiten. In einer Karte gilt eine kleinere Zielbreite als im Hero. Für nicht verfügbare Breiten bleibt das Original in src. Ein früherer Stand behält sein bisheriges Markup. Die geschützte HTML-Vorschau ersetzt auch Medien-URLs innerhalb von srcset.

## Löschen

„Löschen“ in den Details öffnet eine lesende Prüfung. Die Anzeige in der Trefferliste beschreibt nur die derzeit sichtbaren Verwendungen. Auch Entwurfsreserven, Archiv, eigene und ältere Revisionen anderer Dokumente, Importbelege, Kandidaten und frühere Freigaben können die Aktion sperren. Archivieren entfernt ein Motiv aus der normalen Auswahl. Sperren betrifft die Auslieferung.

Nur freie Foto-Uploads einschließlich ihrer exklusiven Größen können nach Bestätigung endgültig entfallen. Unmittelbar vor der Ausführung prüft der Server erneut Signatur, Versionen, physische Dateien und Referenzen unter Schreibsperren. In einer Transaktion werden die Kennungen und Speicherplätze reserviert und die unbenutzten technischen Medienrevisionen entfernt. Der zweite Schritt prüft Schlüssel, Linkzahl und Prüfsumme, löscht die Bytes und quittiert den Vorgang. Eine bereits fehlende Datei wird beim Wiederanlauf akzeptiert. Bei Abbruch „Bereinigung fortsetzen“ in Medien verwenden. Das betrifft ausschließlich bestätigte Aufträge. Bei einer Prüfsummenabweichung den Speicher mit der privaten Sicherung vergleichen. Niemals Schlüssel neu belegen. Die minimalen Sperrvermerke bleiben erhalten.

## Video

Medien → Medientyp → Video. Das Verzeichnis führt HTTPS-Adressen getrennt von lokalen Dateien. Anbieter und exakte Adresse sind der unveränderliche Versionsschlüssel in bestehenden Dokumenten. Eine neue Adresse als neue Version anlegen und an den gewünschten Stellen auswählen. Die Auswahl im Baustein passt zum eingestellten Anbieter. Beschriftung, Poster, Kapitel und Sprachspuren gehören zur Verwendung. Projekt-Hero und daraus abgeleiteten Blogteaser gemeinsam im Freigabevergleich prüfen.

MP4, WebM und WebVTT werden auch beim Seitenimport über die jeweiligen Dateiprüfungen geleitet. Der Server ruft fremde Videos nie ab. Die Testwebsite kapselt die Einbettung des installierten Video-Bausteins. Dessen iframe mit lazy loading kann bereits beim Scrollen eine Verbindung herstellen. Der lokale Adapter erzeugt den Baustein bei YouTube erst nach einem Klick oder Enter. Ein direkter HTML-Videoplayer bleibt ein Dateiaufruf. Für Sprachspuren von der separaten Studio-Origin ergänzt die Testkopie den CORS-Modus am Videoplayer. Beim Paketwechsel die drei Stellen für Video, Schleife und Kapitel erneut prüfen.

## Proben

Nur in einer isolierten Wiederherstellung mit eigener Medienkopie, lokalem Website-Build und den Testvariablen aus 0.8 ausführen. `node tests/pictures.ts`, `node tests/removal.ts` und `node tests/videos.ts` starten jeweils mit einer frischen Kopie. Sie ändern Inhalte, Freigaben und Dateien. Browseraufnahmen ausschließlich außerhalb des Repositorys speichern.
