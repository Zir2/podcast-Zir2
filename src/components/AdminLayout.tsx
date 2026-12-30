import '@fontsource-variable/jetbrains-mono';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CalendarCheck,
  DatabaseBackup,
  ExternalLink,
  FileText,
  History,
  Link as LinkIcon,
  LogOut,
  Menu,
  Mic2,
  Moon,
  PieChart,
  RefreshCw,
  Settings,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Slider } from '../studio/ui';
import { useSlider } from '../studio/ui/useSlider';
import { Toaster } from '../studio/ui/Toaster';
import { ConfirmHost } from '../studio/ui/ConfirmHost';

type Item = {
  to: string;
  label: string;
  /** Kurzname für die Leiste unten auf dem Handy */
  short?: string;
  icon: typeof Menu;
  external?: boolean;
  /** weitere Pfade, bei denen der Eintrag markiert bleibt */
  also?: string;
};


/**
 * Eine einzige Quelle für das Menü: Seitenleiste (ab Tablet) und Leiste unten (Handy)
 * lesen beide hieraus, damit sie nie auseinanderlaufen.
 */
type Group = { title: string; items: Item[] };

const GROUPS: Group[] = [
  {
    title: 'Studio',
    items: [
      { to: '/admin/studio', label: 'Redaktionsplan', short: 'Plan', icon: CalendarCheck, also: '/admin/studio/folge/' },
      { to: '/admin/studio/themenfinder', label: 'Themen suchen', short: 'Themen', icon: Sparkles },
      { to: '/admin/studio/archiv', label: 'Archiv', short: 'Archiv', icon: History },
      { to: '/admin/studio/bericht', label: 'Zahlen', icon: PieChart },
      { to: '/admin/studio/gastauftritte', label: 'Gastauftritte', icon: Users },
      { to: '/admin/studio/einstellungen', label: 'Einstellungen', icon: Settings },
    ],
  },
  {
    title: 'Webseite',
    items: [
      { to: '/admin/transcriptions', label: 'Transkripte', icon: FileText },
      { to: '/admin/links', label: 'Links', icon: LinkIcon },
      { to: '/admin/analytics', label: 'Besucher', icon: BarChart3 },
      { to: '/admin/sync-episodes', label: 'Folgen-Abgleich', icon: RefreshCw },
      { to: '/admin/backup', label: 'Backup', icon: DatabaseBackup },
      { to: '/episoden', label: 'Webseite ansehen', icon: ExternalLink, external: true },
    ],
  },
];

const ALL = GROUPS.flatMap(g => g.items);
/** Feste Reihenfolge, damit kein Knopf unter dem Daumen wandert */
const PRIMARY = ALL.filter(i => i.short);

function isActive(item: Item, pathname: string) {
  return pathname === item.to || (item.also !== undefined && pathname.startsWith(item.also));
}

const rowClass = (active: boolean) =>
  `relative flex min-h-[44px] w-full items-center gap-3 rounded-control px-3 text-sm transition-colors md:min-h-[38px] ${
    active ? 'font-medium text-studio-on-accent' : 'text-studio-muted hover:bg-studio-field hover:text-studio-ink'
  }`;

function NavItem({ item, pathname, onNavigate }: { item: Item; pathname: string; onNavigate?: () => void }) {
  const Icon = item.icon;
  const active = isActive(item, pathname);
  const content = (
    <>
      <Icon className={"h-4 w-4 shrink-0"} aria-hidden />
      <span className="truncate">{item.label}</span>
    </>
  );
  return item.external ? (
    <a href={item.to} target="_blank" rel="noreferrer" className={rowClass(false)}>
      {content} <ExternalLink className="ml-auto h-3.5 w-3.5 shrink-0" aria-label="öffnet neuen Tab" />
    </a>
  ) : (
    <Link to={item.to} onClick={onNavigate} aria-current={active ? 'page' : undefined} className={rowClass(active)}>{content}</Link>
  );
}

