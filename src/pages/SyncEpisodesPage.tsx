import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Page, PageHeader, Notice, Button, Section } from '../studio/ui';
import { syncRSSFeed, SyncResult } from '../lib/episodesService';

export default function SyncEpisodesPage() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSync = async () => {
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const syncResult = await syncRSSFeed();
      setResult(syncResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Der Abgleich ist fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Page>
      <PageHeader title="Episoden-Abgleich" description="Holt neue Folgen aus dem RSS-Feed auf die Webseite." />
      <Section>
        <Button variant="primary" icon={RefreshCw} busy={loading} onClick={handleSync}>
          {loading ? 'Gleicht ab …' : 'Jetzt abgleichen'}
        </Button>
        {result && (
          <Notice kind="success">
            <p className="font-medium">Abgleich fertig</p>
            <p>{result.details.episodesAdded} neu, {result.details.episodesUpdated} aktualisiert, {result.details.episodesTotal} insgesamt.</p>
          </Notice>
        )}
        {result && result.details.errors.length > 0 && (
          <Notice kind="warning">
            <ul className="list-inside list-disc">{result.details.errors.map((err, i) => <li key={i}>{err}</li>)}</ul>
          </Notice>
        )}
        {error && <Notice kind="error">{error}</Notice>}
      </Section>
    </Page>
  );
}
