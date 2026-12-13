import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LogOut, FileText, Link as LinkIcon, LayoutDashboard, BarChart3, CalendarCheck } from 'lucide-react';

const LINKS = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin/studio', label: 'Redaktionsplan', icon: CalendarCheck },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/admin/transcriptions', label: 'Transkripte', icon: FileText },
  { to: '/admin/links', label: 'Links', icon: LinkIcon },
];

export default function AdminNav() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const handleSignOut = async () => {
    try {
      await signOut();
      navigate('/');
    } catch (error) {
      console.error('Sign out failed:', error);
    }
  };

  const linkClass = (to: string) =>
    `flex items-center gap-2 whitespace-nowrap transition-colors px-3 py-2 rounded-lg hover:bg-white/5 ${
      pathname === to ? 'text-white bg-white/5' : 'text-slate-300 hover:text-white'
    }`;

  return (
    <nav className="border-b border-white/10 bg-slate-900/60 backdrop-blur-sm">
      <div className="mx-auto max-w-7xl px-4 md:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center gap-8">
            <Link
              to="/admin"
              className="text-lg font-bold bg-gradient-to-r from-white via-cyan-200 to-cyan-400 bg-clip-text text-transparent"
            >
              Admin Panel
            </Link>

            <div className="hidden md:flex items-center gap-4">
              {LINKS.map(({ to, label, icon: Icon }) => (
                <Link key={to} to={to} className={linkClass(to)}>
                  <Icon className="h-4 w-4" />
                  {label}
                </Link>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-4">
            {user?.email && (
              <span className="text-sm text-slate-400 hidden md:block">
                {user.email}
              </span>
            )}
            <button
              onClick={handleSignOut}
              className="flex items-center gap-2 text-slate-300 hover:text-white transition-colors px-3 py-2 rounded-lg hover:bg-white/5"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Abmelden</span>
            </button>
          </div>
        </div>

        {/* Handy: Links als waagerecht scrollbare Leiste */}
        <div className="md:hidden -mx-4 px-4 pb-3 flex gap-2 overflow-x-auto text-sm">
          {LINKS.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} className={linkClass(to)}>
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}