function NavGroup({ group, onNavigate }: { group: Group; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  return (
    <div>
      <p className="px-3 pb-1.5 text-xs font-medium text-studio-muted">{group.title}</p>
      <ul className="space-y-0.5">
        {group.items.map(item => (
          <li key={`${item.to}|${item.label}`}><NavItem item={item} pathname={pathname} onNavigate={onNavigate} /></li>
        ))}
      </ul>
    </div>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const nav = useRef<HTMLElement>(null);
  const { box, moving } = useSlider(nav, '[aria-current="page"]');
  return (
    <nav ref={nav} className="relative flex-1 space-y-5 overflow-y-auto px-3 py-3" aria-label="Admin-Menü">
      {/* space-y gilt nicht für die erste Gruppe, deshalb der Behälter ohne Höhe */}
      <div className="!m-0 h-0"><Slider box={box} moving={moving} className="rounded-control bg-studio-accent" /></div>
      <div className="!m-0 space-y-5">{GROUPS.map(g => <NavGroup key={g.title} group={g} onNavigate={onNavigate} />)}</div>
    </nav>
  );
}

export default function AdminLayout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  // Die Wahl bleibt in diesem Browser gespeichert
  const [dark, setDark] = useState(() => localStorage.getItem('studio-theme') === 'dark');
  useEffect(() => localStorage.setItem('studio-theme', dark ? 'dark' : 'light'), [dark]);

  // „Mehr“ schließt sich bei jedem Seitenwechsel
  useEffect(() => setMoreOpen(false), [pathname]);

  const handleSignOut = async () => {
    try {
      await signOut();
      navigate('/');
    } catch (error) {
      console.error('Sign out failed:', error);
    }
  };

  const brand = (
    <Link to="/admin/studio" className="flex items-center gap-2 text-base font-semibold text-studio-ink">
      <Mic2 className="h-5 w-5 text-studio-accent" aria-hidden /> Studio
    </Link>
  );

  const footer = (
    <div className="border-t border-studio-line px-3 py-3">
      {user?.email && <p className="truncate px-3 pb-1 text-xs text-studio-muted" title={user.email}>{user.email}</p>}
      <button type="button" role="switch" aria-checked={dark} onClick={() => setDark(!dark)} className={rowClass(false)}>
        <Moon className="h-4 w-4" aria-hidden /> Dunkles Design
        <span aria-hidden className={`ml-auto flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-colors ${dark ? 'border-studio-accent bg-studio-accent' : 'border-studio-line bg-studio-field'}`}>
          <span className={`h-3.5 w-3.5 rounded-full transition-transform ${dark ? 'translate-x-4 bg-studio-on-accent' : 'bg-studio-muted'}`} />
        </span>
      </button>
      <button type="button" onClick={handleSignOut} className={rowClass(false)}>
        <LogOut className="h-4 w-4" /> Abmelden
      </button>
    </div>
  );

  const moreActive = !PRIMARY.some(i => isActive(i, pathname));

  return (
    <div data-theme={dark ? 'dark' : 'light'} className="studio min-h-screen bg-studio-page text-studio-ink">
      {/* Ab Tablet: feste Leiste links */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-studio-line bg-studio-nav md:flex">
        <div className="flex h-14 shrink-0 items-center px-6">{brand}</div>
        <NavList />
        {footer}
      </aside>

      {/* Handy: Leiste unten mit den vier häufigsten Zielen und „Mehr“ */}
      <nav
        aria-label="Hauptmenü"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-studio-line bg-studio-nav md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {PRIMARY.map(item => {
          const Icon = item.icon;
          const active = isActive(item, pathname);
          return (
            <Link key={item.to} to={item.to}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs ${active ? 'text-studio-accent' : 'text-studio-muted'}`}>
              <Icon className="h-5 w-5" /> {item.short}
            </Link>
          );
        })}
        <button onClick={() => setMoreOpen(true)} aria-label="Weitere Seiten"
          className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs ${moreActive ? 'text-studio-accent' : 'text-studio-muted'}`}>
          <Menu className="h-5 w-5" /> Mehr
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Alle Seiten">
          <button aria-label="Menü schließen" className="absolute inset-0 bg-black/60" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-2xl border-t border-studio-line bg-studio-nav">
            <div className="flex items-center justify-between px-5 pt-3">
              {brand}
              <button onClick={() => setMoreOpen(false)} aria-label="Menü schließen"
                className="flex h-11 w-11 items-center justify-center rounded-control hover:bg-studio-field">
                <X className="h-6 w-6" />
              </button>
            </div>
            <NavList onNavigate={() => setMoreOpen(false)} />
            {footer}
          </div>
        </div>
      )}

      <Toaster />
      <ConfirmHost />

      <div className={`min-h-screen pb-24 md:pb-0 md:pl-60`}>
        {/* Seiten werden nachgeladen: Menü bleibt stehen, nur der Inhalt wartet */}
        <Suspense fallback={<div className="p-8 text-sm text-studio-muted">Lädt …</div>}>
          <Outlet />
        </Suspense>
      </div>
    </div>
  );
}
