import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';

// Login per E-Mail und Passwort gegen die eigene API. Die Sitzung steckt in
// einem HttpOnly-Cookie, das JavaScript nicht lesen kann - der Browser
// schickt es automatisch mit. Nur Admins haben ueberhaupt ein Konto, ein
// angemeldeter Nutzer ist deshalb immer Admin.

interface AdminUser {
  email: string;
}

interface AuthContextType {
  user: AdminUser | null;
  isAdmin: boolean;
  loading: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  checkAdminStatus: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);

  const checkAdminStatus = useCallback(async (): Promise<boolean> => {
    try {
      const { user } = await api<{ user: AdminUser | null }>('/auth/me');
      setUser(user);
      return user !== null;
    } catch (error) {
      console.error('Error checking admin status:', error);
      setUser(null);
      return false;
    }
  }, []);

  useEffect(() => {
    checkAdminStatus().finally(() => setLoading(false));
  }, [checkAdminStatus]);

  const signInWithEmail = async (email: string, password: string) => {
    const { user } = await api<{ user: AdminUser }>('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setUser(user);
  };

  const signOut = async () => {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, isAdmin: user !== null, loading, signInWithEmail, signOut, checkAdminStatus }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
