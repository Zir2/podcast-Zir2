import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useMatch } from 'react-router-dom';
import { BookOpen, LayoutGrid, Megaphone, CalendarDays, Image, ListChecks, MoreHorizontal, Monitor, Sun, Moon, LogOut, X, Sparkles } from 'lucide-react';
import { api } from '../api.ts';
import { useTheme } from '../theme.ts';
import { useSession } from '../session.ts';
import { GLOBAL_NAV, PRIMARY_KEYS, hrefOf, isActive, projectNav, type NavItem } from '../nav.ts';
import type { Project } from '../../shared/types.ts';

// Schriftzug wie „Studio“ in der Webseite: im Dunkeln mit Verlauf weiß → Cyan.
const brandText = 'dark:bg-gradient-to-r dark:from-white dark:via-cyan-200 dark:to-cyan-400 dark:bg-clip-text dark:text-transparent';

const ICONS: Record<string, typeof LayoutGrid> = {
  todo: ListChecks,
  board: LayoutGrid,
  campaigns: Megaphone,
  calendar: CalendarDays,
  assets: Image,
  guide: BookOpen,
};

export function Layout({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const match = useMatch('/p/:id/*');
  const projectId = match?.params.id ?? null;
  const [project, setProject] = useState<Project | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [theme, nextTheme] = useTheme();
  const session = useSession();

  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    api<{ project: Project }>(`/projects/${projectId}`)
      .then((r) => alive && setProject(r.project))
      .catch(() => alive && setProject(null));
    return () => { alive = false; };
  }, [projectId]);

  useEffect(() => setMoreOpen(false), [pathname, search]);

  const items = projectId ? projectNav(projectId, project?.id === projectId ? project.type : null) : [];
  const primary = PRIMARY_KEYS.map((k) => items.find((i) => i.key === k)!).filter(Boolean);
  const rest = items.filter((i) => !(PRIMARY_KEYS as readonly string[]).includes(i.key));
  const active = (i: NavItem, list: NavItem[]) => isActive(i, pathname, params, list);
  const ThemeIcon = theme === 'system' ? Monitor : theme === 'light' ? Sun : Moon;
  const themeLabel = theme === 'system' ? 'Design: System' : theme === 'light' ? 'Design: Hell' : 'Design: Dunkel (Studio)';

  return (
    <div className="min-h-screen md:flex">
      {/* Seitenleiste ab md */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:shrink-0 bg-page border-r border-border min-h-screen p-3 gap-6">
        <Link to="/" className="flex items-center gap-2 text-lg font-bold px-3 h-12">
          <Sparkles className="h-5 w-5 text-primary" aria-hidden /> <span className={brandText}>Stella</span>
        </Link>
        {projectId && (
          <nav aria-label="Projekt" className="flex flex-col gap-1">
            <div className="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate">{project?.name ?? 'Projekt'}</div>
            {items.map((i) => <SideLink key={i.key} item={i} active={active(i, items)} />)}
          </nav>
        )}
        <nav aria-label={projectId ? 'Projekt verlassen' : 'Hauptmenü'} className="flex flex-col gap-1">
          {projectId && <div className="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Projekt verlassen</div>}
          {GLOBAL_NAV.map((i) => <SideLink key={i.key} item={i} active={active(i, GLOBAL_NAV)} />)}
        </nav>
        <div className="mt-auto flex flex-col gap-1">
          <div className="px-2 text-xs text-muted-foreground truncate">{session.email}</div>
          <button type="button" onClick={nextTheme} className="flex items-center gap-2 rounded-lg px-2 hover:bg-muted text-left" title="Wechselt Dunkel → Hell → System">
            <ThemeIcon className="h-4 w-4" aria-hidden /> {themeLabel}
          </button>
          <button type="button" onClick={() => void session.logout()} className="flex items-center gap-2 rounded-lg px-2 hover:bg-muted text-left">
            <LogOut className="h-4 w-4" aria-hidden /> Abmelden
          </button>
        </div>
      </aside>

      {/* Kopfzeile unter md */}
      <header className="md:hidden flex items-center justify-between bg-page border-b border-border px-4">
        <Link to="/" className="flex items-center gap-2 font-bold min-h-[44px]">
          <Sparkles className="h-5 w-5 text-primary" aria-hidden /> <span className={brandText}>Stella</span>
        </Link>
        <button type="button" onClick={nextTheme} className="w-11 flex items-center justify-center rounded-lg hover:bg-muted" aria-label={themeLabel} title={themeLabel}>
          <ThemeIcon className="h-5 w-5" aria-hidden />
        </button>
      </header>

      <main className="flex-1 min-w-0 p-4 md:p-8 pb-24 md:pb-8">{children}</main>

      {/* Tab-Leiste unter md */}
      <nav aria-label="Tabs" className="md:hidden fixed bottom-0 inset-x-0 z-10 bg-page/95 backdrop-blur border-t border-border flex">
        {(projectId ? primary : GLOBAL_NAV).map((i) => {
          const Icon = ICONS[i.key] ?? LayoutGrid;
          const on = active(i, projectId ? items : GLOBAL_NAV);
          return (
            <Link key={i.key} to={hrefOf(i)} aria-current={on ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[56px] text-[11px] ${on ? 'text-primary' : 'text-muted-foreground'}`}>
              <Icon className="h-5 w-5" aria-hidden />{i.label}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMoreOpen(true)} className="flex-1 flex flex-col items-center justify-center min-h-[56px] text-xs text-muted-foreground">
          <MoreHorizontal className="h-5 w-5" aria-hidden />Mehr
        </button>
      </nav>

      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-20 bg-black/60" onClick={() => setMoreOpen(false)}>
          <div role="dialog" aria-label="Mehr" className="absolute bottom-0 inset-x-0 bg-page border-t border-border rounded-t-2xl p-4 flex flex-col gap-1" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end">
              <button type="button" onClick={() => setMoreOpen(false)} className="w-11 flex items-center justify-center rounded-lg hover:bg-muted" aria-label="Schließen">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            {rest.map((i) => <SideLink key={i.key} item={i} active={active(i, items)} />)}
            {projectId && <div className="px-3 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Projekt verlassen</div>}
            {projectId && GLOBAL_NAV.map((i) => <SideLink key={i.key} item={i} active={false} />)}
            <button type="button" onClick={() => void session.logout()} className="flex items-center gap-2 rounded-lg px-2 hover:bg-muted text-left">
              <LogOut className="h-4 w-4" aria-hidden /> Abmelden ({session.email})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SideLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link to={hrefOf(item)} aria-current={active ? 'page' : undefined}
      className={`flex items-center rounded-lg px-3 min-h-[44px] text-sm transition-colors ${active ? 'bg-primary/10 text-primary' : 'text-foreground/80 hover:bg-foreground/5 hover:text-foreground'}`}>
      {item.label}
    </Link>
  );
}
