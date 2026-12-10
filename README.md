# Inselfunken

Ein Online-Siedlungsspiel für 2 bis 4 Spieler, jeder auf seinem eigenen Gerät.

**Spielen:** https://friedersusch-blip.github.io/inselfunken/

1. Einer klickt auf „Neues Spiel erstellen“ und bekommt einen 5-stelligen Code.
2. Die anderen öffnen denselben Link, geben ihren Namen und den Code ein und klicken auf „Beitreten“.
3. Der Gastgeber startet das Spiel und lässt seinen Tab offen.

Die Browser verbinden sich direkt miteinander (WebRTC über PeerJS), ein eigener Server ist nicht nötig.

`index.html` ist die fertige Datei. Der Quellcode liegt in `quellcode/` (`node build.js` baut daraus die HTML-Datei).
