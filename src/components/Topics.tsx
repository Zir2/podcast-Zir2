import { ArrowRight, ChevronDown, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { storyChapters } from '../data/content';

export default function Topics() {
  return (
    <section id="topics" className="relative py-14 sm:py-16 md:py-24 border-b border-white/5">
      <div className="mx-auto w-full max-w-4xl px-6 md:px-8">
        <p className="text-sm font-tech uppercase tracking-[0.2em] text-cyan-300">Worüber wir sprechen</p>
        <h2 className="mt-3 text-3xl sm:text-4xl md:text-5xl font-semibold tracking-tight text-white leading-tight">
          Ein Tag in der Zukunft.
          <span className="block text-slate-400">Du kommst zu spät.</span>
        </h2>
        <p className="mt-5 max-w-2xl text-base sm:text-lg leading-relaxed text-slate-300">
          Die Zukunft kommt nicht mit Fanfaren. Sie kommt als Update um drei Uhr nachts, und du klickst auf
          „Akzeptieren“, ohne zu lesen. Wir sind zwei Freunde, die sich seit Jahrzehnten kennen und trotzdem
          noch miteinander diskutieren können. Wir gehen mit dir durch einen Tag, wie er bald aussehen könnte, in sieben Alltagssituationen: neugierig, unverblümt und garantiert nicht von der
          Tech-Branche gesponsert.
        </p>
        <p className="mt-4 max-w-2xl text-base italic leading-relaxed text-slate-400">
          Augustinus wusste, was Zeit ist, solange ihn keiner danach fragte. Uns geht es mit der Zukunft genauso. Sie
          ist eben relativ: Für den einen ist sie Verheißung, für den anderen das Ende seines Berufs. Und meistens
          beides vor dem Mittagessen.
        </p>

        <ol className="mt-12">
          {storyChapters.map((chapter, index) => (
            <li key={chapter.moment} className="relative border-l border-white/10 pb-12 pl-7 last:pb-0 sm:pl-10">
              <span className="marke-flaeche absolute -left-[7px] top-1.5 h-3.5 w-3.5 rounded-full bg-page-bg ring-2 ring-inset ring-cyan-400" aria-hidden="true" />
              <p className="marke-zeichen font-tech text-sm tracking-[0.15em] text-cyan-300">{chapter.moment}</p>
              <h3 className="mt-2 text-xl sm:text-2xl font-semibold text-white">{chapter.title}</h3>
              <p className="mt-3 text-base leading-relaxed text-slate-300">{chapter.teaser}</p>
              {/* details: der Rest bleibt auch zugeklappt im Dokument (Suchmaschinen) */}
              <details className="group/more mt-1" open={index === 0}>
                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-cyan-300 hover:text-cyan-200 [&::-webkit-details-marker]:hidden">
                  <span className="group-open/more:hidden">Weiterlesen</span>
                  <span className="hidden group-open/more:inline">Weniger</span>
                  <ChevronDown className="h-4 w-4 group-open/more:rotate-180" aria-hidden="true" />
                </summary>
                <p className="mt-2 text-base leading-relaxed text-slate-300">{chapter.text}</p>
                <p className="mt-4 border-l-2 border-cyan-400/50 pl-4 text-base italic leading-relaxed text-slate-400">
                  {chapter.question}
                </p>
                <p className="mt-5 text-sm font-medium text-slate-400">Folgen zu diesem Thema:</p>
                <ul className="mt-1">
                  {chapter.episodes.map((episode) => (
                    <li key={episode.number}>
                      <Link
                        to={`/episode/${episode.number}`}
                        className="group inline-flex min-h-10 items-center gap-2.5 py-1 text-sm text-slate-200 hover:text-white"
                      >
                        <Play className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
                        <span className="underline decoration-white/20 underline-offset-4 group-hover:decoration-cyan-300">
                          Folge {episode.number}: {episode.title}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ol>

        <div className="mt-14 rounded-2xl border border-white/10 bg-white/[0.02] p-6 sm:p-8">
          <p className="text-xl sm:text-2xl font-semibold text-white">Und, schaltest du jetzt dein WLAN ab?</p>
          <p className="mt-2 text-slate-300">
            Fang genau dort an zu hören. Und wenn du uns für Schwarzmaler oder Träumer hältst: Stell dich hinten an, wir diskutieren selbst noch.
          </p>
          <Link
            to="/episoden"
            className="marke-rahmen mt-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-cyan-400/50 px-5 py-2.5 text-sm font-medium text-white transition hover:border-cyan-300"
          >
            Alle Folgen entdecken
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
