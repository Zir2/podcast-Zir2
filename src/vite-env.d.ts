/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  /** Nur lokal: "1" schaltet den Demo-Modus des Redaktionsplans ein (siehe src/studio/demo.ts). */
  readonly VITE_STUDIO_DEMO?: string;
}
