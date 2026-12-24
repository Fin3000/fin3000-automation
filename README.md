# Fin3000.com – Rechnungen und Buchhaltung mit n8n und Make automatisieren

Rechnungen vorbereiten, Belege einsammeln und offene Posten im Blick behalten. [Fin3000.com](https://fin3000.com/) ist die AI-First-Buchhaltungslösung aus Deutschland für Selbstständige und Unternehmen jeder Größe.

## Was kann ich mit n8n in meiner Buchhaltung automatisieren?

Die Fin3000-Node bietet zwölf Aktionen. Du kannst denselben Zugang zur [Fin3000 REST-API](https://fin3000.com/dev/rest-api/) in mehreren Workflows verwenden.

| Aufgabe | So funktioniert es |
|---|---|
| [Rechnungen schreiben](https://fin3000.com/rechnungen/) | Kunden suchen, Auftragspositionen übernehmen und den Rechnungsentwurf prüfen. Bei 100 € netto und 19 % Umsatzsteuer siehst du vor dem Speichern 119 € brutto. Die Rechnung stellst du in Fin3000 aus. |
| [Belege automatisch einsammeln](https://fin3000.com/belegerfassung/) | Wähle Gmail, Outlook oder Google Drive als Quelle in n8n und lade den Anhang oder die Datei herunter. Fin3000 übernimmt die Datei. Über die Stapel-ID fragst du den Bearbeitungsstand ab. |
| Kundendaten pflegen | Kunden suchen, einzelne Datensätze lesen, neue Kunden anlegen oder gezielt die gewünschten Felder ändern. |
| Offene Posten prüfen | Überfällige Kundenrechnungen je Firma abrufen und offene Lieferantenrechnungen für das gesamte Konto ansehen. |
| [Bankumsätze ohne Beleg finden](https://fin3000.com/banking/) | Firma und Zeitraum wählen und nach Umsätzen ohne verknüpftes Dokument filtern. |
| [Buchungen mit DATEV-Konten vorbereiten](https://fin3000.com/buchhaltung/) | Den Buchungskontext eines Umsatzes abrufen und einen Kontovorschlag zur Prüfung öffnen. Du entscheidest in Fin3000, ob gebucht wird. |

### Zwei Beispiele für den Einstieg

- [Überfällige Rechnungen abrufen](n8n-nodes-fin3000/examples/open-items.json) liest die erste Ergebnisseite. Bei weiteren Treffern verwendest du `nextCursor`. Der Workflow verschickt keine Mahnungen.
- [Beleg hochladen und Status prüfen](n8n-nodes-fin3000/examples/receipt.json) überträgt eine XML-Testdatei. Nutze eine Testfirma, da der Upload vorhandene Automatisierungen auslösen kann.

### Fin3000 mit n8n verbinden

1. In einer selbst gehosteten n8n-Instanz unter **Settings → Community nodes** nach `@fin3000/n8n-nodes-fin3000` suchen. Installiere die Node ab Version `0.1.0`. Solange npm nur `0.0.0-stage` zeigt, steht die erste Veröffentlichung noch aus.
2. In Fin3000 einen [API-Schlüssel mit passenden Rechten anlegen](https://fin3000.com/hilfe/api-und-webhooks-einrichten/). In n8n unter **Credentials → Fin3000 API** nur den Schlüssel eintragen.
3. Einen manuellen Start und danach **Fin3000 → Search customers** hinzufügen. Firma auswählen und mit einer Kundensuche beginnen. Bei Änderungen zeigt **Preview** die Vorschau. **Apply** speichert. Als **Request Reference** pro Auftrag eine feste Quell-ID verwenden.

[Alle zwölf Aktionen, benötigte Rechte und Installationsanleitung auf Englisch](n8n-nodes-fin3000/README.md)

## Eigenständige Workflows

Du möchtest deine [Buchhaltung von einem KI-Agenten erledigen lassen](https://fin3000.com/ki-assistent/)? Verbinde ihn über MCP mit Fin3000. Die folgenden Vorlagen verwenden die REST-API.

| Aufgabe | Vorlage | Ergebnis |
|---|---|---|
| Überfällige Kundenrechnungen abrufen | [n8n-Workflow](fin3000-n8n.json) · [Direktdownload](https://raw.githubusercontent.com/Fin3000/fin3000-automation/main/fin3000-n8n.json) | Erste Seite mit bis zu 50 Forderungen |
| Eine Auftragsbestätigung übernehmen | [n8n-Workflow](fin3000-crm-n8n.json) · [Direktdownload](https://raw.githubusercontent.com/Fin3000/fin3000-automation/main/fin3000-crm-n8n.json) | Vorschau oder ein Rechnungsentwurf ohne Ausstellung und Versand |
| Überfällige Kundenrechnungen in Make abrufen | [Bausteine für den Make-Editor](make/) | Beispiel für eine private Custom App. Praxistest in Make steht aus. |

Beide n8n-Vorlagen werden manuell gestartet. Sie verwenden die Fin3000-REST-API mit einem eigenen Schlüssel. Trage Zugangsdaten ausschließlich in der geschützten Verbindung deiner Plattform ein.

## Überfällige Kundenrechnungen einer Firma

Eine manuell gestartete Abfrage liefert die ersten 50 überfälligen Forderungen zum heutigen Stichtag. Sie erstellt keine Mahnungen und verschickt keine Nachrichten. Für n8n ist die JSON-Datei direkt importierbar. Der Make-Ordner enthält die Bestandteile für den Custom-App-Editor.

## Vor dem Verbinden für die Abfrage offener Posten

In [Webhooks und API](https://fin3000.com/hilfe/api-und-webhooks-einrichten/) braucht der verwendete Schlüssel **Leserechte für Zahlungen samt den dort ausgewiesenen Abhängigkeiten über alle Firmen**. Prüfe den vollständigen Umfang in Fin3000. Die Firmen-ID filtert das Ergebnis dieser Abfrage. Wer den Schlüssel besitzt, kann auch die anderen freigegebenen Firmen und Daten abfragen. Falls der Zugriff auf eine einzelne Firma beschränkt bleiben soll, nutze die offenen Posten in Fin3000. Erweitere keine Rechte automatisch.

Verwende eine eigene Verbindung ohne Schreibrechte. Speichere den Schlüssel nur im geschützten Zugangsdatenfeld der jeweiligen Plattform. Gib ihn weder in eine URL noch in den Auftrag, einen Chat oder eine exportierte Datei ein. Das Konto bei Make oder die n8n-Instanz verarbeitet die zurückgelieferten Kundendaten. Prüfe vorab, wer Zugriff auf Ausführungsprotokolle und Ergebnisse hat.

Pfad zur Firmen-ID in einem REST-Client mit derselben Bearer-Verbindung

```text
GET https://api.fin3000.com/api/v1/integrations/connection/
  businessUnits
    └─ Eintrag mit dem passenden Namen
         └─ id  →  Firmen-ID (businessUnitId)
```

Prüfe den Namen der Firma und kopiere ihre UUID. Bei ähnlich benannten Firmen vergleiche die ID mit den eigenen Stammdaten. Für diese Abfrage muss die ID im JSON-Objekt stehen. Der Header `X-Business-Unit` schränkt die Berechtigung ein und führt hier zur Ablehnung.

## n8n für offene Posten mit fin3000-n8n.json

1. Lege in n8n einen neuen Workflow an und importiere `fin3000-n8n.json` über **Import JSON** bzw. **Import from File**. Der Workflow hat nur einen manuellen Start.
2. Ersetze in **Firmen-ID eintragen** den Platzhalter durch die Firmen-UUID.
3. Wähle im Schritt **Überfällige Forderungen · erste 50** die Zugangsdaten vom Typ **Bearer Auth**. Hinterlege dort nur den Schlüssel, ohne das Wort Bearer. Prüfe die Zieladresse unten.
4. Starte den **gesamten Workflow**. Bei einer fehlenden oder falsch formatierten UUID bricht er vor der Abfrage ab. Ob die Firma zu deinem Konto gehört, prüft Fin3000 beim Abruf. Öffne bei Erfolg die Ausgabe des letzten HTTP-Schritts. Prüfe die Firma und die Anzahl der Ergebnisse.

```text
Manueller Start → Firmen-ID → gültig? ── ja → Forderungen
                                  └─ nein → Hinweis und Stopp
```

## Make

Erstelle im Make Developer Hub eine eigene Custom App. Füge die folgenden Dateien in die jeweiligen Editorfelder ein. Der Ordner ist kein Szenario-Blueprint. Die Basiskonfiguration und der Verbindungstest sind auf die Fin3000-API festgelegt.

| Im Editor | Datei im Ordner make |
|---|---|
| Base | base.json |
| Neue Basic-Verbindung → Parameters | connection-parameters.json |
| Dieselbe Verbindung → Communication | connection-communication.json |
| Neues Action-Modul „Überfällige Kundenrechnungen (erste 50)“ → Mappable parameters | module-parameters.json |
| Dasselbe Modul → Communication | module-communication.json |
| Dasselbe Modul → Interface | module-interface.json |

Ordne dem Modul die oben angelegte Verbindung zu. Speichere die App für den internen Test. In einem leeren Szenario füge das Modul hinzu. Erstelle die Verbindung mit dem Schlüssel ohne Bearer-Präfix. Trage unter **Business unit ID** die UUID als festen Wert ein. Teste mit **Run once**, belasse den Zeitplan deaktiviert und prüfe das Ausgabebündel. Der Verbindungstest prüft die Anmeldung. Ob die Rechte für die Abfrage reichen, zeigt erst das Modul.

## Ergebnis prüfen

Beide Varianten rufen `POST https://api.fin3000.com/api/v1/integrations/operations/list-open-items/` mit `side=receivable` und `overdueOnly=true` auf. Die Abfrage liest Daten. Ein möglicher gekürzter Ergebnisausschnitt mit erfundenen Testwerten folgt.

```json
{
  "asOf": "2026-03-01",
  "businessUnitsIncluded": ["Musterbüro"],
  "scopeApplied": "owner",
  "countReturned": 1,
  "countTotal": 1,
  "truncated": false,
  "nextCursor": null,
  "results": [
    {"documentNumber": "A-1", "openAmount": {"amount": "100.00", "currency": "EUR"}}
  ]
}
```

Vergleiche Stichtag, Firmenname, Rechnungsnummer, offenen Betrag und Gesamtzahl mit den offenen Posten in Fin3000. `scopeApplied` gibt den Zugriffsbereich wieder. Für die Ergebnisliste ist `businessUnitsIncluded` maßgeblich. Bei Unstimmigkeiten keine Daten weitergeben.

- **Leer** bedeutet HTTP 200 mit `countTotal=0`.
- **Teilmenge** liegt vor, wenn `truncated=true` oder die Gesamtzahl größer als `countReturned` ist. Die Vorlagen laden keine Folgeseiten. In der App siehst du die ganze Liste. In einem eigenen Ablauf kannst du bei vorhandenem `nextCursor` mit demselben Stichtag und Filter die nächste Seite über `cursor` holen. Die erste Seite eignet sich dann nicht zum Summieren.
- **Ungültige Firma oder 400/404**. Prüfe die UUID über die oben genannte Verbindung. Entferne den Filter nicht.
- **401**. Prüfe Ablauf und Widerruf des Schlüssels und aktualisiere die Zugangsdaten im Host.
- **403**. Prüfe Funktion, Lesebereich, Firmenumfang und einen versehentlich gesetzten Firmenheader. Bei unpassenden Rechten nutze Fin3000 direkt.
- **429**. Warte die angegebene Frist ab. Starte den Workflow anschließend einmal.

Für die Rücknahme entferne Workflow oder Szenario. Lösche die eigens dafür angelegte Verbindung und widerrufe den zugehörigen Schlüssel in Fin3000. Prüfe die Aufbewahrung bereits erzeugter Ausführungsdaten im Host.

[Fin3000 REST-API](https://fin3000.com/dev/rest-api/) · [n8n-Import](https://docs.n8n.io/workflows/export-import/) · [Make-Verbindungen](https://developers.make.com/custom-apps-documentation/app-components/connections/basic-connection)

## n8n für Rechnungsentwürfe aus dem CRM

Die zweite Vorlage `fin3000-crm-n8n.json` verarbeitet eine bestehende **Fin3000-Auftragsbestätigung**. Ein CRM kann deren ID zusammen mit der ID des Auftrags speichern. Eine fremde Auftragsnummer allein reicht nicht. Die Vorschau arbeitet mit dem aktuellen Stand der Quelle und reserviert diesen Stand nicht.

1. Aktiviere Verkauf sowie Webhooks und API. Verwende für diese Vorlage einen eigenen, möglichst auf die Firma begrenzten API-Schlüssel. Benötigt werden Verkauf schreiben sowie Kunden, Konten und Organisation lesen. Die Berechtigungen der Vorlage für offene Posten bleiben unverändert.
2. Importiere die Datei in n8n und wähle im Schritt „Prepare invoice draft“ ein Bearer-Auth-Credential für diesen Schlüssel. Trage unter „Enter order and request IDs“ die UUID der Auftragsbestätigung in `sourceDocumentId` und eine neue UUID in `requestId` ein.
3. Lass `saveDraft` ausgeschaltet. Starte manuell und prüfe Firma, Empfänger, Positionen und Summe der Vorschau. Die Bestellung kann sich zwischen zwei Aufrufen ändern.
4. Zum Speichern setze bewusst `saveDraft` auf „true“ und vergib eine neue `requestId`. Nach einem Verbindungsabbruch denselben Auftrag mit unveränderten Werten und derselben ID wiederholen. Prüfe den gespeicherten Entwurf im Verkauf und schalte `saveDraft` danach wieder aus. Ausstellung und Versand bleiben getrennt.

Die Vorlage verschickt keine Nachrichten. Bei falscher Firma, unzulässigem Quellbeleg oder fehlenden Rechten die Eingabe oder die gewählte Verbindung prüfen. Weder Schlüssel noch echte Kundendaten in der Workflow-Datei speichern.
