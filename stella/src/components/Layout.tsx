import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useMatch } from 'react-router-dom';
import { LayoutGrid, Megaphone, CalendarDays, Image, MoreHorizontal, Monitor, Sun, Moon, LogOut, X, Sparkles } from 'lucide-react';
import { api } from '../api.ts';
import { useTheme } from '../theme.ts';
import { useSession } from '../session.ts';
import { GLOBAL_NAV, PRIMARY_KEYS, hrefOf, isActive, projectNav, type NavItem } from '../nav.ts';
import type { Project } from '../../shared/types.ts';

const ICONS: Record<string, typeof LayoutGrid> = {
  board: LayoutGrid,
  campaigns: Megaphone,
  calendar: CalendarDays,
  assets: Image,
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
  const themeLabel = theme === 'system' ? 'Design: System' : theme === 'light' ? 'Design: Hell' : 'Design: Dunkel';

  return (
    <div className="min-h-screen md:flex">
      {/* Seitenleiste ab md */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:shrink-0 bg-card min-h-screen p-4 gap-6">
        <Link to="/" className="flex items-center gap-2 text-lg font-semibold px-2">
          <Sparkles className="h-5 w-5 text-primary" aria-hidden /> Stella
        </Link>
        {projectId && (
          <nav aria-label="Projekt" className="flex flex-col gap-1">
            <div className="px-2 text-xs uppercase tracking-wide text-muted-foreground truncate">{project?.name ?? 'Projekt'}</div>
            {items.map((i) => <SideLink key={i.key} item={i} active={active(i, items)} />)}
          </nav>
        )}
        <nav aria-label={projectId ? 'Projekt verlassen' : 'Hauptmenü'} className="flex flex-col gap-1">
          {projectId && <div className="px-2 text-xs uppercase tracking-wide text-muted-foreground">Projekt verlassen</div>}
          {GLOBAL_NAV.map((i) => <SideLink key={i.key} item={i} active={active(i, GLOBAL_NAV)} />)}
        </nav>
        <div className="mt-auto flex flex-col gap-1">
          <div className="px-2 text-xs text-muted-foreground truncate">{session.email}</div>
          <button type="button" onClick={nextTheme} className="flex items-center gap-2 rounded-lg px-2 hover:bg-muted text-left" title="Wechselt System → Hell → Dunkel">
            <ThemeIcon className="h-4 w-4" aria-hidden /> {themeLabel}
          </button>
          <button type="button" onClick={() => void session.logout()} className="flex items-center gap-2 rounded-lg px-2 hover:bg-muted text-left">
            <LogOut className="h-4 w-4" aria-hidden /> Abmelden
          </button>
        </div>
      </aside>

      {/* Kopfzeile unter md */}
      <header className="md:hidden flex items-center justify-between bg-card px-4">
        <Link to="/" className="flex items-center gap-2 font-semibold min-h-[44px]">
          <Sparkles className="h-5 w-5 text-primary" aria-hidden /> Stella
        </Link>
        <button type="button" onClick={nextTheme} className="w-11 flex items-center justify-center rounded-lg hover:bg-muted" aria-label={themeLabel} title={themeLabel}>
          <ThemeIcon className="h-5 w-5" aria-hidden />
        </button>
      </header>

      <main className="flex-1 min-w-0 p-4 md:p-8 pb-24 md:pb-8">{children}</main>

      {/* Tab-Leiste unter md */}
      <nav aria-label="Tabs" className="md:hidden fixed bottom-0 inset-x-0 bg-card border-t border-border flex">
        {(projectId ? primary : GLOBAL_NAV).map((i) => {
          const Icon = ICONS[i.key] ?? LayoutGrid;
          const on = active(i, projectId ? items : GLOBAL_NAV);
          return (
            <Link key={i.key} to={hrefOf(i)} aria-current={on ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center justify-center min-h-[56px] text-xs ${on ? 'text-primary font-semibold' : 'text-muted-foreground'}`}>
              <Icon className="h-5 w-5" aria-hidden />{i.label}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMoreOpen(true)} className="flex-1 flex flex-col items-center justify-center min-h-[56px] text-xs text-muted-foreground">
          <MoreHorizontal className="h-5 w-5" aria-hidden />Mehr
        </button>
      </nav>

      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-20 bg-black/40" onClick={() => setMoreOpen(false)}>
          <div role="dialog" aria-label="Mehr" className="absolute bottom-0 inset-x-0 bg-card rounded-t-2xl p-4 flex flex-col gap-1" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end">
              <button type="button" onClick={() => setMoreOpen(false)} className="w-11 flex items-center justify-center rounded-lg hover:bg-muted" aria-label="Schließen">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            {rest.map((i) => <SideLink key={i.key} item={i} active={active(i, items)} />)}
            {projectId && <div className="px-2 pt-3 text-xs uppercase tracking-wide text-muted-foreground">Projekt verlassen</div>}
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
      className={`flex items-center rounded-lg px-2 min-h-[44px] ${active ? 'bg-muted text-primary font-semibold' : 'hover:bg-muted'}`}>
      {item.label}
    </Link>
  );
}
