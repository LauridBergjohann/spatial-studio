# Gemeinsame Section-Architektur

Die Dokumenthülle besitzt den Versionszähler, Status, DE/EN, Position oder Beitragsdaten.
`Outline`, `Picker`, `History` und `SectionForm` bearbeiten denselben Abschnittstyp
in beiden Hüllen. Die Abschnitte bleiben in der Dokumentrevision. Für die Formulare
gibt es keine parallelen Tabellen und keinen zweiten Inhaltsspeicher.

`catalogue.ts` muss `keyof SectionTypeMap` vollständig abdecken. Der Katalog ordnet
jedem Typ die Versionsnummer, Beschriftungen, Formularfelder, Erstbelegung und
Prüf- und Ausgabefunktionen zu. Die Svelte-Registry bleibt für die Darstellung zuständig.
Quellen von Erweiterungen bleiben im Entwurf. Die Ausgabe durchläuft nur die für
den jeweiligen Elternknoten vorgesehenen Rollen, einschließlich der gewählten
Medienvariante. Die Paketvalidierung und die Studio-Regeln ergänzen einander.

Ein gemeinsamer Textwert wird bei der ersten einsprachigen Bearbeitung aufgeteilt.
Strukturaktionen betreffen beide Sprachen. Der lokale Verlauf bewahrt bis zu 30
Zustände pro Dokument. Der gespeicherte Stand hat weiterhin die optimistische
Versionsprüfung. Bei einem Konflikt zuerst den eigenen Entwurf sichern.

`npm run test:catalogue` prüft die Verträge ohne Datenbank. `npm run test:editor`
erfordert eine isolierte Wiederherstellung mit der Pilotseite und einem Beitrag mit
Bildvergleich, gebaute laufende Testdienste und Chromium. Es schreibt Testentwürfe
und setzt die aktive Freigabe am Ende zurück. Eine frische Kopie je Durchlauf verwenden.
