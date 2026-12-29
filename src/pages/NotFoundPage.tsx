import { Link } from 'react-router-dom';
import SEO from '../components/SEO';

export default function NotFoundPage() {
  return (
    <>
      <SEO title="Seite nicht gefunden | Zukunft ist relativ" noindex />
      <main className="flex min-h-screen flex-col items-center justify-center bg-page-bg px-6 text-center text-white">
        <h1 className="text-3xl font-semibold">Diese Seite gibt es nicht.</h1>
        <p className="mt-3 text-slate-300">Die Zukunft ist relativ, die Adresse leider nicht.</p>
        <Link
          to="/episoden"
          className="marke-rahmen mt-6 inline-flex min-h-11 items-center rounded-full border border-cyan-400/50 px-5 text-sm font-medium"
        >
          Zu allen Folgen
        </Link>
      </main>
    </>
  );
}
