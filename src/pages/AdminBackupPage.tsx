import { useState } from 'react';
import { AlertTriangle, CheckCircle2, DatabaseBackup, Download, Loader2 } from 'lucide-react';
import AdminNav from '../components/AdminNav';
import GalaxyBackground from '../components/GalaxyBackground';
import { BACKUP_TABLES, BackupTable, createBackup, downloadBackup } from '../lib/backupService';
import AdminBackLink from '../components/AdminBackLink';

const TABLE_LABELS: Record<BackupTable, string> = {
  admin_users: 'Admins',
  episodes: 'Episoden',
  episode_transcriptions: 'Transkripte',
  episode_links: 'Links',
  rss_sync_log: 'RSS-Sync-Protokoll',
  analytics_sessions: 'Analytics: Sitzungen',
  analytics_page_views: 'Analytics: Seitenaufrufe',
  analytics_events: 'Analytics: Ereignisse',
  studio_members: 'Redaktionsplan: Mitglieder',
  studio_topics: 'Redaktionsplan: Themen',
  studio_approvals: 'Redaktionsplan: Freigaben',
  studio_topic_history: 'Redaktionsplan: Verlauf',
  studio_ai_settings: 'Studio: KI-Einstellungen',
  studio_prompt_templates: 'Studio: Prompt-Vorlagen',
  studio_runs: 'Studio: KI-Aufträge',
  studio_packages: 'Studio: Folgen-Pakete',
  studio_facts: 'Studio: Fakten',
  studio_transcript_segments: 'Studio: Transkript-Abschnitte',
  studio_clips: 'Studio: Clips',
  studio_social_posts: 'Studio: Social-Media-Beiträge',
  studio_stats_daily: 'Studio: Tageswerte Spotify',
  studio_guests: 'Studio: Gäste',
  studio_guest_consent_log: 'Studio: Einwilligungs-Protokoll',
  studio_appearances: 'Studio: Gastauftritte',
};

export default function AdminBackupPage() {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Partial<Record<BackupTable, number>>>({});
  const [filename, setFilename] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleBackup = async () => {
    setRunning(true);
    setProgress({});
    setFilename(null);
    setError(null);

    try {
      const backup = await createBackup((table, rowCount) =>
        setProgress((prev) => ({ ...prev, [table]: rowCount }))
      );
      setFilename(downloadBackup(backup));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup fehlgeschlagen');
    } finally {
      setRunning(false);
    }
  };

  const started = running || filename !== null || error !== null;

  return (
    <div className="min-h-screen bg-page-bg text-white">
      <GalaxyBackground />
      <AdminNav />

      <div className="relative mx-auto max-w-5xl px-6 md:px-8 py-12">
        <div className="mb-8">
          <AdminBackLink />
          <h1 className="text-3xl font-bold mb-4 bg-gradient-to-r from-white via-cyan-200 to-cyan-400 bg-clip-text text-transparent">
            Backup
          </h1>
          <p className="text-slate-400">
            Lädt alle Inhalte der Datenbank als JSON-Datei herunter.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-slate-900/40 backdrop-blur-sm p-8 space-y-6">
          <div className="grid gap-6 md:grid-cols-2 text-sm">
            <div>
              <h2 className="font-semibold text-white mb-2">Enthalten</h2>
              <p className="text-slate-400">
                Episoden, Transkripte, Links, Admins, das RSS-Sync-Protokoll, alle Analytics-Daten und das Studio (Redaktionsplan, Pakete, Clips, Social Media, Gäste mit Einwilligungs-Protokoll).
              </p>
            </div>
            <div>
              <h2 className="font-semibold text-white mb-2">Nicht enthalten</h2>
              <ul className="text-slate-400 space-y-1">
                <li>Passwörter: Nach einer Wiederherstellung setzt man sie per <code>npm run admin:password</code> neu.</li>
                <li>Datenbank-Struktur: liegt als Migrationen im Repository (<code>db/migrations</code>).</li>
                <li>Newsletter-Kontakte: liegen bei Brevo.</li>
                <li>Unterschriebene Einwilligungsformulare der Gäste: liegen in der Datenbank (Tabelle studio_files) und sind im Postgres-Backup von Coolify enthalten, nicht in dieser Datei.</li>
              </ul>
            </div>
          </div>

          <div className="flex gap-3 rounded-lg bg-amber-500/10 border border-amber-500/30 p-4 text-sm text-amber-200">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" />
            <p>
              Die Datei enthält personenbezogene Daten (Admin-E-Mail-Adressen, Tracking-Daten).
              Bewahre sie sicher auf und lege sie nicht ins Git-Repository.
            </p>
          </div>

          <button
            onClick={handleBackup}
            disabled={running}
            className="flex items-center gap-2 px-6 py-3 rounded-lg bg-cyan-500 text-slate-900 font-medium hover:bg-cyan-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {running ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <DatabaseBackup className="h-5 w-5" />
            )}
            {running ? 'Backup läuft …' : 'Backup erstellen'}
          </button>

          {started && (
            <ul className="divide-y divide-white/5 rounded-lg border border-white/10 text-sm">
              {BACKUP_TABLES.map((table) => {
                const count = progress[table];
                return (
                  <li key={table} className="flex items-center justify-between px-4 py-2">
                    <span className="text-slate-300">{TABLE_LABELS[table]}</span>
                    {count !== undefined ? (
                      <span className="text-slate-400 tabular-nums">{count} Zeilen</span>
                    ) : running ? (
                      <Loader2 className="h-4 w-4 animate-spin text-slate-500" />
                    ) : (
                      <span className="text-slate-600">–</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {filename && (
            <div className="flex gap-3 rounded-lg bg-green-500/10 border border-green-500/30 p-4 text-sm text-green-400">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <div>
                <p className="font-medium">Backup erstellt</p>
                <p className="flex items-center gap-1 text-green-300/80">
                  <Download className="h-4 w-4" />
                  {filename}
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-4 text-sm text-red-400">
              <p className="font-medium">Backup fehlgeschlagen</p>
              <p className="text-red-300/80">{error}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
