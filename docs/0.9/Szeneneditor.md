# Szenen bearbeiten

Öffne **Räumliche Inhalte**. Über den ersten Abschnitt einer Seite und über ein Modell in Sammlungen führt ein Link in einen eigenen Tab. Damit bleiben auch noch nicht gespeicherte Eingaben im Ursprung erhalten.

## Auswählen und ändern

Links steht die Gliederung, in der Mitte die räumliche Arbeitsansicht und rechts die Auswahl. Bei wenig Platz wechselt die obere Leiste zwischen den drei Bereichen. Klicke ein Objekt in der 3D-Ansicht an oder wähle es in der Gliederung mit der Tastatur. Die Umrandung gehört zu genau dieser Platzierung. Ein Punkt kennzeichnet eine lokale Beschriftung oder ein lokales Ziel.

Nach der Auswahl erscheinen der Rahmen und oben links die drei Werkzeuge. **Verschieben** ist vorausgewählt. Ziehe an einer Achse oder einer Ebene, an einem Ring zum **Drehen** oder an einem Griff zum **Skalieren**. Die Skalierung ist proportional. Ein Zug entspricht einem Schritt in **Rückgängig**. Escape während des Ziehens bricht ab. Außerhalb der Griffe drehst du die Arbeitskamera. **Ausprobieren** blendet die Werkzeuge aus.

Im Hochformat erzeugt die erste Änderung eine eigene Angabe für die bearbeitete Eigenschaft. Desktop und Kompakt teilen sich die normale Platzierung. Die Adresse enthält Szene, Auswahl, Sprache, Ansicht und Werkzeug. Sie öffnet beim Neuladen den letzten gespeicherten Stand.

- Unter **Platzierung** ändern sich die Werte des aktuellen Vorkommens. X, Y und Z stehen in den Modelleinheiten der Szene, Y zeigt nach oben. Der Renderer dreht um die lokalen Achsen in der Reihenfolge XYZ. Die Anzeige lässt sich zwischen Grad und Radiant umschalten. Erst eine Änderung schreibt die betroffene Komponente in Radiant. Der Maßstab ist ein Faktor. Bodenkontakt, Kontaktpunkte und der Versatz einer vorhandenen Schattenkachel gehören zur Platzierung.
- Unter **Hochformat** überschreibt nur ein eingetragener Wert die Desktop-Pose. **Kompakt** zeigt die Kamera der eingeklappten Bühne. Unter **Kamera** lassen sich Position, Ziel und Blickwinkel direkt eingeben. Ziehen dreht, die rechte Maustaste verschiebt, das Rad zoomt. **Aktuelle Ansicht übernehmen** übernimmt Position und Ziel in die gewählte Variante. Ohne Übernahme bleibt die Bewegung eine Ansichtshilfe.
- **Objekt bearbeiten** zeigt alle betroffenen Szenen und Seiten. Nutze dies für einen gemeinsamen Namen oder ein Standardziel. Die Platzierung kann ihr Ziel erben, ausdrücklich ohne Link bleiben oder eine Zielseite mit Anker und geordneten Parametern verwenden. Zum Zurücksetzen dient **Objektvorgaben erben**. Die Übernahme lokaler Angaben als Objektvorgabe erfordert beim Speichern eine gemeinsame Bestätigung.
- **Objekte** sucht nach Namen und technischen Kennungen. Das Plus setzt ein weiteres Vorkommen ein. Duplizieren erzeugt einen neuen Schlüssel. Die Pose lässt sich unabhängig bearbeiten. Gleiche Positionen erzeugen einen Hinweis. Spezielle Materialbindungen, Kontakte zum HTML und Detailprofile werden nicht automatisch dupliziert. **Ressourcen** zeigt Fassung, Prüfsumme, Decoder und Verwendungen. Für ein neues Objekt dient eine bereits geprüfte Geometrie. Modellbausätze bleiben in Sammlungen.
- Rückgängig wirkt im aktuellen Bearbeitungsstand. Unter **Versionen** lassen sich frühere Werte prüfen und als neuer Entwurf übernehmen. Das Speichern prüft die Ausgangsversionen aller geänderten Dokumente gemeinsam. Eine parallele Änderung wird nicht überschrieben.

## Übergänge und neue Seiten

Eine neue Szene benötigt eine Standardseite mit gespeichertem ersten Abschnitt. Erstelle sie unter Seiten. Öffne **Neue Szene** in der gewünschten Vorlagenszene und wähle Seite und erstes Objekt. Kamera, Umgebung und Ersatzbild der Vorlage sind Ausgangswerte. Ein vorhandenes Objekt übernimmt seine Ausgangspose. Die Bindung verwendet den stabilen Schlüssel des ersten Abschnitts. Beim Umordnen bleibt der Bezug erhalten.

