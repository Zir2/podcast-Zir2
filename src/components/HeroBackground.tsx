import ParticleRays from "./ParticleRays";
import { sunrise, themeHex } from "../lib/farben";

// Bewegter Hintergrund fuer den Kopfbereich einer Seite. Er laeuft unten
// durchsichtig aus: ein Verlauf in eine deckende Farbe wuerde den Schimmer der
// Seite verdecken und eine harte Kante erzeugen.
export default function HeroBackground({ className = "absolute inset-0" }: { className?: string }) {
  const licht = sunrise();
  const mask = licht
    ? "[mask-image:linear-gradient(to_bottom,transparent_20%,black_75%,black_85%,transparent)]"
    : "[mask-image:linear-gradient(to_bottom,black_55%,transparent)]";

  return (
    <div className={`${className} ${mask}`}>
      {/* Farben der gewaehlten Variante; die Schrift bleibt durch die Deckkraft lesbar */}
      <div className={`absolute inset-0 ${licht ? "-scale-y-100" : ""}`}>
        <ParticleRays
          color={licht?.strahl ?? themeHex("--akzent-400")}
          particleColor={licht?.staub ?? themeHex("--akzent-300")}
          intensity={0.45}
          spread={1.3}
          length={0.85}
          particleCount={9000}
          speed={0.8}
        />
      </div>

      {!licht && <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -left-24 top-24 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl"></div>
        <div className="absolute right-[-10%] bottom-10 h-80 w-80 rounded-full bg-cyan-400/10 blur-3xl"></div>
      </div>}
    </div>
  );
}
