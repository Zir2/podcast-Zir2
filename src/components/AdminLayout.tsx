import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  DatabaseBackup,
  ExternalLink,
  FileText,
  History,
  Link as LinkIcon,
  LogOut,
  Menu,
  Mic2,
  PieChart,
  RefreshCw,
  Send,
  Settings,
  Sparkles,
  Star,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { HANDOFF_TARGET_LABELS, loadHandoffTargets } from '../studio/social';

type Item = {
  to: string;
  label: string;
  /** Kurzname für die Leiste unten auf dem Handy */
  short?: string;
  icon: typeof Menu;
  external?: boolean;
  /** weitere Pfade, bei denen der Eintrag markiert bleibt */
  also?: string;
  /** Verweis (z. B. „Einrichten“), wird nie als aktive Seite markiert */
  hint?: boolean;
};


/**
 * Eine einzige Quelle für das Menü: Seitenleiste (ab Tablet) und Leiste unten (Handy)
 * lesen beide hieraus, damit sie nie auseinanderlaufen.
 */
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Studio',
    items: [
      { to: '/admin/studio', label: 'Redaktionsplan', short: 'Plan', icon: CalendarCheck, also: '/admin/studio/folge/' },
      { to: '/admin/studio/themenfinder', label: 'Themen suchen', short: 'Themen', icon: Sparkles },
      { to: '/admin/studio/kalender', label: 'Social-Media-Kalender', short: 'Kalender', icon: CalendarDays },
      { to: '/admin/studio/archiv', label: 'Alte Folgen durchsuchen', short: 'Archiv', icon: History },
      { to: '/admin/studio/bericht', label: 'Zahlen & Bericht', icon: PieChart },
      { to: '/admin/studio/gastauftritte', label: 'Gastauftritte', icon: Users },
      { to: '/admin/studio/einstellungen', label: 'Einstellungen', icon: Settings },
    ],
  },
  {
    title: 'Webseite',
    items: [
      { to: '/admin/transcriptions', label: 'Transkripte', icon: FileText },
      { to: '/admin/links', label: 'Links', icon: LinkIcon },
      { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/admin/sync-episodes', label: 'Episoden-Sync', icon: RefreshCw },
      { to: '/admin/backup', label: 'Backup', icon: DatabaseBackup },
      { to: '/episoden', label: 'Webseite ansehen', icon: ExternalLink, external: true },
    ],
  },
];

const ALL = GROUPS.flatMap(g => g.items);
/** Feste Reihenfolge, damit kein Knopf unter dem Daumen wandert */
const PRIMARY = ALL.filter(i => i.short);

function isActive(item: Item, pathname: string) {
  if (item.hint) return false;
  return pathname === item.to || (item.also !== undefined && pathname.startsWith(item.also));
}

const rowClass = (active: boolean) =>
  `flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm transition-colors ${
    active ? 'bg-cyan-400/10 text-cyan-200' : 'text-slate-300 hover:bg-white/5 hover:text-white'
  }`;

type Group = { title: string; items: Item[] };

