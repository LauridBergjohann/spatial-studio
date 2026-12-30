# Codex-Auftrag · Spatial Studio 0.4b

**Das Modell aus 0.4a ist mit den folgenden Änderungen freigegeben. Setze 0.4b jetzt selbstständig bis zur lokalen Abnahme um.** Dieser Auftrag hebt den früheren Review-Stopp auf. Er umfasst Implementierung, Migrationsprobe, Wiederherstellung, Tests, den geprüften lokalen Wechsel und die Sicherung des Studio-Quellcodes auf GitHub. Gehe nach der Planung direkt in die Umsetzung. Beende die Arbeit nach 0.4b.

Lies den beigefügten [Entwicklungsplan](Spatial-Studio-Entwicklungsplan-0.4b.md). Die verbindlichen Entscheidungen und die Abnahmekriterien stehen hier vollständig. Die beiden älteren Reviews sind in diesen Auftrag eingearbeitet. Bei Widersprüchen zu früheren Projektaufträgen gelten die hier bestätigten Entscheidungen.

## 1. Ziel und Arbeitsbereich

Der bestehende Blog aus 0.3 soll nach der Übernahme wie gewohnt funktionieren. Ein neuer Beitrag lässt sich zweisprachig anlegen, mit Medien und internen Verweisen versehen, prüfen, veröffentlichen, umbenennen und über einen dauerhaften Link teilen. Das nächste Release aktualisiert betroffene Links ohne Website-Build. Ein Rücksprung stellt den früheren konsistenten Stand wieder her.

