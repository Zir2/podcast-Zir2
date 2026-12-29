import { DrizzleQueryError } from 'drizzle-orm/errors';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

// Alle Zugriffe laufen ueber Drizzle, die Tabellen stehen in schema.ts.
export function createDb(databaseUrl: string) {
  const client = postgres(databaseUrl, {
    // Ohne feste Zeitzone haengt das Ausgabeformat der Zeitstempel
    // (schema.ts, timestamptzToIso) von der Server-Einstellung ab.
    connection: { TimeZone: 'UTC' },
    max: 10,
    onnotice: () => {},
  });
  return drizzle(client);
}

export type Db = ReturnType<typeof createDb>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function closeDb(db: Db): Promise<void> {
  await db.$client.end({ timeout: 5 });
}

// Drizzle verpackt Datenbankfehler und haengt SQL samt Werten an die Meldung.
// Code und Meldung von Postgres stehen in "cause" - nur die gehoeren ins Log.
export function dbError(error: unknown): unknown {
  return error instanceof DrizzleQueryError ? (error.cause ?? error) : error;
}

export function requireDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL fehlt. Lokal: Vorlage in .env.example, in Coolify als Umgebungsvariable setzen.'
    );
  }
  return url;
}
