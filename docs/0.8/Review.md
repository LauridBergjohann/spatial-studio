# Abnahmereview zu 0.7

Die sechs Fälle des unabhängigen Patches auf 31e4f94 sind vor der Änderung einzeln fehlgeschlagen. Die ergänzten Fälle verwenden synthetische Daten.

- **Speichern** · Website vergleicht den abgesendeten Stand mit der aktuellen Eingabe und prüft beim Nachlesen die geschriebene Version. Bei Fehlern bleibt der Entwurf exportierbar. Seiten und Navigation sperren während des Schreibens die Arbeitsfläche wie der Beitragseditor.
- **Listen** · Eine Übersetzung bleibt ein Objekt, auch wenn eine Sprache leer ist. Die letzte Löschung erhält die leere Sprachliste.
- **Markdown** · Die Inline-Regeln von MarkdownIt liefern Position und Beschriftung der aktiven automatischen Links. Beim Wechsel der Adresse wird die bisherige Anzeige als Linktext geschützt. Die Projektion behandelt diese Ziele wie ausdrücklich geschriebene Links.
- **Anker** · Der Vorlagenvertrag stellt die erzeugten Ziele für Adressprüfung und Linkauswahl bereit. Der Dokumentdurchlauf prüft auch Aliasse und untergeordnete Abschnitte.
- **Alternativtexte** · Der Vergleich indexiert pro Dokument und Sprache die früheren Verwendungen und ihre Ausgaben. Nur ein eindeutiger Schlüssel und dasselbe Medium erlauben die Übernahme. Für frühere Fassungen ohne Schlüssel gilt der bisherige Vergleich.
- **Teaser** · Bei redaktionellen Projekten entscheidet das erste Hero-Video der ausgewählten Revision. Der historische Katalog wird weiterhin mit seinem eigenen Vertrag geprüft.

`npm run test:review-07` prüft die sechs Befunde und zusätzlich Eingabeerhalt bei Konflikten und Fehlern sowie Aktionen und Untertitel nach Neuladen. `npm run test:review-save` verwendet eine neue Testdatenbank für Entwürfe, Revisionen, Dateiaustausch und Ausgabe. `node --env-file=$config tests/review-site.ts` benötigt eine entbehrliche Wiederherstellung und die zugehörige laufende Testwebsite. Geprüft werden beide Sprachen im Browser, die Anzahl der Anker im DOM, Markdown, eine absichtlich verzögerte Speicherung, Aktivierung und Rücksprung. Die Entwürfe dieser Probe bleiben in der Wegwerfkopie.
