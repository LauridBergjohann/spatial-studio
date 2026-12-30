# Website

Sechs einzeln auswählbare Dokumente bilden die globale Redaktion. Die Unterform `global` verwendet den vorhandenen Konfigurationstyp `menu` ohne Menübereich. Sie bekommt weder Routen noch Kurzadressen. Ein eindeutiger Index schützt jede Gruppe. Die Auswahl bindet genau eine Revision pro Dokument. Der Benutzer kann Änderungen anderer Gruppen offen lassen. Die Zustandsprüfung vergleicht Dokumentversion und Aktivierung.

| Gruppe | Quelle beim erstmaligen Einlesen | Verbraucher |
| --- | --- | --- |
| Marke | Website-Metadaten und lokale Markenbilder | Kopf, Fußzeile, Autor und Symbole |
| SEO | Website-Vorgaben und Titelvorlage | Dokumenttitel, Beschreibung, Vorschau, HTML-Metadaten |
| Oberfläche | Bisheriges Sprachmodul und Einzeltexte der Komponenten | Menüs, Einstellungen, Dialoge, Fehler und zugängliche Namen |
| Suche und Blog | Sprachmodul, Beitragsoberfläche, Tag-Namen und RSS-Generator | Suche, Filter, Lesezeit und Feed |
| Komponenten | Beschriftungen der Renderer und räumlichen Bedienung | Zeitachse, Video, Karussell, Dokumente, Bauanleitung und Teilen |
| Footer | Fußzeilentexte des Sprachmoduls | Kurzbeschreibung und Gruppen. Reihenfolge, Beschriftungen und Ziele bleiben im bestehenden Footer-Menü. |

## Bearbeitung

In **Website** eine Gruppe wählen und nach Text oder Kontext suchen. DE und EN stehen nebeneinander. Der Filter unterscheidet Änderungen und fehlende oder fehlerhafte Felder. Platzhalter exakt einmal pro vorgegebenem Namen verwenden. Die Anzeige unter dem Feld setzt Beispielwerte ein. Die Prüfung läuft erneut bei der Kandidatenbildung. Unfertige Texte können bis dahin Entwurf bleiben.

Für eine Bildänderung zuerst die Sprache auswählen. Der nächste Austausch kann auf Wunsch für beide Sprachen gelten. Die Auswahl bezieht sich nur auf die betreffende Rolle. Für die eigenen Marken werden eigenständige SVG-Dateien offline geprüft und als hochauflösende PNG-Dateien mit Transparenz übernommen. Der öffentliche Dateivertrag enthält keine aktiven SVG-Dateien. Neue Logos in einem unterstützten Rasterformat aus der Mediathek wählen.

Den Eintrag **Vorschau** für die noch unveröffentlichte Auswahl verwenden. Im Dialog Seite und Sprache wechseln. Über **Zur Freigabe prüfen** lassen sich weitere Gruppen und Dokumente ergänzen. Unter *Neu berechnete Ausgaben* die wirksamen Änderungen kontrollieren. Für den Rückweg unter *Früheren Stand wiederherstellen* die komplette Aktivierung wählen.

## Ausgabe

`/api/v1/site` liefert den Sprachstand in `globals`, falls die ausgewählte Revision über globale Inhalte verfügt. Vorherige Ausgaben bleiben lesbar. Ein SQL-Statement liest die aktive Generation, die zugehörigen Menüs, Texte, Übersichten und den angeforderten Seitenkörper. Vorschau und Vergleich verwenden dieselbe Projektion. Die Suchansicht bekommt nur ihre eigenen Texte, Tag- und Feed-Angaben sowie das helle Markenzeichen. Zugangsdaten bleiben serverseitig.

Der Titel folgt der ausdrücklichen SEO-Angabe, dann dem redaktionellen Titel mit einmaliger Vorlage, dann den Vorgaben der Website. Beim Teilen kann die Seite die Standardabbildung unterdrücken. Lokale Beschriftungen bleiben erhalten. Bei einem Loop-Video lässt sich die gemeinsame Steuerung auswählen. Ein Textwechsel erzeugt keine neue Beitragsrevision. Die Präfixe, Routenauflösung, Medienanbieter, technische Sprachkennungen und Rechte bleiben außerhalb der Texte.

`npm run test:catalogue` prüft auch die Platzhalterverträge. `tests/globals.ts` erfordert eine frisch wiederhergestellte Testinstanz mit globalen Gruppen und gebauter Testwebsite.
