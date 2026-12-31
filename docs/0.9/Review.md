# 0.9 A · Redaktionsfehler

Basis 62155e6. Der Testpatch ließ sich unverändert anwenden. Vor der Korrektur scheiterten alle vier Fälle in `npm run test:review-08`. Anschließend bestanden alle vier. Die Tests erzeugen ihre Daten selbst.

* Katalogpositionen werden vor der Revision als sichere nichtnegative Ganzzahlen geprüft. Der Katalog sortiert numerische Altdaten ohne Ganzzahl-Cast. Fehlerhafte Werte bleiben am Dokument sichtbar und korrigierbar.
* Eine manuelle Kartenliste gehört auch im Abfragemodus weiterhin zum Entwurf. Die Medienkanten dieser Reserve bleiben im Verwendungsindex. Nur die aktive Auswahl gelangt ins Dateimanifest.
* Gemeinsame Bildfelder der Sammlungen behalten ihren skalaren Typ. Der Server prüft jede gewählte Fundstelle und ändert den Pfad je Dokument einmal. Abhängige Größen des alten Motivs entfallen. Sprachabhängige Texte bleiben erhalten.
* Empfehlungsauswahl und Ankerermittlung verwenden dieselbe Auswahlfunktion mit demselben Bestand. Ein Entwurf mit fehlerhafter Auswahl bleibt bearbeitbar. Die Freigabe validiert separat.

`npm run test:review-publish` ergänzt diese Tests mit einer schreibenden Browserprobe. Nur in einer frischen, entbehrlichen Wiederherstellung mit `STUDIO_INSTANCE=rehearsal`, lokaler Testwebsite und passenden Umgebungsvariablen ausführen. Die Probe ändert Entwürfe und erstellt Testfreigaben. Sie ist für den Ausgangsbestand mit Modellen und Empfehlungen gedacht. Sie kontrolliert die Korrektur eines Altwerts, einen vollständigen Neuaufbau des Index, eine verdeckte und eine wieder sichtbare Karte, einsprachig ausgewählten Bildwechsel, zweisprachige Vorschau und Ausgabe, gerenderte Anker und Rücksprung.
