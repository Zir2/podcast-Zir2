import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api } from './api.ts';
import { SessionContext, type Session } from './session.ts';
import { Layout } from './components/Layout.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { ProjectsPage } from './pages/ProjectsPage.tsx';
import { ProjectHome } from './pages/ProjectHome.tsx';
import { Placeholder } from './pages/Placeholder.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { ChannelsPage } from './pages/ChannelsPage.tsx';
import { CampaignsPage } from './pages/CampaignsPage.tsx';
import { CampaignPage } from './pages/CampaignPage.tsx';
import { ProjectSettingsPage } from './pages/ProjectSettingsPage.tsx';
import { TodoPage } from './pages/TodoPage.tsx';
import { GuidePage } from './pages/GuidePage.tsx';
import { PostPage } from './pages/PostPage.tsx';
import { AssetsPage } from './pages/AssetsPage.tsx';
import { AssetPage } from './pages/AssetPage.tsx';
import { InsightsPage } from './pages/InsightsPage.tsx';
import { AdminPage } from './pages/AdminPage.tsx';

export default function App() {
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  // Einmal-Anmeldung über den Admin-Bereich der Webseite (kein eigener Login).
  const [sso, setSso] = useState<{ sso_url: string | null; studio_url: string | null } | undefined>(undefined);

  useEffect(() => {
    api<{ user: { email: string } | null }>('/auth/me')
      .then((r) => setEmail(r.user?.email ?? null))
      .catch(() => setEmail(null));
    api<{ sso_url: string | null; studio_url: string | null }>('/auth/config')
      .then(setSso)
      .catch(() => setSso({ sso_url: null, studio_url: null }));
  }, []);

  const notLoggedIn = email === null && sso?.sso_url;
  useEffect(() => {
    if (notLoggedIn) window.location.replace(`${notLoggedIn}?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [notLoggedIn]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    // Mit Einmal-Anmeldung zurück in den Admin-Bereich, sonst zum eigenen Login.
    if (sso?.studio_url) window.location.assign(`${sso.studio_url}/admin`);
    else setEmail(null);
  }, [sso]);

  if (email === undefined || (email === null && sso === undefined)) return <div className="p-8 text-muted-foreground">Lädt …</div>;
  if (notLoggedIn) return <div className="p-8 text-muted-foreground">Weiter zur Anmeldung im Admin-Bereich …</div>;
  if (email === null) return <LoginPage onLogin={setEmail} />;

  const session: Session = { email, logout };
  return (
    <SessionContext.Provider value={session}>
      <Layout>
        <Routes>
          <Route path="/" element={<ProjectsPage />} />
          <Route path="/p/:id" element={<ProjectHome />} />
          <Route path="/p/:id/zu-posten" element={<TodoPage />} />
          <Route path="/p/:id/kampagnen" element={<CampaignsPage />} />
          <Route path="/p/:id/kampagnen/:cid" element={<CampaignPage />} />
          <Route path="/p/:id/beitrag/:postId" element={<PostPage />} />
          <Route path="/p/:id/assets" element={<AssetsPage />} />
          <Route path="/p/:id/assets/:assetId" element={<AssetPage />} />
          <Route path="/p/:id/persona" element={<ProfilePage />} />
          <Route path="/p/:id/marke" element={<ProfilePage />} />
          <Route path="/p/:id/kanaele" element={<ChannelsPage />} />
          <Route path="/p/:id/insights" element={<InsightsPage />} />
          <Route path="/p/:id/einstellungen" element={<ProjectSettingsPage />} />
          {/* Alte Lesezeichen: eigener Kalenderpfad leitet auf die Startansicht um (Spec 5.2) */}
          <Route path="/p/:id/kalender" element={<Navigate to=".." relative="path" replace />} />
          <Route path="/anleitung" element={<GuidePage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Placeholder title="Seite nicht gefunden" />} />
        </Routes>
      </Layout>
    </SessionContext.Provider>
  );
}
