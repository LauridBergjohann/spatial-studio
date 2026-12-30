# Vom Seitenkatalog zum redaktionellen Bestand

## Entscheidung

Der Katalogeintrag bleibt die Identität einer Seite. Der Pilot, bestehende Beiträge und redaktionell angelegte Seiten werden beim Ausbau des Katalogs übergangen. Einträge mit der Vorlage `model` beschreiben technische Ziele. Eine Übernahme ändert die Vorlage `existing` zur normalen, zweisprachigen Seite `standard`. Sie erhält dieselben Revisionen, dieselbe Freigabelogik und denselben Editor wie eine neu angelegte Seite. Die importierte Struktur hat `sectionSpec`. Die ältere Historie wird beim Lesen weder überschrieben noch ergänzt.

Die Tabelle `page_imports` beschreibt die einmalige Ersteinrichtung. Der neue Beleg in `section_imports` hält je Dokument Quellfingerabdruck, erreichte Version und geprüfte Freigabe fest. Ein identischer Stand wird übersprungen. Eine neue Quelldatei oder ein neuerer Entwurf sperrt die Gruppe. Im Plan aktuelle Fassung und Quelle vergleichen und redaktionell entscheiden. Kein erzwungener Import. Nach einem Rücksprung die bereits geprüfte Freigabe erneut aktivieren oder aus den erhaltenen Entwürfen einen neuen Vergleich erstellen.

## Ablauf

1. Redaktion anhalten und zusammengehörige Quellstände, Website-Build, Konfiguration, Datenbank mit Rollen und Medien privat sichern. Wiederherstellung auf eigener Instanz prüfen. Stable IDs, gespeicherte Dateien und Historie vor und nach `scripts/migrate.ts` vergleichen. Für ältere Stände zuerst die [Übernahme aus 0.6](../0.6/Abnahme.md) abschließen.
2. In der unabhängigen Testwebsite `node scripts/studio-labels.mjs <neue-private-Datei>` ausführen. Die Datei enthält redaktionelle Texte. Alle Pläne und Protokolle privat aufbewahren. In den folgenden PowerShell-Beispielen bezeichnen `$config` die Datei der Probe, `$labels` die erzeugte Datei und `$copy` die geprüfte Website-Kopie. Die Zielumgebung vorher auf abweichende Prozessvariablen prüfen. Nur den lokalen Loopback verwenden.
3. Im Studio prüfen und übernehmen. `--plan` läuft in einer lesenden Transaktion. Der Seitenplan enthält auch die bestehende Fassung, die Quellfassung, die Dateien und ihre Rollen. `--prepare` speichert einen Kandidaten ohne Aktivierung. `--apply` prüft und aktiviert die Gruppe im selben Vorgang. Zuerst vollständig auf der Probe durchführen.

```powershell
node --env-file=$config scripts/sections.ts --plan $copy all
node --env-file=$config scripts/sections.ts --plan $copy website $labels
node --env-file=$config scripts/sections.ts --apply $copy website $labels
node --env-file=$config scripts/sections.ts --apply $copy publications career
node --env-file=$config scripts/sections.ts --apply $copy hobbies sections
node --env-file=$config scripts/sections.ts --apply $copy blog page-sections spatial-elements b-different-games vehicles model-world about privacy imprint
node --env-file=$config scripts/sections.ts --apply $copy home projects model-making brick-design workbench vw-t3-california
node --env-file=$config scripts/sections.ts --apply $copy all
node --env-file=$config scripts/sections.ts --apply $copy website $labels
```

4. Die letzten zwei Befehle dürfen keine weiteren Dokumente erzeugen. Bei einem Abbruch nach dem Schreiben von Dateien den Vorgang wiederholen. Die stabilen Medienzuordnungen und der inhaltsadressierte Speicher erlauben das Wiederaufnehmen. Die Probe `--interrupt` ist nur auf Wiederherstellungen erlaubt. Der Vergleich prüft beide Sprachen vor Aktivierung. Er akzeptiert bekannte URL-Auflösung, belegte Speicherzuordnungen, tatsächliche Dateimaße und verifizierte Dokumentvorschauen. Ungeklärte Felddifferenzen brechen die Transaktion ab.
5. [Abnahme](Abnahme.md) vor einer Umstellung vollständig durchführen. Erst danach die Übernahme mit neuer Sicherung und erneuter Zielprüfung auf einer separaten dauerhaften Instanz wiederholen.

## Vertrag mit der Website

`slots.ts` beschreibt die erforderlichen Rollen. Reihenfolge und Anker der Einstiege, Projektbibliothek, Karten für Modelle, Blogkopf und Inhalte der Werkstatt sind Teil des Vertrags. Die Hauptposition liefert Breadcrumbs. Der Blogindex kombiniert den Kopf mit den freigegebenen Artikeln. Das Raster und die ergänzte Modellüberschrift entstehen einmalig im Renderer. Die Werkstatt darf ihre Begleitseite aus derselben Freigabe einbetten. Die Suchausgabe enthält Text und Bildverweise ohne alle Seitenkörper.

Technische Darstellungen bleiben in der Testwebsite. Dazu zählen die Modellsammlung, Bauanleitungen und Teilelisten bis 0.8 sowie Szenen, Kameras, Geometrie, Material, räumliche Positionen und Übergänge bis 0.9. Der Einstieg erfolgt über die bestehenden Seiten- und Modellkennungen. Ältere Ausgaben laden ihre bisherigen Inhalte ausdrücklich anhand von Resolver und Vorlage. Fehlende aktuelle Seiten liefern keinen automatischen Dateiersatz.