- Arbeite im vorhandenen lokalen `spatial-studio`. Prüfe `AGENTS.md`, Git-Wurzel, Status, lokale Branches, ungesicherte Änderungen, Remotes und die aktuelle Testumgebung. Bewahre laufende Arbeit und private Archivzweige.
- Ziel ist [LauridBergjohann/spatial-studio](https://github.com/LauridBergjohann/spatial-studio). Geprüfter Ausgangspunkt ist [review/0.4a · 9e75075](https://github.com/LauridBergjohann/spatial-studio/commit/9e75075860d9dc1e89a3759f75c08c601ef4907e). Prüfe den tatsächlichen Stand neu. Verwende einen eigenen Branch wie `feat/0.4b-content-core` auf der geprüften öffentlichen Basis. Integriere jüngere lokale Arbeit gezielt. Bewahre den Review-Branch als Referenz.
- Lies unter `docs/0.4/` die Übersicht, `Bestand.md`, `Datenmodell.md`, `Beispiele.md` und `Migration.md`. Vergleiche die Vorschläge mit dem laufenden Code, den Migrationen 001–003 und `lab/0.4a/`. Die bisherige Text-ID als fachlicher Primärschlüssel, Weiterleitungen auf andere Pfade und frühere generelle Push-Verbote sind überholt.
- Verwende ausschließlich `bergjohann-com-studio-test` und isolierte Kopien davon für Website-Anpassungen, Builds und Integrationstests. Halte die Änderungen als eigenen lokalen Commit oder reproduzierbaren Patch außerhalb des Studio-Repos fest. Die Originale `bergjohann-com`, `page-sections` und `spatial-elements` bleiben unverändert. Dort weder installieren noch bauen, committen oder pushen.
- Alle Anwendungen, Datenbanken, Medien und Tests laufen lokal. Keine Cloud-Einrichtung, kein Deployment, keine Paketveröffentlichung und kein Merge nach `main`. Die ausdrücklich gewünschte GitHub-Sicherung in Abschnitt 9 gehört zum Auftrag.

## 2. Zuerst eine belastbare Vergleichsbasis schaffen

1. Ermittle Code- und Konfigurationsstände von Studio und Testwebsite. Sichere den aktuellen lokalen 0.3-Datenbestand mit PostgreSQL-Dump, passender Rollenkonfiguration, Medienkopie und Dateiverzeichnis mit Größe, MIME, SHA-256, Zuordnung und bisheriger Sichtbarkeit. Nutze eine konsistente Momentaufnahme oder eine kurze Schreibpause. Bewahre private Sicherungen und Prüfberichte außerhalb von Git auf.
2. Prüfe vor dem ersten schreibenden Test insbesondere `scripts/test.ts`, `scripts/migrate.ts`, `scripts/import-blog.ts`, `src/lib/server/db.ts` und `src/lib/server/media.ts`. Entkopple fest eingestellte Testziele. Verifiziere Host, Port, Datenbank, Rolle und kanonische Medienwurzel vor Schreib- und Aufräumaktionen. Fehlende oder widersprüchliche Testkonfiguration muss den Lauf abbrechen. Keine Ausweichverbindung zum Arbeitsbestand.
3. Stelle aus derselben Sicherung zwei voneinander getrennte lokale Umgebungen her. Eine bleibt als 0.3-Referenz erhalten, die andere dient zur Migration. Prüfe Vollständigkeit, Rechte, Zuordnungen und Prüfsummen. Erfasse Ausgangszahlen getrennt für Dokumente, Entwürfe, Revisionen, Veröffentlichungen pro Sprache, Dateien, Importquellen und Nutzer. Unbekannte Dateien weder entfernen noch automatisch freigeben.
4. Erfasse die bisherigen Antworten über unabhängige HTTP-Aufrufe und die gebaute Testwebsite. Sichere Vergleichswerte für beide Sprachen, Routen, Fehlerfälle, Suche, Medien, RSS und Sitemap. Trenne echte Bestandsdaten und synthetische Tests. Verifiziere die Original-Repositories vor und nach dem Auftrag.

Parallel dazu kannst du den Kern mit synthetischen Testdaten entwickeln. Fehlt ein echter Bestand, führe die unabhängigen Arbeiten aus und benenne präzise, welcher Nachweis aussteht. Ein synthetischer Test ersetzt keine bestandene Übernahmeprobe.

## 3. Gemeinsames Datenmodell implementieren

Bleibe bei der bestehenden SvelteKit-Anwendung mit PostgreSQL, lokalem Dateispeicher und einer klar abgegrenzten lesenden Content Delivery API. Halte Identitäten, Relationen, Versionen, Routen und Freigaben relational. Verwende typisierte, formatversionierte JSONB-Inhalte für die variablen fachlichen Daten. Trenne Schema-Migration, Inhaltsformat und API-Version.

### Identitäten und Kompatibilität

| Wert | Verbindliches Verhalten |
| --- | --- |
| Dokument-ID | Einmalig erzeugte UUIDv7 im PostgreSQL-Typ `uuid`. Dieselbe ID für DE und EN, alle Revisionen, Umzüge, Archivierung und Wiederveröffentlichung. Ein Duplikat erhält eine neue ID. |
| Bisherige Text-ID | Dauerhafte, eindeutige Zuordnung aus Herkunft und bisherigem Schlüssel zur UUID. Die bestehende öffentliche `blog-…`-ID bleibt in v1, RSS und bisherigen Verweisen erhalten. Für neue Beiträge ebenfalls eine stabile, v1-kompatible ID bereitstellen. |
| Öffentlicher Schlüssel | Ein kurzer, opaker Schlüssel je öffentlich adressierbarem Dokument. Bei der ersten erfolgreichen Veröffentlichung dauerhaft vergeben. Details in Abschnitt 4. |
| Revision, Datei und Anker | Bestehende Revisions-IDs, Datei-UUIDs, Speicherpfade und Section-IDs erhalten. Eine Revision bezeichnet einen konkreten Zustand. Eine Datei ist eine bestimmte Version eines logischen Mediums. |

Nutze für UUIDv7 eine auf der vorhandenen Laufzeit nachweislich unterstützte Standardfunktion oder eine etablierte Bibliothek. Kapsle die Erzeugung und teste Version, Eindeutigkeit und Wiederanlauf. Erzeuge für dieselbe importierte Quelle bei einem erneuten Lauf keine neue Identität. Sichere die Zuordnung vor den abhängigen Schritten dauerhaft. Übernimm sie beim verifizierten Wechsel aus der Probe nur für eindeutig identische Quellen. Halte zufällige Testdaten von der echten Übernahme getrennt. Die UUID bestimmt keine redaktionellen Zeitstempel.

In 0.3 verknüpft ein CHECK die Entwurfs-ID mit dem Textschlüssel. Alte Revisionen sind durch einen Trigger geschützt. Entwirf eine additive Übernahme, etwa mit einer neuen Identitätsrelation und geprüften Zuordnungen oder parallelen Kernrelationen. Neue fachliche Beziehungen referenzieren UUIDs. Erhalte die ursprünglichen Snapshots unverändert. Alte Formate werden auf Kopien gelesen. Alte Schutzmechanismen dürfen nicht für ein pauschales Umschreiben ausgehebelt werden.

### Revisionen, Referenzen und Medien

- Setze den benötigten Teil der vorgesehenen Relationen für Dokumente, Revisionen, `content_refs`, Releases, Mitgliedschaften, Ausgaben, Routen, Dateien, Aktivierungen und den aktiven Stand um. Dokumenttyp stabil halten. Beim Speichern die erwartete Entwurfsversion prüfen. Unbekannte Felder beim Öffnen, Export und Speichern verlustfrei erhalten. Unbekannte Pflichtinhalte vor einer inkompatiblen Veröffentlichung ablehnen.
- Sichere zusammengesetzte Fremdschlüssel mit passenden eindeutigen Zielschlüsseln. Typ, Eigentümer, Revision und Quellversion müssen zusammenpassen. Leite eine redundante Versionsnummer aus der Revision ab oder sichere die Kombination relational. Teste falsche Zuordnungen gegen das echte SQL-Schema.
- Erzeuge den rekonstruierbaren Verwendungsindex typisiert aus Entwürfen und den jeweiligen Revisionen. Erfasse Quelle, Version, Sprache, Fundstelle per JSON Pointer, Rolle, Ziel und optionalen Anker. Unaufgelöste Ziele dürfen im Entwurf als Diagnose bestehen. Vor Freigabe müssen alle erforderlichen Bezüge auflösbar sein.
- Ordne jeder bestehenden Datei zunächst ein eigenes logisches Medium mit UUIDv7 und Metadatenrevision zu. Behalte unveränderliche Datei-ID, Bytes, Hash, MIME, Maße, Speicherort und bisherigen Freigabezeitpunkt. Keine automatische Zusammenlegung nach Name oder Hash. Die Verwendung wählt eine konkrete Version. Das Paar aus Medium und Datei muss nachweislich zusammengehören.
- Protokolliere in `release_files` alle tatsächlich ausgelieferten Dateien je konsumierendem Dokument, Sprache und Rolle, einschließlich eingebetteter Inhalte, Vorschaubilder und Varianten. Die Werdegang-Timeline erbt eine Publikationsvorschau, sofern sie kein eigenes Medium hat. Ein Textlink allein erbt keine Datei. Frühere öffentliche Medien-URLs bleiben beim regulären Rollback erreichbar. Private Dateien bleiben privat. Eine explizite Sperre muss einem Rücksprung vorgehen.

## 4. Slugs, Pfade und Links

### Redaktionelle Regeln

Unterscheide Titel, Slug als einzelnes Segment, vollständigen Pfad je Sprache, Hauptposition im Seitenbaum und Menüeintrag. Versioniere die redaktionellen Werte und die Auswahl des Pfadmodus. Leite Breadcrumbs aus der Hauptposition ab. Ein Menü kann dieselbe Seite an mehreren Stellen zeigen und erzeugt keine Route.

1. Generiere pro Sprache aus dem Titel einen lesbaren Slug. Verwende Kleinbuchstaben, definierte Transliteration für ä, ö, ü und ß, einfache Bindestriche und keine leeren Segmente. Testwerte sind `Über mich → ueber-mich`, `Veröffentlichungen → veroeffentlichungen` und `Spatial Elements & Page Sections → spatial-elements-page-sections`. Melde ungültige oder leere Ergebnisse direkt am Feld.
2. Bis zur ersten Veröffentlichung folgt ein automatisch erzeugter Slug dem Titel. Eine manuelle Bearbeitung fixiert ihn in dieser Sprache, auch nach erneutem Öffnen. Ab der ersten Veröffentlichung bleibt er bei Titeländerungen stabil, auch nach einer Rücknahme. „Aus Titel generieren“ schlägt auf ausdrückliche Aktion einen neuen Wert vor. Zeige den resultierenden Pfad und mögliche Konflikte vor der Freigabe.
3. Unterstütze automatische Pfade aus Elternpfad und Slug sowie einen expliziten vollständigen Pfad relativ zur Sprache. Die Startseite allein darf den leeren Pfad haben. Bestehende Pfade exakt übernehmen. Im Blog ist `mein-beitrag` das Segment und `blog/mein-beitrag` der bisherige v1-Wert. Behalte das bestehende Blog-Routing in 0.4b funktionsfähig.
4. Bei einem Baumumzug veröffentlichter Inhalte ist „bisherige URL behalten“ vorausgewählt. Fixiere den bisherigen Pfad bei Bedarf als explizite Vorgabe. Bei bewusster Neuberechnung zeige alle betroffenen Nachfahren, Sprachpfade und eingehenden Links. Prüfe auch Änderungen des Eltern-Slugs. Kein stiller Pfadwechsel durch Menü, Breadcrumb oder Titel.
5. Prüfe nach Normalisierung die Eindeutigkeit, maximale Längen, reservierte Routen und Kollisionen mit technischen sowie speziellen Website-Routen. Berücksichtige `/go/`, Sprachen, API, Medien, Suche, Feed und Sitemap. Verhindere mehrdeutige Kodierungen, Pfadtraversierung und doppelte Sprachpräfixe. Verwende denselben URL-Builder für Ausgabe und Tests.

### Interne Links

Speichere fachliche Ziele unabhängig vom aktuellen Pfad. Beispiel für das neue redaktionelle Format mit optionalem Anker und optionalen, geordneten Query-Paaren.

```json
{
  "type": "internal",
  "targetId": "0198a6c2-7b41-70f3-8a12-9c4e6f812b30",
  "anchor": "restoration",
  "query": [["tag", "t3"], ["tag", "werkstatt"]]
}
```

- Überführe bisherige Formen wie `pageId/sectionId/query`, `target/anchor` sowie eindeutig erkennbare eigene URLs, Altpfade und Permalinks über geprüfte Adapter. Verarbeite lokale Fragmente, externe HTTP(S)-Ziele, `mailto:` und `tel:` getrennt. Unklare interne Ziele am Feld melden. Nutzertexte und bewusst gewählte Linktexte erhalten.
- Löse alle internen Ziele beim Vorbereiten des Releases anhand UUID, Sprache und aktivierbarer Revision auf. Berücksichtige verschachtelte Grids, Karten, Aktionen, Inline-Links und Timeline-Ereignisse. Anker sind stabile IDs. Frühere Ankernamen bei notwendigen Änderungen als HTML-Ziele am selben Abschnitt erhalten. Normale gegenseitige Links zulassen, zyklische Einbettungen und Elternketten ablehnen.
- Berechne zunächst die Ausgaben des gesamten Releases neu, auch bei unveränderten Quellen. Liefere den Renderern direkt kanonische `href`-Werte samt Query und Fragment. **Ein aktueller interner Link muss ohne Redirect funktionieren.** Keine Einzelabfragen je Link oder Section. Allein eine Neuprojektion erzeugt keine neue redaktionelle Revision.
- Halte bis zum Seitenimport die Ziele der dateibasierten Seiten, technischen Routen und Projekte in einem geprüften, versionierten Übergangskatalog fest. Beziehe `projectIds`, `teaserFrom` und die tatsächliche Quelle von Video und Poster ein. Die spätere Übernahme verwendet dieselben Identitäten. Keine Laufzeitabhängigkeit von einem Entwickler-Dateipfad.

### Permalinks und historische Adressen

Einheitliche Teilen-Adresse für jeden öffentlich adressierbaren Inhalt ist `/go/<publicKey>`, zum Beispiel `/go/K7mX2pQ9`. Der kurze Schlüssel ist sprachneutral, URL-tauglich, unabhängig von Titel, Typ, UUID und Hierarchie. Verwende einen etablierten Zufallsgenerator, eine eindeutige Datenbankregel und kontrollierte Wiederholung bei Kollisionen. Lege eine eindeutige Regel für Groß- und Kleinschreibung fest. Der Schlüssel ist kein Berechtigungsnachweis.

- Reserviere den Schlüssel bei der ersten erfolgreichen Aktivierung dauerhaft. Bereite ihn bei Bedarf zuvor privat für die Ausgabe vor. Ein verworfener Kandidat erzeugt keinen öffentlichen Anspruch. Bei konkurrierenden Reservierungen niemals einen versiegelten Kandidaten nachträglich verändern. Bereits veröffentlichte Beiträge erhalten ihren Schlüssel bei der Übernahme.
- `release_routes` enthält je Release und Sprache die aktuelle kanonische Route je routenfähigem Dokument. Ein dauerhaftes Register wie `route_claims(namespace, path, document_id)` reserviert alle jemals veröffentlichten Sprachpfade und bisherigen neutralen URLs für ihre ursprüngliche UUID. Ein eindeutiger Schlüssel auf Namensraum und normalisiertem Pfad verhindert Wiedervergabe. Verwende für `go` genau eine maßgebliche Zuordnung, etwa dasselbe Register mit zusätzlicher Eindeutigkeit pro Dokument. Vermeide doppelte Pflege.
- Übernimm nachweisbare frühere URLs aus Veröffentlichungen, den bisherigen Teilen-Links und `previousSlugs`. Unterscheide `de`, `en` und `neutral`. Sprachlose Bestandslinks bleiben gültig. Reserviere künftige sprachlose Varianten nicht pauschal. Melde Mehrdeutigkeiten mit ihren Quellen. Löse historische Adressen über die ID direkt zur aktuellen Route auf. Keine Pfadketten und keine stillen Neuzuweisungen.
- Rücksprünge lassen das Register bestehen. Jüngere URLs führen zur Route des wieder aktiven Dokuments. Ein fehlendes, zurückgezogenes oder nie veröffentlichtes Ziel liefert 404, eine bewusst endgültige Stilllegung optional 410. Eine erneute Freigabe derselben UUID reaktiviert ihre Adressen. Entwürfe dürfen durch die Auflösung nie sichtbar werden.
- Die Studio-API liefert einen `sharePath` und eine gebündelte Routenauflösung mit klaren Ergebnissen für Seite, Weiterleitung und fehlendes Ziel. Erhalte die v1-Antworten kompatibel. Nutze bei Bedarf eine separate additive Projektion. Die lokale Testwebsite verwendet für Teilen und Kopieren die eigene öffentliche Origin und den gelieferten Pfad. Ersetze die Ableitung aus `content.slugs.de` im Blog der Testkopie. Kanonische Links, Sprachwechsel, Suche, RSS und Sitemap verwenden weiterhin die lokalisierten Hauptadressen.
- Explizites `/de/` oder `/en/` gewinnt. Bei neutralen Aufrufen gilt gespeicherte Sprachwahl vor Browsersprache, sonst Englisch. Berücksichtige die bisherige lokale Präferenz und speichere eine bewusste Sprachwahl zusätzlich serverlesbar. Für GET und HEAD bei neutralen sowie reversiblen Altadressen direkt 307 zum Endziel mit `Cache-Control: private, no-store` und passendem `Vary`. Übernimm die Query einschließlich mehrfacher Werte. Sende kein eigenes Fragment im Redirect. Der Browser behält dann den ursprünglichen Anker. Vermeide zweite Navigationen durch clientseitige Sprachkorrektur. Bisherige Sprachautomatik übergangsweise kompatibel halten und bewusste Vertragsänderungen gesondert testen.

## 5. Freigabe, Vorschau und Rücksprung

1. **Auswählen.** Übernimm den aktiven Stand und lege nur die bewusst ausgewählten Entwurfsversionen darüber. Nimm explizite Rücknahmen heraus. Veröffentliche DE und EN gemeinsam. Einzel- und Sammelfreigabe verwenden denselben Pfad. Künftige Beitragsdaten weiter ablehnen. Nach Fälligkeit braucht es eine bewusste Freigabe.
2. **Vorbereiten.** Prüfe Formate, Zieltypen, vollständige Sprachfassungen, Anker, Abhängigkeiten, Routen, Medien, Rechte und Hashes. Fixiere pro Dokument genau eine Revision. Bereite Dateien privat und unveränderlich vor. Erzeuge Ausgaben, Suchtext und Routen aus derselben Auswahl. Binde `base_generation`, gewählte Entwurfsversionen, Katalogstand, Resolver-Version und Prüfsumme an den Kandidaten.
3. **Versiegeln.** Schütze den Kandidaten einschließlich Mitglieder, Routen, Ausgaben und Dateizuordnungen auf Datenbankebene gegen nachträgliches Ergänzen, Ändern und Löschen. Ein unvollständiges Release ist nicht aktivierbar. Geschützte Vorschau nur mit Eigentümersitzung und kurzlebigem Bezug auf genau diesen Stand. Der serverseitige Delivery-Schlüssel kann keine Vorschau auswählen.
4. **Aktivieren.** Sperre und prüfe in einer kurzen Transaktion die relevanten Versionen, den aktiven Stand und die Reservierungen. Vergleiche die aktuelle Generation mit der **am versiegelten Kandidaten gespeicherten** Basis. Eine vom Client neu gelesene Zahl darf sie nicht ersetzen. Bei Konflikt neu vorbereiten und Änderungen zeigen. Reservierungen, Dateisichtbarkeit, Aktivierungsprotokoll und Zeiger auf die nächste Generation werden gemeinsam wirksam oder gar nicht.
5. **Ausliefern.** Eine Anfrage sieht einen konsistenten Stand. Keine Mischung mehrerer Releases in Seite, Menü, Medien und abgeleiteten Daten. Caches nach Release trennen. Erhalte Eigentümerzugang, getrennte Rollen, Leseschlüssel, Methodenprüfung und private Pfade. Öffentlich nur typisierte, freigegebene Felder und zulässige Medien ausgeben.
6. **Zurückgehen.** Prüfe ein bereits freigegebenes Release auf Kompatibilität, Vollständigkeit und Dateisperren. Aktiviere es über eine eigene bewusste Operation mit Prüfung des erwarteten aktuellen Stands. Auch A → B → A erhöht die Generation. Alte Kandidaten bleiben ungültig. Entwürfe, bisherige Veröffentlichungen und Adresshistorie bleiben erhalten.

## 6. 0.3 sicher übernehmen

Halte dich an die Reihenfolge aus `docs/0.4/Migration.md` mit der geänderten Identitätsentscheidung. Verwende neue versionierte Migrationen ab 004. Lasse 001–003 unverändert. Trenne Schemaerweiterung, Datenübernahme, Validierung und Umschaltung. Der bisherige Migrationsläufer darf diese Kontrollpunkte nicht versehentlich überspringen.

- **Prüfmodus ohne Änderungen.** Erfasse pro Quelle Schlüssel, Prüfsummen, Typ, Version, Status, Zuordnung und Abweichungen. Nutze den tatsächlichen 0.3-Datenbestand. Kein erneuter Import der Blogquellen aus der Website. Bewahre `blog_imports`, Herkunft, Konten, Rechte, Entwürfe, unbekannte Felder, alte Revisionen, Zeitstempel und Medien. Ungewisse Zuordnungen konkret melden.
- **Übernahme.** Baue das erste Release ausschließlich aus den veröffentlichten `published_documents.revision_id` und ihren erforderlichen Abhängigkeiten. Prüfe, dass beide Sprachzeilen zum selben Dokument und derselben Revision gehören. Niemals einen neueren Entwurf als Ersatz verwenden. Keine fehlenden Zwischenrevisionen erfinden. Bewahre die bisherigen öffentlichen Projektionen und vergleiche sie mit der Neuberechnung.
- **Kompatibilität.** Prüfe `parseDraft`, `resolvePost`, Import, Editor, `delivery_posts`, `delivery_images` und `/api/v1`. Bestehende Pfade, Artikelreihenfolge einschließlich Gleichstand, GUIDs wie `bergjohann.com:de:blog-birka-beta`, `isPermaLink`, `pubDate`, `updatedAt`, `lastmod`, Suchtexte, Tags und Medien-URLs erhalten. Falls ein historischer Wert nur in der damaligen Projektion vorliegt, dauerhaft übernehmen. Eine reine Neuberechnung darf ihn auch bei der nächsten Freigabe nicht verfälschen.
- **Wiederanlauf.** Nutze dauerhafte Quellzuordnungen und eine eindeutige Importkennung. Gleiche Quelle und gleicher Hash verwenden bereits geprüfte Ergebnisse wieder. Bei unerwartet verändertem Stand gezielt neu planen. Simuliere Abbrüche nach der Medienzuordnung, nach der Mitgliedschaft und vor dem Commit. Wiederhole die Übernahme zweimal. Vergleiche Identitäten, Versionen, Reservierungen, Aktivierungen und Dateisichtbarkeit.
- **Lokaler Wechsel.** Führe erst die Prüfungen aus Abschnitt 8 auf den Kopien durch. Sichere anschließend den aktuellen Arbeitsbestand erneut, erfasse zwischenzeitliche Änderungen, pausiere Schreibzugriffe kurz und wiederhole Übernahme und Vergleich für den letzten Stand. Schalte nur auf eine verifizierte neue lokale Instanz um. Prüfe Redaktion und Auslieferung vor Wiederaufnahme. Erhalte die 0.3-Kopie. Ein Fehler vor der Aktivierung lässt den bisherigen Lesepfad intakt. Bei einem technischen Rückfall nach dem Wechsel sichere zuerst alle neueren Änderungen und öffne die Redaktion erst auf einer vollständig wiederhergestellten Instanz. Bei einer offenen integritätsrelevanten Abweichung bleibt 0.3 aktiv. Arbeite alle unabhängig lösbaren Punkte weiter ab.

## 7. Bedienung und Grenzen

Erhalte den vorhandenen dreispaltigen Blogeditor inklusive Vorschau, Bilder, JSON-Bearbeitung, Import, Export und Versionskonflikten. Ergänze dort die DE/EN-Slugfelder mit automatischer Erzeugung, manueller Korrektur, „Aus Titel generieren“, Pfadvorschau und verständlichen Fehlern. Zeige den dauerhaften Link nach Veröffentlichung zum Kopieren an. Ein interner Verweis muss sich im Blog mindestens über die bestehende strukturierte Eingabe oder den validierten Import anlegen, bearbeiten und verlustfrei wieder öffnen lassen.

Die Seiten-, Menü-, Medien- und Szenenbeispiele nutzen dieselben produktiven Kernmodule und echte Datenbankprüfungen. Beschränke die UI auf den Blog und die zur Abnahme nötigen Funktionen. Die zentrale Mediathek kommt in 0.5, der visuelle Seitenbaum und die komfortable Linkauswahl in 0.6. Kein kompletter Seitenimport, kein neuer 3D-Editor, kein zusätzlicher Dienst.

## 8. Verbindliche Abnahme

Überführe die vier Fälle aus `lab/0.4a/` in automatisierte Regressionstests der echten Kernmodule. Belege die folgenden Fälle getrennt. Reine Testdoppel reichen für relationale Integrität, konkurrierende Transaktionen oder HTTP-Verhalten nicht aus.

| Nr. | Versuch | Erwartetes Ergebnis |
| --- | --- | --- |
| 01 | Leere Installation und Übernahme aus 0.3, Abbrüche und Wiederanläufe | Vollständige Zuordnung, UUIDv7 einmal pro Dokument, keine zusätzlichen Revisionen, Aktivierungen, Schlüssel oder freigegebenen Dateien. |
| 02 | Beitrag A besitzt einen neueren Entwurf und historische Zeiten. Nur B wird neu veröffentlicht. | A bleibt mit der freigegebenen Revision sichtbar. Entwurf, Zeiten, RSS-GUID, Reihenfolge bei Datumsgleichheit und Sitemap bleiben korrekt. |
| 03 | Gemeinsames Bild in Titel, Vergleich und zweiter Seite, Hell/Dunkel | Austausch nur einer Verwendung funktioniert. Falsches Medium-Datei-Paar wird abgelehnt. Alte Freigabe und übrige Verwendungen bleiben identisch. |
| 04 | Werdegang → iX-Artikel „Sprung nach vorn“ im Text und als Timeline-Aktion | Beide Fundstellen für `publication-ix-2013-08-leap-motion` separat gefunden. Eigene Vorschau hat Vorrang. Geerbte Vorschau zählt für beide Seiten. Umordnen im Grid funktioniert. Entfernen meldet beide Stellen. |
| 05 | Zweisprachige Unterseite und Menü gemeinsam aktivieren, danach umsortieren | Startseite mit leerem Pfad, eigenständige Menüs, unveränderte URLs beim normalen Umzug und bewusste Änderung mit Vorschau aller Nachfahren nachgewiesen. |
| 06 | VW T3 auf Schreibtisch und in Werkstatt | Lokale Platzierung ändert nur eine Szene. Gemeinsame Ressourcenänderung erreicht beide. Unvollständige Gruppe blockiert. Rücksprung stellt den früheren Stand her. |
| 07 | Titel ändern, Slug pro Sprache fixieren, speichern, erneut öffnen und bewusst zweimal ändern | Keine automatische Änderung veröffentlichter Pfade. Aktuelle interne Links liefern mit deaktivierter Redirect-Verfolgung direkt 200. Alte Pfade und Teilen-Link führen jeweils mit einem Redirect zum aktuellen Ziel. |
| 08 | Zwischenpfad einer anderen UUID geben, Schlüsselkonflikt provozieren, anschließend Rollback und Rücknahme | Falsche Zuordnung ausgeschlossen. Frühere Schlüssel bleiben reserviert. Jüngere URLs finden den älteren aktiven Stand, fehlende Ziele bleiben unsichtbar. |
| 09 | `/blog/b-different-games-birka-bieber`, neue Teilen-URL, explizite Sprache, Cookie, Browserpräferenz, wiederholte Query und Fragment | DE/EN, GET und HEAD, Ziel, Cache-Header und tatsächlicher Ankersprung stimmen. Keine Redirect-Kette. Unterschiedliche Eigentümer von `/de/boot` und `/en/boot` erzeugen keine mehrdeutige Zuordnung für `/boot`. |
| 10 | Zwei Kandidaten auf Basis 1. A entfernt einen Menüpunkt. B wird nachträglich Generation 2 mitgegeben. Außerdem A → B → A prüfen. | Der veraltete Kandidat scheitert in beiden Fällen. Keine verlorene Menüänderung. Abbruch vor Commit lässt Zeiger, Routen und Mediensichtbarkeit unverändert. |
| 11 | Falscher Typ, fremde Revision, falsche Quellversion, fehlende Datei, Änderung eines versiegelten Kindes, unzulässiger Vorschauzugriff | Datenbank oder Freigabe lehnen den Vorgang ab. Keine partielle Sichtbarkeit. Leserrolle sieht keine Rohdaten. Vor und nach einem zukünftigen Datum bleibt der Beitrag bis zur manuellen Freigabe privat. |
| 12 | Gebaute Testwebsite mit laufendem Studio und unabhängigem HTTP-Client | Neuen Beitrag mit Bild veröffentlichen, Entwurf ändern, erneut freigeben, zurückspringen. Ohne Neubau oder Neustart je Schritt Startteaser, Blog, Detail, Projektvideo, Empfehlungen, Bilder, Sprachwechsel, Suche, RSS und Sitemap prüfen. |
| 13 | Technischer Rückfall auf 0.3 | Den jüngeren Stand separat sichern. Passenden Code, Datenbank, Medien und Testwebsite in eigenem Ziel wiederherstellen und mit der Referenz vergleichen. Änderungen nach dem Wechsel bleiben gesichert. |

Prüfe außerdem Teaser ohne Sections, `view=search`, Detail mit MIME, Bildbytes, fehlende und falsche Leseschlüssel, verbotene Methoden, ungültige Sprachen und 404. Vergleiche geparste Feeds, Sitemap-Mengen, relevante Suchtreffer und Rangfolge. Dokumentiere beabsichtigte Änderungen wie den neuen Teilen-Link einzeln. Schwäche alte Tests nicht pauschal ab.

Verwende die vorhandenen Projektbefehle nach Prüfung ihrer Zielkonfiguration. Dazu zählen `npm run check`, `npm run build`, `npm test`, `npm run test:migration`, `npm run test:integration`, `npm run verify:blog` sowie die passenden Tests der Website-Kopie. Ergänze reproduzierbare Befehle für die neuen Prüfungen. Führe sie mit den benötigten lokalen Parametern tatsächlich aus.

## 9. GitHub-Sicherung und Übergabe

- Erstelle sinnvolle Commits für Ausgangsprüfung und Isolation, Kern und Datenbank, Links und Routen, Release und Übernahme sowie Integration und Abnahme. Dokumentiere die Entscheidungen, das korrigierte Datenmodell mit Diagramm, die Zuordnung alter IDs, API-Verträge, Migrations- und Rückfallbefehle sowie den aktualisierten Entwicklungsplan im Studio-Repo. Kennzeichne historische Unterlagen als solche.
- Prüfe vor jedem Push die Installation, passende Tests, Remote-Ziele, automatische Deployments sowie alle neu erreichbaren Commits, Dateien und Metadaten. Das Repository ist öffentlich. Nutze synthetische Fixtures. Keine Zugangsdaten, privaten Protokolle, lokalen Rechnerpfade, Originalinhalte, Entwürfe, Medien, Sicherungen oder Website-Patches hochladen.
- **Pushe geprüfte Zwischenstände und den Abschlussstand tatsächlich** auf den Studio-Arbeitsbranch mit explizitem Ziel und Upstream. Auch vor einem unvermeidbaren Stopp einen sicheren Zwischenstand sichern. Kein Force-Push, keine pauschalen Tags oder Branches und keine private Archivhistorie. Vergleiche nach jedem Push den lokalen Commit mit `git ls-remote --exit-code <remote> refs/heads/<branch>`. Prüfe den gesicherten Stand abschließend in einem frischen, separaten Checkout.
- Halte bei fehlendem Zugriff oder ungeklärten Funden die lokale Arbeit sicher fest. Melde die konkrete Lücke ohne vertrauliche Werte. Ein lokaler Commit allein gilt nicht als GitHub-Sicherung.

**Abschlussbericht an mich**

1. Was läuft jetzt lokal, welcher Datenstand und welche Generation sind aktiv, welche Abweichungen bleiben?
2. Welche Anzahlen und Prüfergebnisse ergeben sich vor und nach der Migration? Welche tatsächlichen Tests, Wiederanläufe und beiden Rückwege sind belegt?
3. Wie starte ich Studio und Testwebsite, teste einen Blogbeitrag mit Slugwechsel und Permalink und gehe bei Bedarf zurück?
4. Welcher Studio-Branch und Commit sind remote verifiziert? Verlinke Commit, Schema, Migrationsanleitung, Tests und Plan. Nenne den getrennten lokalen Stand der Testwebsite und den Sicherungsstatus von Datenbank und Medien ohne Geheimnisse.
5. Bestätige den unveränderten Zustand der Original-Repositories und kennzeichne jede ausgelassene Prüfung. Beende die Arbeit hier. 0.5 folgt als eigener Auftrag.
