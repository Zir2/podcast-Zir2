import { contentIcon } from '../lib/contentIcons';
import { platforms } from '../data/content';
import { trackPlatformClick } from '../lib/analytics';
import TiltedCard, { TiltedCardLayer } from './TiltedCard';

// Die Plattform-Karten der Startseite und der Folgenseiten. Bei zwei Spalten
// fuellt die fuenfte Karte die ganze Zeile.
export default function PlatformLinks() {
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
      {platforms.map((platform, index) => {
        const Icon = contentIcon(platform.icon);
        return (
          <a
            key={platform.id}
            href={platform.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => trackPlatformClick(platform.name, platform.url)}
            className="block rounded-2xl last:col-span-2 md:last:col-span-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <TiltedCard
              containerHeight={164}
              imageHeight={164}
              imageWidth="100%"
              radius={16}
              rotateAmplitude={14}
              scaleOnHover={1.06}
              glare={0.6}
              glareColor="#82f9c5"
              showTooltip={false}
              introDelay={index * 80}
              className="cursor-pointer"
            >
              <div className="absolute inset-0 border border-cyan-400/25 bg-card-bg/80 rounded-[inherit]" />
              <TiltedCardLayer depth={14} className="flex flex-col items-center justify-center gap-2 px-3 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-400/10 ring-1 ring-inset ring-cyan-400/30">
                  {Icon && <Icon className="h-6 w-6 text-cyan-300" />}
                </span>
                <span className="font-medium leading-tight text-white/95">{platform.name}</span>
                <span className="text-xs text-slate-400">{platform.description}</span>
              </TiltedCardLayer>
            </TiltedCard>
          </a>
        );
      })}
    </div>
  );
}
