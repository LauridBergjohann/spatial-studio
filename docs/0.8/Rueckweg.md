# Aktivierung und Wiederherstellung

## Redaktioneller Rücksprung

Unter **Freigabe prüfen** den früheren Stand auswählen und bestätigen. Alternativ im Studio-Ordner den Verlauf abrufen und die gewünschte frühere `release_id` zusammen mit der aktuellen `generation` verwenden.

```powershell
npm run release -- status
npm run release -- rollback $releaseId $generation
npm run release -- status
```

Ein Rücksprung erzeugt eine weitere Aktivierung. Entwürfe und historische Adressen bleiben erhalten. Zur Rückkehr denselben Ablauf mit der vorigen Release-ID und der jetzt aktuellen Generation wiederholen. Wenn ein verwendetes Medium gesperrt ist, den angezeigten Bezug prüfen und eine intakte Freigabe wählen. Die Sperre gilt auch für alte Stände. Bei einem Wechsel auf eine Aktivierung ohne Fachobjekte benötigt die Testwebsite ihren damaligen Lesepfad und die zugehörigen Quellen.

## Ganze Installation wiederherstellen

Eine Aktivierung kann einen beschädigten Dateispeicher oder einen Programmwechsel allein nicht rückgängig machen. Vor dem Versionswechsel beide Git-Stände samt etwaiger flacher Historiengrenze, Builds, Lockfiles, beide privaten Konfigurationen, Datenbank mit Rollen und Rechten sowie die tatsächlichen Medien privat sichern. Schreibzugriffe unterbrechen oder einen gemeinsamen konsistenten Datenstand verwenden. Für eine ruhende lokale Instanz zum Beispiel im alten Studio-Verzeichnis ausführen. `$backup` bezeichnet einen neuen privaten Ordner außerhalb der Repositories. `$medium` ist der bisherige Speicher aus der geprüften Konfiguration.

```powershell
New-Item -ItemType Directory -Path $backup
$cid = docker compose ps -q db
docker port $cid 5432/tcp
docker exec $cid pg_dump -U studio_admin -Fc -f /tmp/spatial-restore.dump studio
docker cp "${cid}:/tmp/spatial-restore.dump" "$backup/studio.dump"
Copy-Item -LiteralPath .env -Destination "$backup/studio.env"
Copy-Item -LiteralPath ../bergjohann-com-studio-test/.env.studio.local -Destination "$backup/site.env"
Copy-Item -LiteralPath $medium -Destination "$backup/media" -Recurse
Get-ChildItem $backup -File -Recurse | Get-FileHash
```

Die beiden benötigten Rollen sind `studio_admin` und `studio_reader`. Den geprüften Rollenzustand und die Rechte mitprotokollieren. Die Passwörter stammen aus der privaten Konfiguration. Nur auf einem leeren lokalen PostgreSQL-18-Cluster mit diesen Rollen und der leeren Datenbank `studio` fortfahren. `$newCid` muss auf die neue Instanz zeigen. Die zweite Abfrage muss einen leeren Wert ergeben.

```powershell
docker port $newCid 5432/tcp
docker exec $newCid psql -U studio_admin -d studio -c "select to_regclass('public.documents')"
docker cp "$backup/studio.dump" "${newCid}:/tmp/restore.dump"
docker exec $newCid pg_restore -U studio_admin -d studio --exit-on-error /tmp/restore.dump
docker exec $newCid psql -U studio_admin -d studio -c "select system_identifier from pg_control_system()"
docker exec $newCid psql -U studio_admin -d studio -c "select id from releases where digest is distinct from release_manifest(id)"
```

Die letzte Abfrage darf keine Zeilen liefern. Tabelleninhalte, Benutzer, Leserrechte, Medien und Prüfsummen mit der Sicherung vergleichen. Für die Probe eigene private Zugangsdaten, neue System-ID, `STUDIO_INSTANCE=rehearsal`, absolutes separates Medienverzeichnis und eigene freie Ports außerhalb der Arbeitsports 5481 bis 5486 einsetzen. Beide Anwendungen mit den passenden Ständen und der jeweiligen privaten Konfiguration starten. Befehle und erwartete Ergebnisse stehen in der [Abnahme](Abnahme.md).

Für den regulären Wechsel den aktuellen 0.7-Bestand nach erfolgreicher Probe erneut sichern und in ein eigenes Volume auf 5486 mit `.local/studio-08` kopieren. Die [Übernahme](Import.md) auf dieser Kopie ausführen. Erst wenn auch die zweite Prüfung und der Vergleich mit dem weiterhin unveränderten Ausgangsbestand bestehen, die lokale Konfiguration und den Website-Build umschalten. Für die Rückkehr zur vorherigen Installation beide Server anhalten, den alten Quellstand und Build sowie beide alten Konfigurationen verwenden und die unangetastete Datenbank auf 5485 mit `.local/studio-07` starten. Spätere Änderungen separat sichern.
