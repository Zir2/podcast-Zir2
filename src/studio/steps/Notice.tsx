/** Fehler- und Erfolgsmeldung eines Schritts. */
export default function Notice({ error, notice }: { error: string | null; notice: string | null }) {
  return (
    <>
      {error && <p className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-rose-200 text-sm">{error}</p>}
      {notice && <p className="rounded-lg bg-emerald-500/10 border border-emerald-500/40 px-3 py-2 text-emerald-200 text-sm">{notice}</p>}
    </>
  );
}
