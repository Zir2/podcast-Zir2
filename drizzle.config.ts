import { defineConfig } from 'drizzle-kit';

// `npm run db:generate` erzeugt aus server/schema.ts neue SQL-Migrationen.
export default defineConfig({
  dialect: 'postgresql',
  schema: './server/schema.ts',
  out: './db/migrations',
});
