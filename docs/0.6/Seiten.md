# Seiten unter vorhandenen Identitäten

## Entscheidung

Eine übernommene Seite bleibt `catalog`. Der erste Import ergänzt unter ihrer UUID eine neue Version mit `pageSpec: 1`. Die vollständige alte Katalogquelle liegt unter `basis` und ist per Trigger geschützt. `original` liest denselben Katalog vor und nach der Übernahme. Der Katalog-Hash einer neuen Ausgabe bezieht sich auf den vollständigen geprüften Quellenbestand, auch bei zurückgezogenen Seiten. Die Prüfung einzelner Mitglieder vergleicht den dazugehörigen Ausschnitt. Historische Veröffentlichungen behalten Resolver, Manifest und Katalog-Hash.

`position` ist bei Seiten mit Seitenbeschreibung die einzige Position. `basis.slugs` dient für die Geschichte. Die Referenzsuche und die Veröffentlichung verwenden denselben Baum. Beispielsweise kann eine vorhandene Katalogseite mit dem technischen Schlüssel `studio` und dem Pfad `atelier` ein neues Kind `werkzeuge` erhalten. Diese neue Seite hat den Typ `page`. Für beide stehen die Hauptposition und ihre Adressen unabhängig vom Menü fest. Eine Verschiebung kann `atelier/werkzeuge` als abweichenden Pfad behalten.

## Übernahme

Vor der Übernahme den Arbeitsbestand in einer leeren getrennten Instanz wiederherstellen, alle Dateien und den Stand der beiden Programme abgleichen. `npm run migrate` auf dieser Kopie ergänzt Schritt 007. Für das private Übergabeverzeichnis mit `node scripts/catalog.ts <Website-Kopie> <Ordner>/catalog.json` den Katalog erzeugen und die beiden bisherigen Antworten von `/api/site?lang=de` und `/api/site?lang=en` unter `site-de.json` und `site-en.json` sichern.

`node --env-file=<Kopie> scripts/pages.ts --plan <Website-Kopie> <Ordner> <Pilot-Schlüssel>` prüft Ausgangsdaten, Ansprüche und Hauptpositionen. Die Vorschau probiert die Freigabe innerhalb einer zurückgerollten Transaktion. `--apply` aktiviert die Übernahme. `page_imports` hält die Eingabeprüfsumme fest, sodass eine Wiederholung keine späteren Änderungen überschreibt. Nur der Pilot übernimmt die Sections. Die anderen Seiten behalten die explizite Darstellung aus der Testwebsite. Im laufenden Betrieb braucht Studio keine Website-Dateien.

## Ausgabe

`studio-blog/4` wählt ausdrücklich den bisherigen Reader. `studio-pages/1` liefert fertige Standardseiten oder technische Schlüssel und Pfade für die bekannten Darstellungen. Ein fehlender Eintrag dieses Stands liefert 404. Der Reader sieht über `delivery_pages` nur aktive Projektionen. Für Versionswechsel und Rücksprung bleiben alle bisherigen Mitglieder und Freigabeprüfungen maßgeblich. `tests/pilot.ts` ist nur auf einer eigenen Wiederherstellung mit integriertem Piloten ausführbar.