**Übergänge** zeigt Quelle, Auslöser, Ziel, gemeinsame Identitäten und Richtung. Lege eine Verbindung zu einer weiteren Szene an. Beide Seiten der Verbindung werden bearbeitet. Ordne im Menü oder an einer Platzierung einen passenden Link zu. Die übrigen Profile sind an geeignete Detailseiten, Fotoanker und Materialflächen gebunden. Ein deaktiviertes Profil behält den nativen Link. Ein normaler Link zu einem Fragment hat Vorrang.

**Ausprobieren** zeigt die Fahrt zwischen den Entwurfsszenen im Arbeitslicht. Per Objekt oder über die Zielliste wechseln und mit **← Zurück** umkehren. Bei reduzierter Bewegung erfolgt der Wechsel direkt. Andere Seiten öffnen aus der lokalen Veröffentlichung. Für eine verbindliche Darstellung der Materialien, Fenster und animierten Übergänge die Testwebsite verwenden. Bei fehlender Grafikunterstützung bleiben alle Zahlenfelder und die Gliederung zugänglich. Die separate Website-Vorschau im Freigabedialog ist weiterhin skriptfrei.

**Speichern** hält die bearbeiteten Dokumente als private Entwürfe. **Freigeben** nimmt die aktuelle Auswahl auf. Zusätzliche Szenen, Objekte, Seiten und die Navigation im Dialog bewusst mit auswählen. Erst **Prüfen**, die Änderungen kontrollieren und dann **Jetzt aktivieren**. Für eine Rückkehr unter **Früheren Stand wiederherstellen** die gewünschte Generation wählen.

## Technische Grenze

**Raum anzeigen** blendet die statische Umgebung ein und aus. Die Arbeitsansicht lädt Raumdateien, Boden und Tischflächen mit den zugeordneten Texturen aus der privaten Mediathek. Das Raster bleibt als zweite Ansicht verfügbar. Raumgeometrie gehört zur Einrichtung und zählt nicht als auswählbare Platzierung. Ein Umschalten ändert keine gespeicherte Einstellung.

Die Arbeitsansicht nutzt die Hero-Auflösung, Posen und den Asset-Manager von Spatial Elements mit einer lokalen Three-Kamera und neutralem Arbeitslicht. Sie bezieht Geometrien und Decoder über sitzungsgeschützte Routen. Jede Platzierung besitzt eine eigene Instanz. Beim Wechsel und Schließen werden Instanzen und Belegungen getrennt freigegeben. Für die Fahrt nutzt sie `pairHeroObjects`, `trackHeroPair`, `interpolateLens` und `heroJourneyTiming` aus dem Paket. Während der Fahrt zeigt sie nur die gemeinsamen Objekte. Den Hintergrundwechsel und die vollständigen Materialeffekte zeigt die Testwebsite. Die Wahl der Projektion, die Mindestbreite und das Aufsetzen nach der Drehung entsprechen den Regeln der installierten Bühne.

Bei der installierten Version 1.3.0 akzeptiert htmlTransition ein Panel, eine Hintergrundebene und eine Vorschaufunktion. Ein minimales Beispiel ist ein Link mit Ziel artikel-1 im Monitor und ein einzelner Empfänger mit data-spatial-html-target="artikel-1". Die neueren Optionen für einzelne Text- und Bildteile stehen hier nicht zur Verfügung. Der lokale Adapter kennzeichnet die drei Teile mit stabilen Schlüsseln und verwendet für die Fahrt das zusammenhängende Panel der Bibliothek. Der Rückweg zur Übersicht berücksichtigt die Route, ein Artikel zusätzlich die vollständige Linkadresse. Die technische Animation verbleibt in Spatial Elements.

## Wiederholbare Proben

Auf einer entbehrlichen Übernahme mit beiden Servern und der zugehörigen lokalen Testkonfiguration prüft `test:space-guard` fehlerhafte Zuordnungen und Konflikte in verworfenen Transaktionen. `test:spatial-ui` verändert die Kopie und führt einen Rücksprung durch. `test:spatial-fallback` prüft die Navigation ohne Grafikunterstützung. `test:transitions` beobachtet die echten Fahrten im Browser. Mit `STAGE_CLOCK=step` läuft die Browserzeit für Software-WebGPU in Schritten. Dies ist kein Echtzeitbenchmark. Die Variable `TRANSITIONS` beschränkt den Lauf auf durch Kommas getrennte Szenarien. Mit `TEST_SHOTS` auf einem absoluten Pfad außerhalb von Git entstehen private Playwright-Traces. Nur lokal öffnen.
