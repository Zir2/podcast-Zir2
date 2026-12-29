import { Check } from 'lucide-react';

export type StepperState = 'fertig' | 'angefangen' | 'offen' | 'spaeter';

const STATE_TEXT: Record<StepperState, string> = { fertig: 'erledigt', angefangen: 'angefangen', offen: 'offen', spaeter: 'kommt bald' };

/**
 * Stufenanzeige: Kreise mit Nummer oder Häkchen, dazwischen eine Linie, die sich
 * füllt. Am Handy steht unter der Leiste nur der Name des gewählten Schritts.
 */
export function Stepper<K extends string>({ steps, states, active, onSelect, label = 'Schritte der Folge', testId = 'stepper' }: {
  steps: { key: K; label: string; hint: string }[];
  states: Record<K, StepperState>;
  active: K;
  onSelect: (key: K) => void;
  label?: string;
  testId?: string;
}) {
  const current = steps.find(s => s.key === active);
  const done = steps.filter(s => states[s.key] === 'fertig').length;

  return (
    <nav aria-label={label} className="rounded-surface border border-studio-line bg-studio-panel px-2 py-4 md:px-4 md:py-5">
      <ol className="flex" data-testid={testId}>
        {steps.map((s, i) => {
          const state = states[s.key];
          const selected = s.key === active;
          return (
            <li key={s.key} className="relative min-w-0 flex-1">
              {i > 0 && (
                <span aria-hidden className="absolute right-[calc(50%+1.5rem)] top-[18px] h-1 w-[calc(100%-3rem)] overflow-hidden rounded-full bg-studio-field">
                  <span className={`studio-fill block h-full origin-left rounded-full bg-studio-accent ${states[steps[i - 1].key] === 'fertig' ? 'scale-x-100' : 'scale-x-0'}`} />
                </span>
              )}
              <button type="button" onClick={() => onSelect(s.key)} aria-current={selected ? 'step' : undefined} title={s.hint}
                className="group flex w-full flex-col items-center gap-2 rounded-surface px-1 outline-offset-[-2px]">
                <span className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold transition-[background-color,color,box-shadow,transform] duration-300 group-active:scale-95 motion-reduce:transform-none ${
                  state === 'fertig' ? 'bg-studio-accent text-studio-on-accent'
                    : state === 'angefangen' ? 'bg-studio-tint-yellow text-studio-tint-yellow-ink'
                      : 'bg-studio-field text-studio-muted group-hover:text-studio-ink'
                } ${selected ? 'scale-110 ring-4 ring-studio-accent/25' : ''}`}>
                  {state === 'fertig' ? <Check className="studio-pop h-5 w-5" aria-hidden /> : i + 1}
                </span>
                <span className={`hidden text-sm leading-5 sm:block ${selected ? 'font-semibold text-studio-ink' : 'text-studio-muted'}`}>{s.label}</span>
                <span className={`hidden text-xs ${steps.length > 3 ? 'lg:block' : ''} ${state === 'angefangen' ? 'text-studio-wait' : 'text-studio-muted'}`}>{STATE_TEXT[state]}</span>
                <span className="sr-only">{`Schritt ${i + 1}: ${s.label}, ${STATE_TEXT[state]}`}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-center text-sm sm:hidden">
        <span className="font-semibold">{current?.label}</span>
        <span className="text-studio-muted"> · {done} von {steps.length} erledigt</span>
      </p>
    </nav>
  );
}
