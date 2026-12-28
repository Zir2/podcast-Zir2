"""
Lokale Spracherkennung für die Einzelspuren (faster-whisper).

Erzeugt pro Audiodatei eine SRT-Datei mit Zeitmarken. Die Audiodateien
bleiben auf dem PC; hochgeladen werden nur die SRT-Dateien im Studio
unter "Nach der Aufnahme" (eine Datei pro Sprecher).

Aufruf:
    python transkribieren.py ORDNER_ODER_DATEI [--modell large-v3-turbo] [--geraet auto|cpu|cuda]

Dateien mit bereits vorhandener .srt werden übersprungen (--neu erzwingt).
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

AUDIO = {".wav", ".mp3", ".m4a", ".flac", ".ogg", ".aac", ".mp4", ".webm"}

# Hilft der Erkennung bei Namen und Fachbegriffen
PROMPT = ("Podcast Zukunft ist relativ mit Patrick und Tobias über KI, "
          "ChatGPT, Claude, Gemini, OpenAI, Nvidia, Chips, Robotaxi.")


def srt_time(seconds: float) -> str:
    ms = max(0, int(round(seconds * 1000)))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def to_srt(segments) -> str:
    """segments: Objekte oder Tupel mit start, end, text (Sekunden)."""
    blocks = []
    n = 0
    for seg in segments:
        start, end, text = (seg.start, seg.end, seg.text) if hasattr(seg, "start") else seg
        text = " ".join(str(text).split())
        if not text:
            continue
        n += 1
        blocks.append(f"{n}\n{srt_time(start)} --> {srt_time(end)}\n{text}\n")
    return "\n".join(blocks)


def find_audio(target: Path) -> list[Path]:
    if target.is_file():
        return [target]
    return sorted(p for p in target.iterdir() if p.suffix.lower() in AUDIO)


def main() -> int:
    ap = argparse.ArgumentParser(description="Einzelspuren lokal transkribieren (SRT)")
    ap.add_argument("ziel", type=Path, help="Ordner mit Audiodateien oder einzelne Datei")
    ap.add_argument("--modell", default="large-v3-turbo",
                    help="z. B. large-v3-turbo (Standard), large-v3 (genauer, langsamer), medium, small")
    ap.add_argument("--geraet", default="auto", choices=["auto", "cpu", "cuda"])
    ap.add_argument("--neu", action="store_true", help="vorhandene SRT-Dateien überschreiben")
    args = ap.parse_args()

    if not args.ziel.exists():
        print(f"Nicht gefunden: {args.ziel}")
        return 1
    files = find_audio(args.ziel)
    if not files:
        print(f"Keine Audiodateien in {args.ziel} ({', '.join(sorted(AUDIO))})")
        return 1

    from faster_whisper import WhisperModel  # erst hier: --help geht auch ohne Installation

    print(f"Lade Modell {args.modell} (beim ersten Mal wird es heruntergeladen, ca. 1,5 GB) ...")
    compute = "default"
    model = WhisperModel(args.modell, device=args.geraet, compute_type=compute)

    for f in files:
        out = f.with_suffix(".srt")
        if out.exists() and not args.neu:
            print(f"Übersprungen (SRT vorhanden): {f.name}")
            continue
        print(f"Transkribiere {f.name} ...")
        t0 = time.time()
        segments, info = model.transcribe(
            str(f), language="de", vad_filter=True, initial_prompt=PROMPT,
            # Pausen > 0,5 s trennen; dämpft das Übersprechen aus dem anderen Mikrofon etwas
            vad_parameters={"min_silence_duration_ms": 500},
        )
        rows = []
        for seg in segments:
            rows.append((seg.start, seg.end, seg.text))
            print(f"  {srt_time(seg.start)[:8]}  {seg.text.strip()[:70]}", flush=True)
        out.write_text(to_srt(rows), encoding="utf-8")
        print(f"Fertig: {out.name} ({len(rows)} Abschnitte, {info.duration / 60:.1f} min Audio, "
              f"{(time.time() - t0) / 60:.1f} min Rechenzeit)")
    print("\nAlle Dateien erledigt. Die .srt-Dateien jetzt im Studio unter 'Nach der Aufnahme' hochladen.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
