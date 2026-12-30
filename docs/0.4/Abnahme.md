# Abnahme von Spatial Studio 0.4b

Diese Matrix beschreibt die reproduzierbaren Versuche. Die konkreten Prüfprotokolle, privaten Sicherungen, URLs und Zuordnungen einer Installation werden getrennt von Git aufbewahrt. [Befehle und Testziele](Wechsel.md) · [Datenmodell](Kern-0.4b.md)

| Fall | Nachweis | Geprüfte Eigenschaft |
| --- | --- | --- |
| 01 | [Upgrade](../../tests/upgrade.ts), [Kern](../../tests/core.ts) und Wiederanlauf auf einer Arbeitskopie | Frische Installation, Erweiterung von 001–003, UUIDv7, Abbruch nach Medienzuordnung, Mitgliedschaft und vor Commit. Zweimaliges Wiederholen ändert keine Identitäten, Versionen, Adressen, Aktivierungen oder Dateien. |
| 02 | [Upgrade](../../tests/upgrade.ts), [Browser](../../tests/rehearsal.ts) und [XML](../../tests/discovery.ts) | Ein Entwurf in Version 5 überdeckt die freigegebene Version 1 nicht. Nur B wird neu veröffentlicht. Die nur in der Projektion vorhandene Änderungszeit, Reihenfolge, GUID und Sitemap bleiben prüfbar. |
| 03 | [Kern](../../tests/core.ts) und [Integration](../../tests/website.ts) | Gemeinsames Medium, helle und dunkle Version, Vergleich, zweite Seite, Austausch eines Vorkommens, falsches Dateipaar, unveränderte frühere Ausgaben. |
| 04 | [Kern](../../tests/core.ts) | Beide iX-Verweise, JSON Pointer, Vorschauvererbung und Vorrang eines eigenen Bildes. Änderung der Reihenfolge im Grid und blockiertes Entfernen eines benutzten Ziels. |
| 05 | [Kern](../../tests/core.ts) | Startseite, Seite und Menü, Umzug mit stabiler Adresse, explizite Neuberechnung und Änderungen an Nachfahren. |
| 06 | [Kern](../../tests/core.ts) | Zwei Platzierungen, gemeinsames Objekt, vollständige Ressourcengruppe, unvollständiges Update und Rücksprung. |
| 07 | [Redaktion](../../tests/browser.ts), [Übernahmeprobe](../../tests/rehearsal.ts) | Manuelle Slugs über Neustart hinweg, bewusst neu erzeugter Vorschlag, Titeländerung, zweimaliger Slugwechsel, aktuelle interne Links mit 200 ohne automatische Redirect-Verfolgung. |
| 08 | [Kern](../../tests/core.ts) und [Übernahmeprobe](../../tests/rehearsal.ts) | Belegter Zwischenpfad, erzwungene Schlüsselkollision, Rücknahme, jüngere URL bei älterem Stand, erneute Freigabe und unveränderter öffentlicher Schlüssel. |
| 09 | [Übernahmeprobe](../../tests/rehearsal.ts) und [Kern](../../tests/core.ts) | Historischer sprachloser Bloglink, frühere Website-Route, Permalink, GET und HEAD, Cookie, Browsersprache, wiederholte Query, Anker im sichtbaren Bereich und unabhängige Sprachansprüche. |
| 10 | [Kern](../../tests/core.ts) | Zwei Kandidaten derselben Basis, entfernter Menüeintrag, parallele Verbindungen, eine erfolgreiche Aktivierung, veralteter Kandidat auch nach Rücksprung. Die Aktivierungsfunktion akzeptiert keine neuere Basisgeneration als Eingabe. |
| 11 | [Kern](../../tests/core.ts), [Zugriff](../../tests/releases.ts) und [Redaktion](../../tests/browser.ts) | Falsche Schlüsselpaare und Quellversionen, Ausschluss von Rohdaten, Sperre und fehlende Datei, geschützte Vorschau, unveränderliche Kinder, Zukunftsdatum und manuelle Freigabe. |
| 12 | [Integration](../../tests/website.ts), [Übernahmeprobe](../../tests/rehearsal.ts), [unabhängiger Client](../../scripts/client.ts) und [öffentliche Prüfung](../../tests/verify.ts) | Laufende gebaute Website, beide Sprachen, Entwurf, Freigabe, Änderung und Rücksprung, Titelbild, Empfehlungen, Videoquelle und Poster, Suche, RSS und Sitemap. Der gesonderte Ausfalltest stoppt nur das Test-Studio. |
| 13 | [Rückfallanleitung](Wechsel.md) | Jüngeren Stand sichern. Gleichen alten Code, Rollenkonfiguration, Dump und Medien in ein unabhängiges Ziel zurückspielen. Erst Tabellen und Dateihashes, dann beide Anwendungen per HTTP gegen die Referenz vergleichen. |

## Bewusste Vertragsänderungen

Die normalen v1-Antworten bleiben erhalten. Die gebündelte Detailansicht enthält zusätzlich den sprachneutralen Teilen-Pfad. Neue sprachlose Blog-Slugs ergeben 404. Alte, nachgewiesene sprachlose Adressen und die neuen Teilen-Links liefern bei aktivem Ziel genau eine private 307-Antwort. Die Website hängt dafür keinen eigenen Sprachmarker an. Die frühere Sprachautomatik bleibt für Bestandsaufrufe und den separaten Repository-Modus erhalten.

Bei einer Bestandsprüfung dürfen nur die lokalen Origins der getrennten Instanzen und zusätzliche, separat geprüfte Felder normalisiert werden. Weder geänderte GUIDs, Veröffentlichungszeiten, Suchrangfolgen noch fehlende Medien sind zulässige Abweichungen. Bei ungeklärten Unterschieden bleibt der bisherige Arbeitsstand aktiv.