function NavList({ onNavigate, extra }: { onNavigate?: () => void; extra?: Group[] }) {
  const { pathname } = useLocation();
  // Eigene Bereiche nach „Studio“: erst Stella, dann Postiz, danach „Webseite“
  const groups = extra && extra.length ? [GROUPS[0], ...extra, ...GROUPS.slice(1)] : GROUPS;
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Admin-Menü">
      {groups.map(g => (
        <div key={g.title}>
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g.title}</p>
          <ul className="space-y-0.5">
            {g.items.map(item => {
              const Icon = item.icon;
              return (
                <li key={`${item.to}|${item.label}`}>
                  {item.external ? (
                    <a href={item.to} target="_blank" rel="noreferrer" className={rowClass(false)}>
                      <Icon className="h-4 w-4 shrink-0" /> {item.label}
                    </a>
                  ) : (
                    <NavLink to={item.to} end onClick={onNavigate} className={() => rowClass(isActive(item, pathname))}>
                      <Icon className="h-4 w-4 shrink-0" /> {item.label}
                    </NavLink>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export default function AdminLayout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [handoffGroups, setHandoffGroups] = useState<Group[]>([]);

  useEffect(() => {
    let alive = true;
    // Stella und Postiz im Menü: eingerichtet → öffnen (neuer Tab; Stella über die
    // Einmal-Anmeldung /admin/stella), sonst Verweis auf die Einstellungen.
    loadHandoffTargets().then(targets => {
      if (!alive) return;
      setHandoffGroups((['stella', 'postiz'] as const).map(key => {
        const name = HANDOFF_TARGET_LABELS[key];
        const icon = key === 'stella' ? Star : Send;
        const t = targets.find(x => x.target === key && x.configured && x.url);
        const item: Item = !t
          ? { to: '/admin/studio/einstellungen', label: 'Einrichten …', icon, hint: true }
          : { to: key === 'stella' && t.sso ? '/admin/stella' : t.url!, label: `${name} öffnen`, icon, external: true };
        // Anleitung immer sichtbar, auch solange das Werkzeug noch nicht eingerichtet ist
        const guide: Item = { to: `/admin/anleitung/${key}`, label: 'Anleitung', icon: BookOpen };
        return { title: name, items: [item, guide] };
      }));
    });
    return () => {
      alive = false;
    };
  }, []);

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
    <Link to="/admin/studio" className="flex items-center gap-2 text-lg font-bold">
      <Mic2 className="h-5 w-5 text-cyan-300" />
      <span className="bg-gradient-to-r from-white via-cyan-200 to-cyan-400 bg-clip-text text-transparent">Studio</span>
    </Link>
  );

  const footer = (
    <div className="border-t border-white/10 px-3 py-3">
      {user?.email && <p className="truncate px-3 pb-1 text-xs text-slate-500" title={user.email}>{user.email}</p>}
      <button onClick={handleSignOut} className={rowClass(false) + ' w-full'}>
        <LogOut className="h-4 w-4" /> Abmelden
      </button>
    </div>
  );

  const moreActive = !PRIMARY.some(i => isActive(i, pathname));

  return (
    <div className="min-h-screen bg-page-bg text-white">
      {/* Ab Tablet: feste Leiste links */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-white/10 bg-slate-950/80 backdrop-blur md:flex">
        <div className="flex h-16 items-center px-6">{brand}</div>
        <NavList extra={handoffGroups} />
        {footer}
      </aside>

      {/* Handy: Leiste unten mit den vier häufigsten Zielen und „Mehr“ */}
      <nav
        aria-label="Hauptmenü"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-white/10 bg-slate-950/95 backdrop-blur md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {PRIMARY.map(item => {
          const Icon = item.icon;
          const active = isActive(item, pathname);
          return (
            <Link key={item.to} to={item.to}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] ${active ? 'text-cyan-300' : 'text-slate-400'}`}>
              <Icon className="h-5 w-5" /> {item.short}
            </Link>
          );
        })}
        <button onClick={() => setMoreOpen(true)} aria-label="Weitere Seiten"
          className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] ${moreActive ? 'text-cyan-300' : 'text-slate-400'}`}>
          <Menu className="h-5 w-5" /> Mehr
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Alle Seiten">
          <button aria-label="Menü schließen" className="absolute inset-0 bg-black/60" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-2xl border-t border-white/10 bg-slate-950">
            <div className="flex items-center justify-between px-5 pt-3">
              {brand}
              <button onClick={() => setMoreOpen(false)} aria-label="Menü schließen"
                className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-white/10">
                <X className="h-6 w-6" />
              </button>
            </div>
            <NavList onNavigate={() => setMoreOpen(false)} extra={handoffGroups} />
            {footer}
          </div>
        </div>
      )}

      <div className="pb-24 md:pb-0 md:pl-60">
        {/* Seiten werden nachgeladen: Menü bleibt stehen, nur der Inhalt wartet */}
        <Suspense fallback={<div className="p-8 text-sm text-slate-400">Lädt …</div>}>
          <Outlet />
        </Suspense>
      </div>
    </div>
  );
}
