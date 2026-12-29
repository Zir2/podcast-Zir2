import { readFileSync } from 'fs';

const FILE = 'db/migrations/0001_funktionen_und_vorlagen.sql';

/** Die Anweisung, mit der die Migration eine Prompt-Vorlage anlegt. */
export function migrationTemplate(key: string): string {
  const part = readFileSync(FILE, 'utf8')
    .split('--> statement-breakpoint')
    .find((s) => s.includes(`-- ===== Vorlage: ${key} =====`));
  if (!part) throw new Error(`Vorlage ${key} fehlt in ${FILE}`);
  return part;
}
