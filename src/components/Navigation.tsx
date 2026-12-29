import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';

export default function Navigation() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const location = useLocation();
  const isHomePage = location.pathname === '/';
  // Die Links stehen auf der Startseite, in der Episodenliste und auf den Folgenseiten
  const showLinks = isHomePage || location.pathname === '/episoden' || location.pathname.startsWith('/episode/');

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 40);
    };

    window.addEventListener('scroll', handleScroll);
    handleScroll();

    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const navLinks = [
    { href: '#hero', label: 'Home', type: 'anchor' },
    { href: '#episode', label: 'Neueste Folge', type: 'anchor' },
    { href: '#subscribe', label: 'Abonnieren', type: 'anchor' },
    { href: '#hosts', label: 'Hosts', type: 'anchor' },
    { href: '#topics', label: 'Themen', type: 'anchor' },
    { href: '/episoden', label: 'Alle Folgen', type: 'page' },
  ];

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    setMobileMenuOpen(false);
    if (href.startsWith('/')) {
      window.scrollTo({ top: 0 });
      return;
    }
    // Von anderen Seiten uebernimmt der Link; die Startseite scrollt dann selbst
    if (!isHomePage) return;

    e.preventDefault();
    const target = document.querySelector(href);
    if (target) {
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' });
    }
  };

  const renderLink = (link: (typeof navLinks)[number], className: string) => (
    <Link
      key={link.href}
      to={link.type === 'page' ? link.href : `/${link.href}`}
      onClick={(e) => handleNavClick(e, link.href)}
      aria-current={location.pathname === link.href ? 'page' : undefined}
      className={`whitespace-nowrap text-sm font-medium transition-colors hover:text-cyan-300 ${
        location.pathname === link.href ? 'text-cyan-300' : 'text-slate-300'
      } ${className}`}
    >
      {link.label}
    </Link>
  );

  // Ganz oben auf der Startseite nur die Links, ab dem ersten Scrollen die Leiste
  const showBranding = isScrolled || !isHomePage;
  const solid = showBranding || mobileMenuOpen;

  return (
    <nav className="pointer-events-none fixed inset-x-0 top-3 z-50 px-3 sm:top-4 sm:px-4">
      <div
        // Das Burger-Menue klappt ohne Animation auf und zu. Die Rundung darf nie
        // uebergehen, sonst verformt sich die Leiste zu einem Oval.
        className={`pointer-events-auto mx-auto w-full border px-4 ${
          mobileMenuOpen
            ? 'rounded-3xl'
            : 'rounded-full transition-[max-width,background-color,border-color,box-shadow] duration-500 ease-out motion-reduce:transition-none'
        } ${
          solid
            ? 'max-w-4xl border-white/10 bg-card-bg/70 shadow-[0_10px_30px_rgb(0_0_0/0.35)] backdrop-blur-xl'
            : 'max-w-6xl border-transparent bg-transparent'
        }`}
      >
        <div className="flex items-center justify-between h-12">
          <Link to="/" aria-label="Zur Startseite" className="flex items-center gap-3">
            <div className={`flex h-8 w-8 items-center justify-center rounded-full bg-cyan-500/10 ring-1 ring-cyan-400/30 text-cyan-300 font-semibold tracking-tight text-sm transition-all duration-500 ${
              showBranding ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-4 pointer-events-none'
            }`}>
              ZR
            </div>
            <span className={`text-white font-medium transition-all duration-500 ${
              showBranding ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-4 pointer-events-none'
            }`}>Zukunft ist relativ</span>
          </Link>

          <div className="hidden md:flex items-center space-x-4 lg:space-x-8">
            {showLinks && navLinks.map((link) => renderLink(link, ''))}
          </div>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-md text-slate-300 hover:text-cyan-300 hover:bg-white/5 transition-colors"
            aria-label="Menü"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden pb-4">
            <div className="flex flex-col space-y-3">
              {showLinks && navLinks.map((link) => renderLink(link, 'py-2'))}
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
