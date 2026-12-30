# Lokale Übernahme und Rückkehr

[Architektur und API](Kern-0.4b.md) · [Datenprüfung](../../scripts/transfer.ts) · [Freigabebefehle](../../scripts/release.ts)

## Konfiguration und Grenzen

Bei einer Neuinstallation [README](../../README.md) verwenden. Für einen Bestand zuerst eine getrennte Instanz herstellen. `npm run setup` lässt eine vorhandene Konfiguration unangetastet. Die Anwendung verwendet nur Loopback. Der bisherige Arbeitscluster läuft auf 5481. Das neue Compose-Projekt `spatial-studio-core` hat ein eigenes Volume auf 5482 und den Medienordner `.local/studio-04b`. Keine zwei Instanzen auf dasselbe Medienverzeichnis richten.

Die Befehle verwenden PowerShell, Node 24, PostgreSQL 18 und einen privaten, zugriffsbeschränkten Ordner `$safe` außerhalb aller Repositories. `$site` bezeichnet die separate Website-Kopie. Passwörter gehören ausschließlich in private Umgebungsdateien. Ein Wechsel des Zielclusters erfordert die Kontrolle von Portbindung, System-ID, Datenbank, Benutzer und realem Medienpfad. Die System-ID wird mit `SELECT system_identifier FROM pg_control_system()` ermittelt. Auf einer Probe `STUDIO_INSTANCE=rehearsal`, `STUDIO_DATABASE=studio`, `STUDIO_SYSTEM_ID`, `STUDIO_DB_PORT`, `STUDIO_MEDIA_ROOT`, eigene Secrets und eigene lokale Ports für `ORIGIN`, `PORT` und `WEBSITE_ORIGIN` setzen. Auf dem Arbeitsziel gilt `STUDIO_INSTANCE=local`. `--env-file` darf nicht von geerbten Prozessvariablen überschrieben werden.

## Vor der Übernahme

1. Prüfe den Arbeitsbaum und sichere beide Codestände, Lockfiles, lokale Konfiguration, Datenbank und Medien. Schreibzugriff kurz sperren oder einen exportierten PostgreSQL-Snapshot verwenden. Bei einer Schreibpause beispielsweise `docker exec <quelle> pg_dump -U studio_admin -Fc -f /tmp/studio.dump studio` und `docker cp <quelle>:/tmp/studio.dump "$safe/studio.dump"`. Sichere die Medien mit `Copy-Item -Recurse -LiteralPath .local/studio -Destination "$safe/media"` in ein neues Ziel. Halte SHA-256, Größe, MIME, Datei-ID, bisherige Sichtbarkeit, Fremddateien, Rollen und Rechte fest. Sichere den vom Dump getrennten Rollenzugang. Keine unbekannten Dateien löschen.
2. Erzeuge zwei leere PostgreSQL-18-Cluster mit eigenen Passwörtern und Medienkopien. Erzeuge `studio_admin` beim Initialisieren und `studio_reader` vor dem Restore als LOGIN mit eigenem Passwort ohne Adminrechte. Kontrolliere, dass `documents` noch nicht existiert. `docker cp "$safe/studio.dump" <ziel>:/tmp/studio.dump` und `docker exec <ziel> pg_restore --exit-on-error -U studio_admin -d studio /tmp/studio.dump` stellen die Daten samt Grants her. Vergleiche Tabellen, Rollen und jede Datei. Die Referenz bleibt auf dem Code von 0.3. Für sie sind die alten fest eingebauten Zielpfade ausschließlich in der isolierten Kopie anzupassen.
3. Erfasse die bisherigen Antworten für DE/EN, Detail, Fehler, Listen, Medienbytes, Suche, RSS und Sitemap. Prüfe die Testwebsite im gebauten Zustand. Die öffentliche Git-Sicherung enthält weder Website noch Arbeitsbestand.
4. Erzeuge einen privaten Katalog aus der kopierten Website. Der Generator überschreibt keine Datei. Der Plan liest den vorhandenen Blog direkt aus PostgreSQL. Vorhandene Beiträge niemals erneut aus dem Website-Verzeichnis importieren.

```powershell
npm run catalog -- $site "$safe/catalog.json"
$envFile = "$safe/trial/.env"
node --env-file="$envFile" scripts/transfer.ts plan "$safe/catalog.json"
node --env-file="$envFile" scripts/migrate.ts --expand
node --env-file="$envFile" scripts/transfer.ts map "$safe/catalog.json"
node --env-file="$envFile" scripts/transfer.ts prepare "$safe/catalog.json"
node --env-file="$envFile" scripts/transfer.ts verify "$safe/catalog.json"
node --env-file="$envFile" scripts/transfer.ts switch "$safe/catalog.json"
node --env-file="$envFile" scripts/transfer.ts export "$safe/catalog.json" "$safe/identities.json"
```

