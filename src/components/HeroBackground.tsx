import Aurora from "./Aurora";
import SoftAurora from "./SoftAurora";
import ParticleRays from "./ParticleRays";
import { heroBackground, themeHex, themeRgb } from "../lib/farben";

// Bewegter Hintergrund fuer den Kopfbereich einer Seite. Er laeuft unten
// durchsichtig aus: ein Verlauf in eine deckende Farbe wuerde den Schimmer der
// Seite verdecken und eine harte Kante erzeugen.
export default function HeroBackground({ className = "absolute inset-0" }: { className?: string }) {
  return (
    <div className={`${className} [mask-image:linear-gradient(to_bottom,black_55%,transparent)]`}>
      {/* Farben der gewaehlten Variante; die Schrift bleibt durch die Deckkraft lesbar */}
      <div className="absolute inset-0">
        {heroBackground() === "rays" ? (
          <ParticleRays
            color={themeHex("--akzent-400")}
            particleColor={themeHex("--akzent-300")}
            intensity={0.45}
            spread={1.3}
            length={0.85}
            particleCount={9000}
            speed={0.8}
          />
        ) : heroBackground() === "soft" ? (
          <SoftAurora
            color1={`rgb(${themeRgb("--akzent-400")})`}
            color2="#22d3ee"
            spectrum={0}
            bandHeight={0.82}
            speed={0.5}
            brightness={0.9}
            opacity={0.6}
          />
        ) : (
          <Aurora
            colorStops={[
              `rgb(${themeRgb("--akzent-600")})`,
              `rgb(${themeRgb("--akzent-400")})`,
              `rgb(${themeRgb("--akzent-600")})`,
            ]}
            height={0.28}
            speed={0.8}
            opacity={0.5}
          />
        )}
      </div>

      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -left-24 top-24 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl"></div>
        <div className="absolute right-[-10%] bottom-10 h-80 w-80 rounded-full bg-cyan-400/10 blur-3xl"></div>
      </div>
    </div>
  );
}
