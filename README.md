# Inselfunken

Ein Online-Siedlungsspiel für 2 bis 4 Spieler, jeder auf seinem eigenen Gerät.

**Spielen:** https://friedersusch-blip.github.io/inselfunken/

1. Einer klickt auf „Neues Spiel erstellen“ und bekommt einen 5-stelligen Code.
2. Die anderen öffnen denselben Link, geben ihren Namen und den Code ein und klicken auf „Beitreten“.
3. Der Gastgeber startet das Spiel und lässt seinen Tab offen.

Die Browser verbinden sich direkt miteinander (WebRTC über PeerJS), ein eigener Server ist nicht nötig.

Das Spielbrett ist dreidimensional (three.js): Kamera mit einem Finger drehen, mit zwei Fingern zoomen und verschieben. Oben rechts auf dem Brett gibt es „Ansicht“ (zurücksetzen), „Draufsicht“ und einen Schalter auf die 2D-Ansicht. Geräte ohne WebGL 2 bekommen automatisch die 2D-Ansicht.

`index.html` ist die fertige Datei. Der Quellcode liegt in `quellcode/`:

- `game.js` – Spielregeln (läuft beim Gastgeber)
- `template.html` – Oberfläche, Lobby, Verbindung, 2D-Brett
- `board3d.js` und `3d/` – 3D-Brett: Landschaft, Gebäude, Räuber, Würfel

Bauen: `cd quellcode && npm install && npm run build` schreibt `../index.html`.
