import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

/** Zurück zur Dashboard-Übersicht – oben auf jeder Admin-Unterseite, gleicher Knopf wie bei „Alle Episoden“. */
export default function AdminBackLink() {
  return (
    <Link
      to="/admin"
      className="mb-6 inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm text-slate-200 hover:border-cyan-400/50 hover:text-cyan-300 transition-colors"
    >
      <ArrowLeft className="h-4 w-4" />
      Zurück zum Dashboard
    </Link>
  );
}
