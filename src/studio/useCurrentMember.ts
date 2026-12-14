import { useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { StudioMember } from './types';

/** Welches Studio-Mitglied ist angemeldet? Zuordnung über die Login-E-Mail. */
export function useCurrentMemberId(members: StudioMember[]): string | null {
  const { user } = useAuth();
  return useMemo(
    () => members.find(m => m.email.toLowerCase() === (user?.email ?? '').toLowerCase())?.id ?? null,
    [members, user?.email],
  );
}
