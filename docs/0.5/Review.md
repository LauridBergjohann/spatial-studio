# Korrekturen zur Abnahme von 0.4b

Ausgangspunkt ist `04162f3`. Die vier Fälle aus [dem Testpatch](../../tests/review-04b.ts) laufen mit `npm run test:review-04b` gegen einen eigenen leeren PostgreSQL-Cluster. Am Ausgangspunkt scheitern alle vier fachlichen Prüfungen.

1. **Verweise.** Der Entwurf verwendet die aktuell berechenbaren Baumpositionen. Eine defekte Nachbarseite macht gültige Verweise anderer Seiten nicht wertlos. Die Quellrevision hat genau einen Index direkter Kanten im Kontext ihrer ersten versiegelten Auswahl. Für Altstände ohne Release dient die erste Auswahl als Kontext, soweit vorhanden. Das belegt keine frühere Auslieferung. Die tatsächliche Auflösung je Release ist aus dessen Mitgliedern, Ansprüchen, Ausgaben und `release_files` ablesbar. Dazu zählen geerbte Vorschauen. `npm run release -- reindex` schreibt nur den abgeleiteten Verwendungsindex neu.
2. **Mehrdeutigkeit.** Eine reservierte Route hat Vorrang. Unreservierte Kollisionen bleiben Text mit Diagnose je Sprache, Feld und Zielauswahl. Auch eine Teilfreigabe prüft alle aktuellen Entwurfsziele. Redaktionell lässt sich ein Ziel über seine UUID festlegen oder der Pfadkonflikt beseitigen.
3. **Zeit.** Ein bereits aktiviertes Paar aus Revision und Sprache erhält den belegten Wert einschließlich eines fehlenden Änderungsdatums. Bloß vorbereitete Ausgaben zählen nicht. Eine neue Revision mit geänderter Ausgabe erhält ein neues Datum.
4. **Migrationen.** Der Läufer prüft fortlaufende Nummern und serialisiert Transaktionen. Bei Neuinstallation läuft die gesamte Kette. Für eine 0.3-Kopie bleibt der [gestufte Übergang](../0.4/Wechsel.md) verbindlich. Nach erfolgreichem `transfer switch` zusätzlich `npm run migrate` auf demselben Ziel ausführen. Erst dann laufen Folgeschritte. Auf 0.4b genügt `npm run migrate`. 001 bis 005 bleiben identisch.

## Vergleich mit der [Abnahmematrix](../0.4/Abnahme.md)

| Fälle | Prüfung |
| --- | --- |
| 01–02 | `test:upgrade` mit Fehler mitten im Folgeschritt, Wiederholung, parallelem Start, Entwurf und übernommener Projektion |
| 03–06 | `test:core` mit zwei Neuaufbauten, mehrsprachigen Linkzielen im Grid, eigenen und geerbten Vorschauen, Baum und Objektgruppen |
| 07–09 | `npm test`, `test:core` und `test:rehearsal` auf wiederhergestellter Kopie, einschließlich Rücknahme, erneuter Freigabe und XML-Vergleich |
| 10–11 | `test:core` und `npm test` für konkurrierende Kandidaten, private Vorschau, Dateiprüfung und unveränderliche Releases |
| 12 | `test:integration` und `test:rehearsal` mit der eigenständigen Website-Kopie sowie `verify:blog` |
| 13 | Getrennter Rückweg mit Versionsstand, Rollen, Tabellen, Dateihashes, privaten Einstellungen und Vergleich der HTTP-Ausgaben |

Betriebswerte, Screenshots und Laufprotokolle der realen Installation verbleiben lokal.
