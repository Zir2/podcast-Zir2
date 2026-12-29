import { useState } from 'react';
import RestoreBackup from '../components/RestoreBackup';
import { DatabaseBackup, Loader2 } from 'lucide-react';
import { Page, PageHeader, Notice, Button, Section } from '../studio/ui';
import { BACKUP_TABLES, BackupTable, createBackup, downloadBackup } from '../lib/backupService';

const TABLE_LABELS: Record<BackupTable, string> = {
  admin_users: 'Admins',
  episodes: 'Folgen',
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
  studio_ai_models: 'Studio: KI-Modelle',
  studio_ai_usage: 'Studio: KI-Aufrufe pro Tag',
  studio_prompt_templates: 'Studio: Prompt-Vorlagen',
  studio_runs: 'Studio: KI-Aufträge',
  studio_packages: 'Studio: Folgen-Pakete',
  studio_guides: 'Studio: Persönliche Vorbereitungen',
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
    <Page>
      <PageHeader title="Backup" description="Alle Inhalte der Datenbank als JSON-Datei herunterladen oder wieder einspielen." />
      <Section>
        <div className="grid gap-6 text-sm md:grid-cols-2">
          <div>
            <h2 className="mb-2 font-semibold">Enthalten</h2>
            <p className="text-studio-muted">
              Folgen, Transkripte, Links, Admins, das RSS-Sync-Protokoll, alle Analytics-Daten und das Studio (Redaktionsplan, Pakete, Clips, Social Media, Gäste mit Einwilligungs-Protokoll).
            </p>
          </div>
          <div>
            <h2 className="mb-2 font-semibold">Nicht enthalten</h2>
            <ul className="space-y-1 text-studio-muted">
              <li>Passwörter: Beim Wiederherstellen bleiben die hier gesetzten erhalten. Wer noch keins hat, bekommt es per <code>node cli.mjs admin-password</code>.</li>
              <li>Datenbank-Struktur: liegt als Migrationen im Repository (<code>db/migrations</code>).</li>
              <li>Newsletter-Kontakte: liegen bei Brevo.</li>
              <li>Unterschriebene Einwilligungsformulare der Gäste: liegen in der Datenbank (Tabelle studio_files) und sind im Postgres-Backup von Coolify enthalten, nicht in dieser Datei.</li>
            </ul>
          </div>
        </div>
        <Notice kind="warning">
          Die Datei enthält personenbezogene Daten (Admin-E-Mail-Adressen, Tracking-Daten). Bewahre sie sicher auf und lege sie nicht ins Git-Repository.
        </Notice>
        <Button variant="primary" icon={DatabaseBackup} busy={running} onClick={handleBackup}>
          {running ? 'Backup läuft …' : 'Backup erstellen'}
        </Button>
        {started && (
          <ul className="divide-y divide-studio-line rounded-surface border border-studio-line text-sm">
            {BACKUP_TABLES.map(table => {
              const count = progress[table];
              return (
                <li key={table} className="flex items-center justify-between px-4 py-2">
                  <span>{TABLE_LABELS[table]}</span>
                  {count !== undefined ? <span className="tabular-nums text-studio-muted">{count} Zeilen</span>
                    : running ? <Loader2 className="h-4 w-4 animate-spin text-studio-muted" />
                    : <span className="text-studio-muted">–</span>}
                </li>
              );
            })}
          </ul>
        )}
        {filename && <Notice kind="success">Backup erstellt: {filename}</Notice>}
        {error && <Notice kind="error">Backup fehlgeschlagen: {error}</Notice>}
      </Section>
      <RestoreBackup labels={TABLE_LABELS} />
    </Page>
  );
}
