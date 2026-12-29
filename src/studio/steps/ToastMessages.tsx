import { useEffect } from 'react';
import { toast } from '../ui/toast';

/** Fehler- und Erfolgsmeldung eines Schritts, als Toast angezeigt. */
export default function ToastMessages({ error, notice }: { error: string | null; notice: string | null }) {
  useEffect(() => { if (error) toast(error, 'error'); }, [error]);
  useEffect(() => { if (notice) toast(notice); }, [notice]);
  return null;
}