`--expand` ergänzt das Schema ab 004. `map` sichert Identitäten dauerhaft. `prepare` übernimmt die unveränderten Snapshots und wählt die gemeinsam nachgewiesenen aktiven Sprachrevisionen. Es vergleicht die v1-Projektionen inklusive Suchtext, Datum und Pfaden. `verify` prüft Zuordnungen, Sichtbarkeit und Versiegelung. Erst `switch` aktiviert und installiert die neuen Views. Ein Quellwechsel verlangt eine neue Planung auf einer frischen Kopie. Wiederholungen eines abgeschlossenen Auftrags lösen keine neue Aktivierung aus.

Für die Übernahme des letzten Stands dieselben Schritte mit einer frischen Sicherung und neuem Ziel wiederholen. An **map und prepare** jeweils `"$safe/identities.json"` als zusätzliches letztes Argument übergeben. So bleiben UUIDs und die einmal geprüften Schlüssel gleich. Abweichungen vor einer Zuordnung klären. Die Zuordnungsdatei vor allen synthetischen Schreibtests auf der Probe erzeugen. Arbeit am alten System erst nach erfolgreichem Vergleich beenden. Letzten Stand bei gesperrtem Schreibzugriff sichern, Änderungen kontrollieren und nur eine verifizierte neue Instanz auf die Arbeitsports schalten.

## Tests

```powershell
npm run check
npm run build
npm test
npm run test:core
npm run test:upgrade
npm run test:migration
npm --prefix $site run check
npm --prefix $site run build:preview
npm run test:integration
node --env-file="$envFile" tests/rehearsal.ts
npm run verify:blog
```

Die isolierten Läufe benötigen das lokal verfügbare Docker-Image `postgres:18-alpine` und Playwright Chromium. Bei falschem Testziel abbrechen. `test:integration` verwendet den fertigen Website-Build. `tests/rehearsal.ts` verlangt **eine eigene migrierte, laufende Probe** mit der passenden gebauten Website, dem übernommenen Bestand und aktivem Erst-Release. Der Test erzeugt synthetische Entwürfe und Freigaben, setzt den öffentlichen Zeiger zurück und lässt die Historie zur Prüfung bestehen. Niemals auf dem Arbeitsbestand ausführen. `verify:blog` prüft die laufende Website lesend.

## Rücksprung und technischer Rückfall

Mit `npm run release -- status` die aktuelle Generation und die ID der gewünschten früheren Aktivierung ermitteln. `npm run release -- rollback <Release-UUID> <aktuelle-Generation>` führt einen **neuen** Aktivierungsschritt aus. Nochmals den Status sowie API und Website prüfen. Entwürfe und Reservierungen bleiben bestehen. Die Gegenrichtung ist mit demselben Befehl für das jüngere Release und der dann aktuellen Generation möglich. Dateisperren und fehlende oder beschädigte Dateien verhindern eine Freigabe.

Für eine Sammelfreigabe `npm run release -- prepare '<JSON-Liste>'` verwenden. Die Liste enthält Objekte mit `id` (Dokument-UUID), `version` (erwartete Entwurfsversion) und bei Rücknahme `remove: true`. Änderungen im ausgegebenen geschützten Vorschaupfad prüfen und dort aktivieren oder `npm run release -- activate <Release-UUID>` verwenden. Bei Konflikten neu vorbereiten.

Bei einem technischen Fehler beide Schreibpfade anhalten. **Zuerst den jüngeren Stand separat sichern**, einschließlich unveröffentlichter Änderungen, Rollen und Dateien. Das ältere Paar aus Studio- und Website-Code mit den damaligen Abhängigkeiten in ein eigenes Ziel auschecken. Den passenden 0.3-Dump, die Rollen, Konfiguration und Medien wie oben vollständig in eine leere Instanz zurückspielen. Erst nach Tabellen-, Datei-, Berechtigungs- und HTTP-Vergleich auf dieses Paar wechseln. Eine technische Rückkehr spielt neuere redaktionelle Änderungen nicht in das ältere Schema ein. Den jüngeren Stand zur kontrollierten Aufarbeitung erhalten. Kein Zurücksetzen des Studio-Branches und kein Löschen eines Docker-Volumes erforderlich.
