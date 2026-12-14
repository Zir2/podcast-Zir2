// Duenner Wrapper um fetch fuer die eigene API unter /api (gleiche Domain).
// Das Session-Cookie schickt der Browser automatisch mit.

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  // Anfrage ueberlebt das Verlassen der Seite (fuer Tracking-Klicks auf externe Links)
  keepalive?: boolean;
}

export async function api<T>(path: string, { method = 'GET', body, keepalive }: RequestOptions = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    keepalive,
    headers: body !== undefined || method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : method === 'POST' ? '{}' : undefined,
  });

  if (!response.ok) {
    let message = `Anfrage fehlgeschlagen (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.error === 'string') message = data.error;
    } catch {
      // keine JSON-Fehlermeldung - Standardtext behalten
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
