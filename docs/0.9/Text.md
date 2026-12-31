# Fließtext · 0.9 B

Der Rich-Text-Adapter verwendet ProseMirror modular (MIT). Zustand, Ansicht, Schema, Befehle, Keymap und Historie werden erst beim Einhängen eines Textfelds im Studio geladen. Die erste Produktionsmessung ergab 219847 Bytes bzw. 68037 Bytes gzip im Chunk mit der Editorlogik. Eine eigene contenteditable-Implementierung müsste unter anderem IME, Android-Selektion, Zwischenablage und Verlauf selbst synchronisieren. Ein weiteres Framework über ProseMirror ist für den begrenzten Satz an Elementen entbehrlich. Svelte verwaltet Feld, Dialog und Lebensdauer. Die eigentliche Textfläche gehört der EditorView.

## Bearbeiten

Im Satz markieren und Strg/K bzw. Cmd/K drücken. Bei einem vorhandenen Link genügt ein Cursor im Wort. Ein individueller Linktext bleibt bearbeitbar. Automatische Texte beziehen ihren Titel bei der Ausgabe aus der verknüpften Version. Wiederholte Query-Parameter sind geordnete Paare. Escape kehrt zur Auswahl zurück. Das gelöste Kettensymbol entfernt die Verknüpfung. Bei mehr als einem Link ist eine eindeutige Auswahl erforderlich.

Enter trennt Absätze oder Listeneinträge. Enter in einem leeren Eintrag verlässt die Liste. Umschalt+Enter erzeugt einen weichen Umbruch. Der Textverlauf gilt im aktuellen Feld. Die Abschnittshistorie erfasst den Stand vor der ersten Änderung. Navigation und Wechsel der Sprache setzen den lokalen Verlauf zurück. Die Zwischenablage übernimmt eine Positivliste von Textmerkmalen aus einem inerten Dokumentfragment. Die Schaltfläche für Klartext gilt für den nächsten Einfügevorgang.

## Feldverträge

| Kontext | Verhalten |
| --- | --- |
| Einführungen einschließlich verschachtelter Felder | Bestehender einfacher Text bleibt einfach bis zur ersten strukturellen Änderung. Strukturierter Inhalt hat Vorrang. Ein konkurrierender alter Wert ist sichtbar und kann bewusst verworfen werden. |
| Rich Text, Bild und Text, Panel, Timeline-Beschreibung mit Rich-Text-Vertrag | Benachbarte Absätze und Listen bilden ein Feld. Komponenten wie Adressen, Panels und Eintragslisten behalten ihre Felder. |
| Adresszeilen, Kartenfuß | Inline-Adapter mit Umbruch, ohne neue Absätze |
| Kartenbeschreibungen, Titel, Modellgeschichte und andere reine Zeichenketten | Nur Klartext, bei mehrzeiligen Verträgen als Textfläche |
| Markdown, Quelltext und bestehende Textkörper | Keine automatische Konvertierung, Quelltext bleibt führend |

Die Page-Sections-Komponente InlineText 0.14 rendert genau einen Typ pro Textstück. Verschachtelte Auszeichnungen können daher nicht zuverlässig dargestellt werden. Nicht darstellbare Kombinationen werden abgewiesen. Unbekannte Textstücke bleiben als geschützte Elemente erhalten. Der Adapter schreibt nur bei einer Änderung, ausschließlich in den bestehenden Entwurf. Die Liste wird bei abweichender Struktur je Sprache aufgelöst. Die Delivery verarbeitet weiterhin das lokalisierte Dokument ohne zusätzliche Editorformate oder HTML.

`npm run test:rich` prüft das Datenmodell. `npm run test:rich-site` setzt die isolierte Wiederherstellung und laufende Testwebsite wie in Review.md voraus und prüft das Zusammenspiel bis zum gerenderten DOM. Ein erfolgreiches Chromium-Protokoll ersetzt keine Prüfung mit realer Mobil-Tastatur oder IME.
