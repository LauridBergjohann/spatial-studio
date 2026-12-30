# 0.7 A · Korrekturen am Stand 0.6

`npm run test:review-06` benötigt einen aktuellen Build, lokales Docker und Chromium.
Das Ausgangsexperiment mit unverändertem Testpatch auf 9f50156 ergab eine erfolgreiche
API-Kontrolle und fünf fachliche Fehler. Die erweiterten Gegenproben verwenden eine
frische Testdatenbank und synthetische Dateien.

* Entwurfsindex, technische Abhängigkeit und öffentliche Verwendung sind getrennt.
  Nur die Projektion einer verwendeten Medienrolle darf eine Datei freigeben.
  Ein späterer Wegfall löscht keine frühere Freigabe. Die historische Zuordnung
  wurde zusätzlich außerhalb von Git auf einer Wiederherstellung untersucht.
* Beim Verschieben zählt das letzte aktivierte Pfadpaar. Nur bei neuen Seiten darf
  ein berechenbarer Entwurf einspringen. Neu berechnen bleibt eine bewusste Wahl.
* Eine Auswahl gehört zum konkreten Textstand im jeweiligen Sprachfeld. Wechsel und
  Abbruch verwerfen die Auswahl. Der Browserfall prüft beide Richtungen.
* `_key` ist die interne Identität im Dokument, `id` der veränderliche Anker.
  Für alte Stände zählt nur ein eindeutiger Vorgänger einschließlich der Aliase.
  Die Übernahme geänderter Vorgaben ist je Verwendung ausdrücklich auszulösen.
* Mehrdeutige URLs liefern Kandidaten, Anker und eine Folge von Parameterpaaren aus
  der Auflösung. Der Dialog ist bis zur Auswahl gesperrt. Wiederholte Parameter
  behalten ihre Reihenfolge.
