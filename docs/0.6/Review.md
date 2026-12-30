# Review von 0.5 und Korrekturen

Auf der Basis `682a60f` reproduzieren die vier gelieferten Tests die folgenden Abweichungen. Die bisherigen vier Fälle bleiben mit `npm run test:review-04b` ausführbar. Für `npm run test:review-05` zuerst `npm run build` ausführen. Beide Befehle verwenden getrennte leere PostgreSQL-Instanzen. Der zweite benötigt auch Chromium und Poppler.

1. Beim Neuaufbau fehlten frühere Ansprüche, wenn die betreffende Revision erst nach dem Umzug entstand. Die Basisgeneration begrenzt jetzt die historischen Ansprüche auf die damals aktivierten Vorschläge. Der Kandidat bringt seine eigenen Adressen mit. Die erste tatsächliche Aktivierung hat Vorrang vor nie freigegebenen Vorschlägen. Redaktion und Import lösen eindeutige eigene Adressen beim Speichern auf.
2. Die Trefferliste zählte nur direkte Dateiverweise. Sie ordnet jedes Vorkommen auch der zugehörigen Quelle zu, trennt reine Historie von unbenutzten Dateien und zeigt die Verwendung als Vorschauquelle an. Eine private Quelle erhält dadurch kein Downloadrecht.
3. Bei neuer Beitragsrevision ging der bisher wirksame geerbte Text verloren. Die Projektion vergleicht den letzten aktivierten Stand je Sprache, stabiler Section-ID, Feld und Medium. Sie bewahrt bereits ausgegebene geerbte Texte. Eine ausdrückliche Auswahl im Dialog markiert eine neue Übernahme. Ein lokaler Alternativtext oder die Wahl „Dekorativ“ hat Vorrang. Die Auswahlmarke bleibt intern.
4. Ein Direktupload überschrieb einen gemeinsamen Bildpfad. Alle Zugänge verwenden jetzt dieselbe sprachabhängige Operation, auch für Maße und das Entfernen der dunklen Variante. Für eine gemeinsame Änderung vor der nächsten Auswahl „DE und EN“ anhaken.

Die Gegenproben umfassen einen weiteren Seitenumzug, aktive und historische PDF-Nutzung mit geerbter Timeline-Vorschau, Rücksprünge, eine zweite Stelle im selben Beitrag, die bewusste Übernahme des aktuellen Standards, den Wechsel von EN nach DE und unterschiedliche Maße.
