# Backgammon

Backgammon im Browser gegen den Computer, mit zehn Schwierigkeitsstufen. Für Tablets und Handys, als App installierbar und danach offline spielbar. Auch zu zweit am selben Gerät spielbar. Reines HTML, CSS und JavaScript: kein Build, keine fremden Bibliotheken, keine Cookies, keine Anfragen an andere Server. Spielstand und Punkte bleiben im Browser (`localStorage`).

## Auf GitHub Pages veröffentlichen

1. Öffentliches Repository anlegen und den Inhalt dieses Ordners auf den Zweig `main` hochladen.
2. Auf GitHub: **Settings → Pages → Source: Deploy from a branch**, Zweig `main`, Ordner `/ (root)`, **Save**.
3. Nach kurzer Zeit läuft das Spiel unter `https://<name>.github.io/<repository>/`.

## Lokal ausprobieren

`node tools/serve.js` starten und <http://localhost:8080> öffnen.

## Aufbau

| Datei | Inhalt |
|---|---|
| `js/engine.js` | Regeln, Zuggenerator, neuronales Netz, Stufen (`LEVELS`) |
| `js/weights.js` | Gelernte Gewichte (von `tools/train.js` erzeugt) |
| `js/worker.js` | Rechnet die Züge des Computers im Hintergrund |
| `js/sound.js` | Berechnete Klänge |
| `js/game.js` | Brett, Eingabe, Spielablauf |
| `sw.js`, `manifest.webmanifest` | Offline-Betrieb und Installation als App |
| `test/` | Regeltests: `node --test` |
| `tools/train.js` | Lernt durch Spielen gegen sich selbst |
| `tools/arena.js` | Lässt die Stufen gegeneinander spielen |

## Schwierigkeit

Alle Stufen nutzen dasselbe Netz. Die Stufen 1 bis 7 verschätzen sich absichtlich, immer weniger stark. Stufe 8 spielt ohne diese Fehler, Stufe 9 rechnet einen Wurf voraus, Stufe 10 zwei. Die Würfel sind für beide Seiten gleich zufällig.

Hausregel: Auf einem Feld dürfen höchstens fünf eigene Steine stehen (`MAX_STACK` in `js/engine.js`).

Der Verdopplungswürfel ist nicht enthalten.
