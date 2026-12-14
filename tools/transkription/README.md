# Lokale Transkription der Einzelspuren

Erkennt den Text jeder Einzelspur mit Zeitmarken (faster-whisper, läuft komplett auf dem PC)
und schreibt daneben eine `.srt`-Datei. Die Audiodateien verlassen den PC nicht.

## Benutzung (Windows)

1. Einzelspuren einer Folge in einen Ordner legen, z. B. `33_patrick.wav`, `33_tobias.wav`.
2. Den Ordner auf `Transkribieren.cmd` ziehen (oder doppelklicken und den Pfad einfügen).
   Beim ersten Mal wird eine Python-Umgebung angelegt und das Modell (ca. 1,5 GB) geladen.
3. Im Studio das Thema öffnen → **Nach der Aufnahme** → pro Sprecher die `.srt` hochladen →
   **Zusammenführen und speichern**.

Voraussetzung: Python 3.12 oder 3.11 (der Starter `py` gehört dazu). Mit NVIDIA-Grafikkarte und
CUDA geht es deutlich schneller; ohne läuft es auf dem Prozessor (Richtwert: eher Echtzeit oder langsamer).

Optionen: `--modell large-v3` (genauer, langsamer), `--modell medium` (schneller), `--geraet cpu`,
`--neu` (vorhandene SRT überschreiben).

## Hinweise

- Jedes Mikrofon nimmt auch den anderen leise mit. Die Spracherkennung filtert Pausen, trotzdem können
  einzelne Sätze doppelt in beiden Spuren auftauchen. Im Studio lässt sich der Sprecher pro Zeile korrigieren.
- Alte Folgen ohne Einzelspuren: die SRT aus Spotify for Creators hochladen (ohne Sprecher) und die
  Sprecher von Hand zuordnen.
