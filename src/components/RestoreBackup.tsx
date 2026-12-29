import { useState } from 'react';
import { Upload } from 'lucide-react';
import { Button, Checkbox, Field, Notice, Section } from '../studio/ui';
import { confirmDialog } from '../studio/ui/confirm';
import { api } from '../lib/api';
import { BACKUP_TABLES, BACKUP_FORMAT, type BackupFile, type BackupTable } from '../../shared/backupTables';

export default function RestoreBackup({ labels }: { labels: Record<BackupTable, string> }) {
  const [backup, setBackup] = useState<BackupFile | null>(null);
  const [replace, setReplace] = useState(false);
  const [running, setRunning] = useState(false);
  const [counts, setCounts] = useState<Partial<Record<BackupTable, number>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const readFile = async (file: File | undefined) => {
    setBackup(null);
    setError(null);
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as BackupFile;
      if (data?.format !== BACKUP_FORMAT || !data.tables) throw new Error();
      setBackup(data);
    } catch {
      setError('Das ist keine Backup-Datei von dieser Seite.');
    }
  };

  const restore = async () => {
    if (!backup) return;
    const date = new Date(backup.created_at).toLocaleString('de-DE');
    const message = replace
      ? `Die vorhandenen Daten werden durch den Stand vom ${date} ersetzt. Das lässt sich nicht rückgängig machen.`
      : `Den Stand vom ${date} einspielen?`;
    if (!(await confirmDialog(message, 'Einspielen'))) return;

    setRunning(true);
    setError(null);
    try {
      const result = await api<{ counts: Record<BackupTable, number> }>('/admin/import', {
        method: 'POST',
        body: { backup, replace },
      });
      setCounts(result.counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import fehlgeschlagen');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Section title="Wiederherstellen">
      {counts ? (
        <>
          <Notice kind="success">Eingespielt. Alle Anmeldungen sind beendet, dein Passwort bleibt gleich.</Notice>
          <ul className="divide-y divide-studio-line rounded-surface border border-studio-line text-sm">
            {BACKUP_TABLES.filter((t) => counts[t]).map((t) => (
              <li key={t} className="flex items-center justify-between px-4 py-2">
                <span>{labels[t]}</span>
                <span className="tabular-nums text-studio-muted">{counts[t]} Zeilen</span>
              </li>
            ))}
          </ul>
          <Button variant="primary" onClick={() => window.location.assign('/login')}>
            Neu anmelden
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-studio-muted">
            Spielt eine Backup-Datei ein, auch eine aus dem alten System. Geht dabei etwas schief, bleibt alles wie es
            ist. Studio-Schlüssel für den Connector müssen danach neu erzeugt werden.
          </p>
          <Field label="Backup-Datei" htmlFor="backup-file">
            <input
              id="backup-file"
              type="file"
              accept="application/json,.json"
              disabled={running}
              onChange={(e) => readFile(e.target.files?.[0])}
              className="block w-full text-sm"
            />
          </Field>
          {backup && (
            <p className="text-sm text-studio-muted">
              Stand vom {new Date(backup.created_at).toLocaleString('de-DE')} mit{' '}
              {backup.tables.episodes?.length ?? 0} Folgen.
            </p>
          )}
          <Checkbox label="Vorhandene Daten ersetzen" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          <Button variant="primary" icon={Upload} busy={running} disabled={!backup} onClick={restore}>
            {running ? 'Wird eingespielt …' : 'Einspielen'}
          </Button>
          {error && <Notice kind="error">{error}</Notice>}
        </>
      )}
    </Section>
  );
}
