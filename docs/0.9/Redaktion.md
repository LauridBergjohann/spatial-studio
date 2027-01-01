# Titelmedien, Sammlungen und 3D-Vorschau

## Was steht am Beitragsanfang?

Im Blogeditor führt **Titelvideo** in der Gliederung zu den **Beitragsdaten**. Die Auswahl **Titelmedium · DE und EN** gilt für den ganzen Beitrag. Die Dateinamen unter dem Feld unterscheiden Entwurf und beim Öffnen veröffentlichte Quelle. Das Titelbild liefert weiterhin Poster und Kartenbild.

- **Projekt** übernimmt das Video im ersten Hero des gewählten Projekts. **Video auf der Projektseite ändern** öffnet die Quelle in einem neuen Tab. Die Projektfreigabe aktualisiert auch die verknüpften Beiträge. Eine neue Zuordnung im Beitrag selbst muss mit diesem freigegeben werden.
- **Eigenes Video für diesen Beitrag** erlaubt eine unabhängige Auswahl aus Medien oder eine HTTPS-Adresse. Für dasselbe Video in beiden Sprachen zuerst die gemeinsame Auswahl einschalten. Sonst Quelle und Beschriftung je Sprache prüfen.
- **Nur Titelbild** löst die Verknüpfung. Die Mediendatei bleibt erhalten.

Vor der Freigabe beide Sprachfassungen prüfen. Der Editor zeigt das Poster. Für die Wiedergabe die Vorschau oder die lokale Testwebsite öffnen.

## Verwerfen oder archivieren?

**Entwurf verwerfen** steht bei freien, rein redaktionellen Einträgen in der Aktionsleiste. Die Bestätigung entfernt den Eintrag mit beiden Sprachen einschließlich offener Eingaben. Zugeordnete Medien bleiben erhalten. Bei geschützten Einträgen gibt es weiterhin das Archiv. Verwendungen und gegebenenfalls die aktive Veröffentlichung zuerst prüfen.

Migration 017 beschränkt das Entfernen der Registrierung auf die gemeinsame Löschung mit einem zulässigen Entwurf. Die Datenbank prüft unter anderem Herkunft, Bausätze, Importspuren, historische Routen, Freigaben, Revisionen und Verweise. Die Anwendung prüft außerdem Version, Freigabestand und Bestätigung in derselben Transaktion. Eine gesicherte Vorschau kann bereits eine Revision besitzen.

## Verschiedene Sammlungen einrichten

Unter **Sammlungen → Felder & Sammlungstypen** lässt sich bei **Modelle** die Beschriftung des Mindestalters ändern und ein Startwert für neue Einträge festlegen. Das Alter bleibt Bestandteil der bestehenden Modellseiten. Bei einem vorhandenen Modell wird es direkt am Eintrag bearbeitet.

Mit **+ Neuer Typ** etwa einen Typ „Installation“ mit Raumgröße (Zahl) und Interaktion (Auswahl) anlegen. Ein zweiter Typ „Materialstudie“ kann stattdessen einen zweisprachigen Beschreibungstext und einen Schalter für Transparenz haben. Typ speichern und **Einträge** öffnen. Eigene Typen benötigen weder Alter noch Bausatz.

Die Feld-ID bleibt bei Umbenennung und Sortierung erhalten. Gespeicherte Felder lassen sich ausblenden und wieder einblenden. Der Datentyp und bestehende Auswahlwerte bleiben erhalten. Nach einer parallelen Strukturänderung die Eingaben sichern und den Eintrag neu laden.

Unter **Einträge** kannst du eigene Sammlungseinträge mit allen sichtbaren Zusatzfeldern veröffentlichen und wieder zurücknehmen. **In der API öffnen** zeigt die aktive Fassung im [Developer-Bereich](Developer.md). Die Freigabe erzeugt keine Seitenroute. Zusatzfelder der eingebauten Modelle bleiben intern.

## 3D statt Poster

Unter **Sammlungen → Allgemeine Informationen** stehen Basisangaben und typspezifische Felder. Bei Modellen findest du dort auch Poster, Galerie, Zuordnung des Bausatzes und den 3D-Betrachter mit dem Dateinamen. **Räumliche Inhalte → Objekte** zeigt das gewählte Objekt einzeln. Von dort führen Schaltflächen zurück in die Szene oder zu seinen Platzierungen.

## Detailseite zusammenstellen

Im zweiten Tab **Detail-Sections** wählst du mit **Section hinzufügen** einen Baustein aus dem Seiteneditor. Die Pfeile ändern die Reihenfolge. Eine Kopie erhält neue Anker. Das Layout lässt sich pro Abschnitt einstellen. Die URL übernimmt Sprache, Tab und geöffneten Abschnitt. Sie enthält keine ungespeicherten Texte.

Modelle behalten ihre bisherige Reihenfolge, bis ein eigener Aufbau gespeichert wird. Die Modellbausteine lassen sich jeweils einmal verwenden. Beim Entfernen bleiben ihre Angaben im Entwurf und lassen sich wieder einblenden. Die Quellenangaben bleiben am Ende sichtbar. Die Testwebsite kombiniert Modellbausteine und Seitenabschnitte gemäß `content.model.detailOrder`. Die IDs der freien Abschnitte verweisen auf `content.sections`. Ohne eigene Reihenfolge gilt die bisherige Darstellung. Für eigene Sammlungstypen gilt die Reihenfolge des Arrays `sections`.

Die interaktive Probe `node tests/detail-ui.ts` benötigt die getrennte Probeninstallation und die Website-Testkopie. Sie prüft auch Speichern, neues Laden, Freigabe und Rücksprung.

Drehen, Zoomen, Zentrieren und der Wechsel zwischen verfügbaren Geometrien dienen nur der Ansicht. Der Betrachter verwendet die private Datei und ein neutrales Arbeitslicht. Er benötigt WebGL. Die Bearbeitung verändert weder Kamera noch Platzierung durch das Betrachten.

## Lokale Prüfung

Vor dem Aktualisieren eine Sicherung von Datenbank, Medien und Umgebung anlegen. Abhängigkeiten gemäß Lockdatei verwenden, `npm run check` und `npm run build` ausführen. Für bestehende Installationen vor dem Start des aktualisierten Servers `npm run migrate` ausführen.

Die drei zusätzlichen Tests benötigen eine separate, migrierte Probeninstallation mit Modellkatalog, Szene, verknüpftem Blogvideo und Testzugang. `STUDIO_INSTANCE=rehearsal` ist eine Schutzprüfung. Keinen Arbeitsbestand für Tests umkennzeichnen. Studio mit der Probenkonfiguration starten und die Skripte mit derselben Umgebung aufrufen.

- `node tests/collection-guard.ts` prüft Schutzregeln, Werttypen, Konflikte, Freigabe und Rücknahme verschiedener Titelmedien.
- `node tests/collection-types.ts` prüft das Anlegen und Bearbeiten eines eigenen Typs in Chromium.
- `node tests/editor-followup.ts` prüft Medienwahl, Verwerfen, 3D-Ansicht und Rückkehr. Optional wählt `TEST_MODEL` eine konkrete Modell-ID der Probe.

Bildschirmfotos über `TEST_SHOTS` nur außerhalb des Repositorys ablegen.
