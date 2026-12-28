import { useEffect, useState } from 'react';

// Drei Zustaende hinter einem Knopf: Dunkel (Studio-Look, Standard) -> Hell -> System.
// Gespeichert unter "stella-look"; das Inline-Skript in index.html liest denselben Schluessel.
export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'stella-look';

function apply(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export function useTheme(): [ThemeChoice, () => void] {
  const [choice, setChoice] = useState<ThemeChoice>(() => {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'system' ? saved : 'dark';
  });

  useEffect(() => {
    apply(choice);
    localStorage.setItem(KEY, choice);
    if (choice !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [choice]);

  const next = () => setChoice((c) => (c === 'dark' ? 'light' : c === 'light' ? 'system' : 'dark'));
  return [choice, next];
}
