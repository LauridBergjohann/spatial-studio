# Abnahme 0.6

## Wechsel von 0.5

1. Konsistente Sicherung von PostgreSQL, Medien, Serverkonfiguration, beiden Quellständen und der zugehörigen gebauten Website anlegen. Die Leserolle und Berechtigungen bei der Wiederherstellung berücksichtigen. Identitäten, Versionen, Adressansprüche, Manifeste und Dateiprüfsummen vergleichen. Die laufende Installation für den Rückweg behalten.
2. Getrennte Datenbank, eigene Ports, Dateikopie und neue Zugangsdaten für die Wiederherstellung verwenden. `STUDIO_INSTANCE=rehearsal` erfordert die genaue System-ID des wiederhergestellten PostgreSQL-Clusters. Die Website-Kopie mit dem Leser dieser Instanz verbinden. Keine Probe gegen den Arbeitsbestand richten.
3. Migrationen einschließlich 007 und 008 auf der Wiederherstellung anwenden. Die bisherige Ausgabe gegen den Stand vor der Migration vergleichen. [Seiten](Seiten.md) und anschließend [Menüs](Redaktion.md) jeweils erst planen, dann anwenden. Nach dem Import mit denselben Quelldateien wiederholen. Die Ausgabe und den Rücksprung prüfen.
4. Eine neue Sicherung anlegen. Nur bei geklärtem Vergleich eine separate dauerhafte 0.6-Instanz aus dieser Sicherung befüllen. Die Redaktion für den Wechsel anhalten, den letzten Stand noch einmal abgleichen und dann die Server gemeinsam umstellen. Bei Problemen die bisherigen Programme mit ihren bisherigen Daten und Medien starten. Neuere Änderungen vorher separat sichern.

## Prüfen

Den Studio-Build und den Website-Preview-Build für alle Schritte eines Rundgangs beibehalten. Die üblichen Tests mit `npm run check`, `npm run build`, `npm run test:review-04b`, `npm run test:review-05`, `npm run test:core`, `npm run test:upgrade`, `npm run test:media`, `npm run test:resources` und `npm test` starten. Für `npm run test:migration` und `npm run test:integration` den getrennten lokalen Website-Build in `TEST_SITE_BUILD` angeben. Diese Tests erzeugen eigene synthetische Daten.

Auf einer privaten Wiederherstellung für jede Probe die zugehörige Umgebung laden, etwa mit `node --env-file=<Datei der Probe> --run test:pages`. Die Datenbank muss erreichbar sein. Für HTTP-Tests müssen die beiden Server dieser Wiederherstellung laufen.

| Befehl | Ausgangsstand und Prüfung |
| --- | --- |
| `test:rehearsal` | Eigene Kopie vor Seitenübernahme. Historische Beiträge und URLs, Rücknahme, Medien, RSS und Rücksprung. |
| `node tests/pilot.ts` | Eigene Kopie mit Pilot. Übernahmegrenze, Unterseite und alte Projektverweise. |
| `test:pages` und `test:links` | Nach beiden Importen. Transaktionen mit abschließendem Rollback, synthetischer Baum mit 1.000 zusätzlichen Zielen, Konflikte und Linkformen. |
| `test:desk` | Direkt nach der Übernahme. Tastatur, Abbruch, Sprache und schmale Ansicht. |
| `test:site` | Eigene Kopie mit Pilot und Menüs. HTTP, Sitzungen, SSR und öffentliche Ausgaben. |
| `test:tour` | Frische Wiederherstellung mit beiden Importen. DE und EN, privates Bild, neue Seite mit Kind, Veröffentlichung mit Beitrag und Menü, Linktexte, zwei Umzüge, Archiv, Rücksprung und Neuaufbau. Optional `TEST_SHOTS` als absoluten privaten Zielordner außerhalb von Git setzen. |
| `npm run verify:blog` | Lesender Vergleich an der laufenden Testwebsite mit den vorhandenen Blogartikeln. |

Die verändernden Browserproben hinterlassen Testrevisionen und zusätzliche Aktivierungen auf ihrer jeweiligen Kopie. Auch nach Rücksprung eignen sich diese Daten ausschließlich zur Prüfung. Screenshots, Datenbankprotokolle, Medien und lokale Zuordnungen bleiben privat.
