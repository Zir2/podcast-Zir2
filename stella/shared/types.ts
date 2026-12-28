// Gemeinsame Typen fuer Stella-Server und -Oberflaeche. Nur Typen und reine
// Konstanten - laeuft im Server ohne Build (Type Stripping).

export const PROJECT_TYPES = ['avatar', 'brand'] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  avatar: 'Avatar (digitale Person)',
  brand: 'Marke',
};

// API-Schluessel ohne Hash (Liste). project_id null = besitzerweit.
export interface ApiToken {
  id: string;
  name: string;
  project_id: string | null;
  project_name?: string | null;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
}

export interface Project {
  id: string;
  name: string;
  type: ProjectType;
  description: string;
  approval_required: boolean;
  llm_model: string | null;
  created_at: string;
  updated_at: string;
}
