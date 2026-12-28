import { useState, useRef, useEffect } from 'react';

/** Wählbare Abspielgeschwindigkeiten, ein Klick schaltet weiter. */
export const PLAYBACK_RATES = [1, 1.25, 1.5, 1.75, 2, 0.75] as const;
const RATE_KEY = 'zir-abspielgeschwindigkeit';

function loadRate(): number {
  try {
    const saved = Number(window.localStorage.getItem(RATE_KEY));
    return (PLAYBACK_RATES as readonly number[]).includes(saved) ? saved : 1;
  } catch {
    return 1;
  }
}

export function useAudioPlayer(audioUrl: string) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.7);
  // Gemerkt im Browser, damit man die Geschwindigkeit nicht jede Folge neu wählen muss
  const [playbackRate, setPlaybackRate] = useState<number>(loadRate);
  const volumeRef = useRef(volume);
  const rateRef = useRef(playbackRate);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = new Audio(audioUrl);
    audioRef.current = audio;
    audio.volume = volumeRef.current;
    audio.playbackRate = rateRef.current;
    // Stimmen nicht hoch und piepsig klingen lassen (Standard in modernen Browsern)
    audio.preservesPitch = true;

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
    };

    const handleLoadedMetadata = () => {
      setDuration(audio.duration);
    };

    const handleEnded = () => {
      setIsPlaying(false);
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
      audio.pause();
    };
    // Nur bei einer neuen Folge neu laden. Vorher stand hier auch "volume":
    // Lautstärke ändern hat die Wiedergabe gestoppt und von vorn begonnen.
  }, [audioUrl]);

  const togglePlayPause = () => {
    if (!audioRef.current) return;

    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const seek = (time: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = time;
    setCurrentTime(time);
  };

  const skipBackward = (seconds: number = 15) => {
    if (!audioRef.current) return;
    const newTime = Math.max(0, audioRef.current.currentTime - seconds);
    seek(newTime);
  };

  const skipForward = (seconds: number = 30) => {
    if (!audioRef.current) return;
    const newTime = Math.min(duration, audioRef.current.currentTime + seconds);
    seek(newTime);
  };

  const changeVolume = (newVolume: number) => {
    if (!audioRef.current) return;
    const clampedVolume = Math.max(0, Math.min(1, newVolume));
    audioRef.current.volume = clampedVolume;
    volumeRef.current = clampedVolume;
    setVolume(clampedVolume);
  };

  const changePlaybackRate = (rate: number) => {
    rateRef.current = rate;
    if (audioRef.current) audioRef.current.playbackRate = rate;
    setPlaybackRate(rate);
    try {
      window.localStorage.setItem(RATE_KEY, String(rate));
    } catch {
      // Speichern im Browser nicht möglich - gilt dann nur bis zum Neuladen
    }
  };

  /** Schaltet zur nächsten Geschwindigkeit: 1× → 1,25× → … → 2× → 0,75× → 1× */
  const cyclePlaybackRate = () => {
    const i = (PLAYBACK_RATES as readonly number[]).indexOf(playbackRate);
    changePlaybackRate(PLAYBACK_RATES[(i + 1) % PLAYBACK_RATES.length]);
  };

  const formatTime = (time: number): string => {
    if (!isFinite(time)) return '00:00';
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  };

  return {
    isPlaying,
    currentTime,
    duration,
    volume,
    playbackRate,
    togglePlayPause,
    seek,
    skipBackward,
    skipForward,
    changeVolume,
    changePlaybackRate,
    cyclePlaybackRate,
    formatTime
  };
}
