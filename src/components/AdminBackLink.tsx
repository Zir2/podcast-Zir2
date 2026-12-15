import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

/** Zurück zur Dashboard-Übersicht – oben auf jeder Admin-Unterseite. */
export default function AdminBackLink() {
  return (
    <Link
      to="/admin"
      className="inline-flex items-center gap-2 text-sm text-cyan-400 hover:text-cyan-300 transition-colors mb-6"
    >
      <ArrowLeft className="h-4 w-4" />
      Zurück zum Dashboard
    </Link>
  );
}
