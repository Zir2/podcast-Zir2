import { useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../api.ts';
import { errorText, fmtDate, useChannels, useLoad } from '../data.ts';
import { ChannelTag, ErrorText } from '../components/bits.tsx';
import { btnPrimary, btnSecondary, card, input } from '../ui.ts';
import { PLATFORM_LABELS } from '../../shared/planning.ts';
import { INSIGHT_METRICS, INSIGHT_METRIC_LABELS, type InsightMetric, type InsightSnapshot } from '../../shared/ai.ts';

const today = () => new Date().toISOString().slice(0, 10);
const fmtNum = (n: number | null) => (n === null ? '–' : n.toLocaleString('de-DE'));

// Veraenderung zum vorigen Stand mit Wert (Liste ist neueste zuerst).
function delta(rows: InsightSnapshot[], i: number, m: InsightMetric): string {
  const cur = rows[i][m];
  if (cur === null) return '';
  const prev = rows.slice(i + 1).find((r) => r[m] !== null)?.[m];
  if (prev === undefined || prev === null) return '';
  const d = cur - prev;
  return d === 0 ? '±0' : `${d > 0 ? '+' : '−'}${Math.abs(d).toLocaleString('de-DE')}`;
}

// Insights von Hand (Spec): keine Plattform-Anbindung - Zahlen werden abgelesen
// und eingetragen. Ein Stand je Kanal und Tag.
export function InsightsPage() {
  const { id } = useParams();
  const { channels, colors } = useChannels(id);
  const list = useLoad<{ insights: InsightSnapshot[] }>(`/projects/${id}/insights`);
  const [channelId, setChannelId] = useState('');
  const [day, setDay] = useState(today());
  const [values, setValues] = useState<Record<InsightMetric, string>>({ followers: '', views: '', likes: '', comments: '', shares: '' });
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const rows = list.data?.insights ?? [];
  const groups = [
    ...channels.map((c) => ({ key: c.id, channel: c, rows: rows.filter((r) => r.channel_id === c.id) })),
    { key: 'none', channel: null, rows: rows.filter((r) => r.channel_id === null) },
  ].filter((g) => g.rows.length > 0);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setErr(''); setMsg('');
    try {
      const body = Object.fromEntries(INSIGHT_METRICS.map((m) => [m, values[m].trim() || null]));
      const r = await api<{ replaced: boolean }>(`/projects/${id}/insights`, { method: 'POST', body: { ...body, channel_id: channelId, measured_on: day, note } });
      setMsg(r.replaced ? 'Stand für diesen Tag ersetzt.' : 'Eingetragen.');
      setValues({ followers: '', views: '', likes: '', comments: '', shares: '' });
      setNote('');
      list.reload();
    } catch (ex) {
      setErr(errorText(ex, 'Eintragen fehlgeschlagen.'));
    }
  };

  const remove = async (row: InsightSnapshot) => {
    if (!window.confirm(`Stand vom ${fmtDate(row.measured_on)} löschen?`)) return;
    try {
      await api(`/projects/${id}/insights/${row.id}`, { method: 'DELETE' });
      list.reload();
    } catch (ex) {
      setErr(errorText(ex, 'Löschen fehlgeschlagen.'));
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-semibold">Insights</h1>
        <p className="text-sm text-muted-foreground">Stella ist mit keiner Plattform verbunden. Zahlen aus der App ablesen und hier eintragen – etwa einmal pro Woche. Am selben Tag erneut eintragen ersetzt den Stand.</p>
      </div>

      <form onSubmit={save} className={`${card} flex flex-col gap-3`} aria-label="Stand eintragen">
        <h2 className="font-semibold">Stand eintragen</h2>
        {channels.length === 0 && <p className="text-sm text-muted-foreground">Lege zuerst unter „Kanäle“ ein Konto an.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">Kanal
            <select className={input} required value={channelId} onChange={(e) => setChannelId(e.target.value)}>
              <option value="">– wählen –</option>
              {channels.map((c) => <option key={c.id} value={c.id}>{PLATFORM_LABELS[c.platform]}: {c.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">Datum
            <input className={input} type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
        </div>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-5">
          {INSIGHT_METRICS.map((m) => (
            <label key={m} className="flex flex-col gap-1 text-sm">{INSIGHT_METRIC_LABELS[m]}
              <input className={`${input} font-mono`} inputMode="numeric" value={values[m]} onChange={(e) => setValues({ ...values, [m]: e.target.value })} />
            </label>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-sm">Notiz (optional)
          <input className={input} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. Clip zu Folge 33 ging viral" />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={btnPrimary} disabled={!channelId}><Plus className="h-4 w-4" aria-hidden /> Eintragen</button>
          {msg && <span className="text-sm text-success">{msg}</span>}
          <ErrorText text={err || list.error} />
        </div>
      </form>

      {list.data && groups.length === 0 && <p className="text-muted-foreground">Noch keine Zahlen eingetragen.</p>}
      {groups.map((g) => (
        <section key={g.key} className={`${card} flex flex-col gap-2`} aria-label={g.channel ? `Verlauf ${g.channel.name}` : 'Verlauf ohne Kanal'}>
          <h2 className="font-semibold flex items-center gap-2">
            {g.channel ? <><ChannelTag platform={g.channel.platform} color={colors[g.channel.id]} /> {g.channel.name}</> : 'Gelöschte Kanäle'}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Datum</th>
                  {INSIGHT_METRICS.map((m) => <th key={m} className="py-2 pr-3 font-medium text-right">{INSIGHT_METRIC_LABELS[m]}</th>)}
                  <th className="py-2 pr-3 font-medium">Notiz</th>
                  <th className="py-2"><span className="sr-only">Löschen</span></th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r, i) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(r.measured_on)}</td>
                    {INSIGHT_METRICS.map((m) => {
                      const d = delta(g.rows, i, m);
                      return (
                        <td key={m} className="py-2 pr-3 text-right font-mono whitespace-nowrap">
                          {fmtNum(r[m])}
                          {d && <span className={`block text-xs ${d.startsWith('+') ? 'text-success' : d.startsWith('−') ? 'text-danger' : 'text-muted-foreground'}`}>{d}</span>}
                        </td>
                      );
                    })}
                    <td className="py-2 pr-3 text-muted-foreground">{r.note}</td>
                    <td className="py-2 text-right">
                      <button type="button" className={btnSecondary} onClick={() => void remove(r)} aria-label={`Stand vom ${fmtDate(r.measured_on)} löschen`}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
