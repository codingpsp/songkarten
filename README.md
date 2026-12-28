# Songkarten

Das Musikquiz fürs Handy: hinhören, einordnen, aufdecken. Bis zur Auflösung bleiben Titel und Band geheim.

- **Zusammen spielen:** Eine Person startet das Spiel, bis zu neun weitere kommen per Code, Link oder QR-Code dazu. Die Musik läuft auf dem Handy, das das Spiel gestartet hat.
- **Mit gedruckten Karten:** QR-Code scannen und hören. Das klappt mit jedem Code, der zu einem Song auf Spotify führt.

## Installieren

1. Die Seite auf dem Handy öffnen.
2. **Android (Chrome):** auf „App installieren“ tippen. **iPhone (Safari):** Teilen, dann „Zum Home-Bildschirm“.

## So wird gespielt

1. Alle beginnen mit einer offenen Karte und zwei Chips.
2. Wer dran ist, hört einen Song und wählt eine Stelle im eigenen Zeitstrahl.
3. Die anderen sagen „Passt“ oder legen für einen Chip Einspruch ein und wählen eine andere Stelle.
4. Passt das Jahr, bleibt die Karte. Wenn nicht, geht sie an den ersten richtigen Einspruch.
5. Für einen Chip lässt sich der eigene Song überspringen. Einen Chip dazu gibt es für Titel und Band, wenn man beides vor dem Aufdecken nennt.
6. Es gewinnt, wer zuerst 5, 10 oder 15 Karten hat.

## Ganze Songs statt 30 Sekunden

Ohne Anmeldung spielt Spotify Hörproben. Mit Spotify Premium laufen die Songs in voller Länge. Dafür richtet eine Person einmal eine eigene App bei Spotify ein:

1. [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) öffnen und „Create app“ wählen.
2. Bei „Redirect URIs“ genau die Adresse dieser Seite eintragen, mit `/` am Ende.
3. „Web API“ und „Web Playback SDK“ auswählen und speichern.
4. Unter „User Management“ alle hinzufügen, die Spiele starten wollen.
5. Die Client-ID in `config.js` eintragen. Einzelne können in der App unter „Ganze Songs“ auch eine eigene verwenden.

## Selbst hosten

Es gibt keinen Bauschritt, alle Dateien liegen fertig im Hauptordner. Auf GitHub: *Settings → Pages → Deploy from a branch → main / (root)*. Bei Änderungen die Nummer in `SPEICHER` in `sw.js` erhöhen.

| Datei | Aufgabe |
|---|---|
| `runde.js` | Spielregeln |
| `player.js`, `konto.js` | Musik und Anmeldung bei Spotify |
| `netz.js` | Verbindung zwischen den Handys |
| `scan.js` | Kamera und QR-Codes |
| `app.js`, `style.css` | Oberfläche |
| `daten/karten.json` | Songs: Band, Titel, Jahr, Spotify-ID, Festivaljahr, Bühne |

## Datenschutz

Kamerabilder werden nur auf dem Gerät ausgewertet. Die Handys in einem Spiel verbinden sich direkt miteinander. Der kostenlose Dienst [PeerJS](https://peerjs.com) hilft ihnen, sich zu finden, und leitet Daten nur weiter, wenn keine direkte Verbindung klappt. Musik kommt von Spotify, dafür gilt die Datenschutzerklärung von Spotify.

## Fremde Bausteine

- [jsQR](https://github.com/cozmo/jsQR), Apache-Lizenz 2.0
- [PeerJS](https://github.com/peers/peerjs), MIT-Lizenz
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT-Lizenz
- Schriften [Pirata One](https://fonts.google.com/specimen/Pirata+One) und [Archivo Narrow](https://fonts.google.com/specimen/Archivo+Narrow), SIL Open Font License

Dieses Projekt ist privat und gehört nicht zu Spotify, einem Festival oder einem Spieleverlag.
