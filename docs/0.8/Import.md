# Fachbestand lokal übernehmen

Die eigenständige Website-Testkopie muss die bisherigen Quellen und Assets enthalten. Es wird kein Code daraus ausgeführt. Vor dem Import beide Anwendungen, Datenbank mit Rollen, beide Konfigurationen und Medien zusammen sichern und getrennt wiederherstellen. Der Import erwartet die sechs bestehenden Katalogziele mit einer aktiven Modellvorlage. Zuerst auf einem isolierten Prüfziel ausführen. `$config` enthält genau dessen private Umgebungsvariablen. Keine Variablen einer anderen Instanz im Terminal setzen.

```powershell
$copy = (Resolve-Path ../bergjohann-com-studio-test).Path
node --env-file=$config scripts/migrate.ts
$plan = node --env-file=$config scripts/collections.ts --plan $copy | ConvertFrom-Json
$plan
$plan.models
if ($plan.status -ne 'new') { throw 'Status und Gründe prüfen' }
$result = node --env-file=$config scripts/collections.ts --prepare $copy $plan.planHash
if ($LASTEXITCODE -ne 0) { throw 'Vorbereitung abgebrochen' }
$releaseId = ($result | Select-String '^Kandidat ').Line.Split(' ')[1]
# Erst nach Prüfung des Kandidaten und seiner Ausgabe ausführen
node --env-file=$config scripts/collections.ts --apply $copy $releaseId
```

Ein Plan berechnet den Fingerabdruck der tatsächlichen Dateien und prüft die Zuordnung zu den aktiven Versionen. Bei abweichenden Quellen, fehlenden Dateien oder einem Entwurf am Ziel die Ursache klären. Der Befehl für die Vorbereitung übernimmt die Gruppe in einer Transaktion und gibt die Kandidaten-ID aus. Nur diese ID aktiviert den geprüften Stand. Keine zweite Vorbereitung nach Änderungen erzwingen. Identische Daten führen zum bestehenden Beleg. Für die spätere redaktionelle Pflege entfällt der Import. Nach einem bewussten Rücksprung das frühere Release über den Verlauf reaktivieren.

## Dateien

Bilder werden geprüft und als Originaldatei übernommen. Jeder Import beansprucht ausschließlich neue zufällige Dateischlüssel. Bei einem Fehler prüft eine zweite Transaktion, welche neu angelegten Schlüssel tatsächlich ohne Datenbankeintrag geblieben sind. Nur diese Dateien werden entfernt. Nach einem harten Prozessabbruch unzugeordnete Dateien separat mit dem Sicherungsmanifest vergleichen.

Der Ordnerimport prüft PDFs bis 96 MiB mit lokalem Poppler. Die Vorschauseiten referenzieren genau diese PDF-Fassung. Die geschlossene XML-Grammatik akzeptiert ausschließlich die verwendeten BrickLink-Positionen. CSV, XML und Inspektion müssen als Multimengen übereinstimmen. Schritte und Seitenzahlen sind unabhängig. Das unveränderte Inspektionsoriginal bleibt privat. Der Laufzeitstand beschränkt sich auf die für die Darstellung benötigten Daten. Nur die tatsächlich ausgegebenen Downloadrollen begründen öffentliche Dateiverwendungen. Einmal veröffentlichte Dateien bleiben gemäß Mediatheksvertrag bis zur Sperre erreichbar.

Für einen Austausch einen Unterordner mit Buchstaben, Ziffern, Bindestrich oder Unterstrich neben dem Medienspeicher unter `<Medienverzeichnis>-inbox` anlegen. Er enthält `guide.pdf`, `parts.csv`, `parts.xml`, `inspection.json` und `targets.bin` für den gewählten Geometriestand. Keine Verknüpfungen verwenden. Nach Vergleich erneut geprüfte Dateien bilden eine neue gemeinsame Fassung. Poppler erzeugt die geänderten Vorschauen aus dem PDF. Das Annehmen der Fassung schreibt einen Entwurf. Andere Geometrien und Kameras sind der räumlichen Redaktion vorbehalten.
