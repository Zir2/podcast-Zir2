import { useEffect, useState } from 'react';
import TechText from './TechText';
import { themeHex } from '../lib/farben';

interface Props {
  /** Lesbarer Titel fuer Suchmaschinen und Screenreader. */
  title: string;
  /** Grossbuchstaben, eine Zeile je Eintrag. */
  lines: string[];
  /** Schmale Bildschirme: eigene Aufteilung, falls die Zeilen zu lang sind. */
  narrowLines?: string[];
  maxSize?: number;
  className?: string;
  /** "div", wenn die Seite eine andere Ueberschrift als h1 hat. */
  as?: 'h1' | 'div';
}

// Der Effekt zeichnet auf ein Canvas und bricht nicht um. Die Schriftgroesse
// richtet sich nach der laengsten Zeile; ein Zeichen ist grob 0.93 em breit.
function layout({ lines, narrowLines, maxSize = 84 }: Props) {
  const shown = narrowLines && window.innerWidth < 640 ? narrowLines : lines;
  const longest = Math.max(...shown.map((line) => line.length));
  const fontSize = Math.min(maxSize, (Math.min(window.innerWidth, 1024) - 48) / (longest * 0.93));
  return { shown, fontSize };
}

export default function HeroTitle(props: Props) {
  // Der Zustand dient nur dazu, bei Groessenaenderung neu zu zeichnen
  const [, setWidth] = useState(window.innerWidth);
  const accent = themeHex('--akzent-400');
  // Das Canvas zeichnet mit einer Ersatzschrift, wenn Orbitron noch fehlt
  const [fontReady, setFontReady] = useState(false);

  useEffect(() => {
    const ready = () => setFontReady(true);
    document.fonts.load("700 64px 'Orbitron Variable'").then(ready, ready);
  }, []);

  useEffect(() => {
    const resize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  const { shown, fontSize } = layout(props);
  const Tag = props.as ?? 'h1';

  return (
    <Tag className={`w-full text-white ${props.className ?? 'mt-6'}`}>
      <span className="sr-only">{props.title}</span>
      <span aria-hidden="true" className="block">
        {shown.map((line, i) => (
          <span key={line} className="block" style={{ height: fontSize * 1.25 }}>
            {fontReady && <TechText
              text={line}
              fontFamily="'Orbitron Variable', sans-serif"
              fontWeight={700}
              fontSize={fontSize}
              letterSpacing={0.06}
              accentColor={accent}
              intro="assemble"
              introDuration={1.8}
              sweep={i === 0}
              specks={8}
              labels={false}
              lineStyle="solid"
              reach={120}
            />}
          </span>
        ))}
      </span>
    </Tag>
  );
}
