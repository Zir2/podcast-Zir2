import { Mail } from 'lucide-react';
import { hosts } from '../data/content';
import SpotlightCard from './SpotlightCard';

export default function Hosts() {
  return (
    <section id="hosts" className="relative py-14 sm:py-16 md:py-20 border-b border-white/5">
      <div className="mx-auto w-full max-w-7xl px-6 md:px-8">
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-semibold tracking-tight text-white">
          Die Köpfe hinter dem Mikrofon
        </h2>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6 md:gap-8 reveal-on-scroll">
          {hosts.map((host) => (
            <SpotlightCard
              key={host.id}
              spotlightColor="rgb(var(--akzent-400))"
              intensity={0.18}
              spotlightSize={320}
              borderGlow={0.8}
              style={
                {
                  padding: '1.5rem',
                  borderRadius: '1rem',
                  '--spotlight-card-surface': 'rgb(var(--karte) / 0.7)',
                  '--spotlight-card-border': 'rgb(255 255 255 / 0.1)',
                } as React.CSSProperties
              }
            >
              <div className="flex items-center gap-5">
                <img
                  src={host.image}
                  loading="lazy"
                  decoding="async"
                  width={80}
                  height={80}
                  alt={`Profilbild von ${host.name}, ${host.role}`}
                  className="h-20 w-20 marke-ring rounded-full object-cover ring-2 ring-cyan-400/30 flex-shrink-0"
                />
                <div>
                  <div className="text-white/95 font-medium">{host.name}</div>
                  <div className="text-xs text-slate-400">{host.role}</div>
                  {host.email && (
                    <a
                      href={`mailto:${host.email}`}
                      aria-label={`E-Mail an ${host.name}`}
                      className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-cyan-300/70 hover:text-cyan-300 transition"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      {host.email}
                    </a>
                  )}
                </div>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-slate-300">
                {host.bio}
              </p>
            </SpotlightCard>
          ))}
        </div>
      </div>
    </section>
  );
}
