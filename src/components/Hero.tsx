import { ChevronDown, PlayCircle, Rss } from "lucide-react";
import HeroBackground from "./HeroBackground";
import HeroTitle from "./HeroTitle";

// 80 px Abstand, damit die Kopfleiste die Ueberschrift nicht verdeckt
function scrollToSection(id: string) {
  const element = document.getElementById(id);
  if (!element) return;
  window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - 80, behavior: "smooth" });
}

export default function Hero() {
  return (
    <section
      id="hero"
      className="relative min-h-screen flex items-center justify-center"
    >
      <HeroBackground />

      <div className="w-full max-w-5xl mx-auto z-10 relative px-6 md:px-8 flex flex-col items-center">
        <div className="w-full text-center">
          <p className="marke-neu inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300/80 backdrop-blur">
            <span className="inline-flex h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_16px_rgb(var(--akzent-400)/0.8)]"></span>
            Die neue Folge kommt immer dienstags!
          </p>
          <HeroTitle title="Zukunft ist relativ – der KI-Podcast" lines={["ZUKUNFT IST", "RELATIV"]} />
          <p className="mt-5 text-base sm:text-lg md:text-xl text-slate-400 max-w-2xl mx-auto">
            Der Podcast über das neue KI-Zeitalter, Identität und die Pfade des
            Fortschritts.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => scrollToSection("episode")}
              className="group inline-flex items-center gap-2 rounded-full bg-cyan-500 px-4 py-2 text-slate-900 font-medium hover:bg-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 transition shadow-[0_0_0_1px_rgb(var(--akzent-400)/0.4),0_10px_30px_rgb(var(--akzent-400)/0.25)]"
            >
              <PlayCircle className="h-5 w-5" />
              Jetzt abspielen
            </button>
            <button
              onClick={() => scrollToSection("subscribe")}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.02] px-4 py-2 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition"
            >
              <Rss className="h-5 w-5" />
              Abonnieren
            </button>
          </div>
        </div>
      </div>

      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 text-xs text-slate-500 z-10">
        <ChevronDown className="h-4 w-4 animate-bounce" />
        <span className="hidden sm:block">Scroll für mehr</span>
      </div>
    </section>
  );
}
