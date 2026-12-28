import postgres, { type TransactionSql } from 'postgres';

// Postgres liefert timestamptz als "2026-05-20 06:31:37.919875+00". Daraus
// wird ISO 8601 ("2026-05-20T06:31:37.919875+00:00") - dasselbe Format, das
// Supabase geliefert hat, und anders als ein Date ohne Verlust der
// Mikrosekunden (wichtig fuer verlustfreie Backups).
export function timestamptzToIso(value: string): string {
  return value.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00');
}

export function createDb(databaseUrl: string) {
  return postgres(databaseUrl, {
    // Ohne feste Zeitzone haengt das Ausgabeformat oben von der
    // Server-Einstellung ab.
    connection: { TimeZone: 'UTC' },
    types: {
      timestamptz: {
        to: 1184,
        from: [1184],
        serialize: (x: unknown) => (x instanceof Date ? x.toISOString() : String(x)),
        parse: timestamptzToIso,
      },
      // date als "JJJJ-MM-TT" lassen (wie Supabase), nicht als Date-Objekt -
      // sonst kommt im Browser "2027-01-05T00:00:00.000Z" an (Studio-Termine).
      date: {
        to: 1082,
        from: [1082],
        serialize: (x: unknown) => (x instanceof Date ? x.toISOString().slice(0, 10) : String(x)),
        parse: (x: string) => x,
      },
    },
    max: 10,
    onnotice: () => {},
  });
}

export type Sql = ReturnType<typeof createDb>;
export type Tx = TransactionSql<Sql extends postgres.Sql<infer T> ? T : never>;

export function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL fehlt. Lokal: Vorlage in .env.example, in Coolify als Umgebungsvariable setzen.'
    );
  }
  return url;
}
