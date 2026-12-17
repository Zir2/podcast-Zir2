import { lazy, Suspense } from 'react';
import { Navigate, Routes, Route, useLocation } from 'react-router-dom';
import Navigation from './components/Navigation';
import HomePage from './pages/HomePage';
import EpisodesPage from './pages/EpisodesPage';
import EpisodeDetailPage from './pages/EpisodeDetailPage';
import SyncEpisodesPage from './pages/SyncEpisodesPage';
import LoginPage from './pages/LoginPage';
import AdminLayout from './components/AdminLayout';
import AdminTranscriptionsPage from './pages/AdminTranscriptionsPage';
import AdminLinksPage from './pages/AdminLinksPage';
import AdminAnalyticsPage from './pages/AdminAnalyticsPage';
import { LegacyStepRedirect } from './studio/LegacyStepRedirect';
import AdminBackupPage from './pages/AdminBackupPage';
import ProtectedRoute from './components/ProtectedRoute';
import CookieConsent from './components/CookieConsent';
import { AuthProvider } from './contexts/AuthContext';
import { useAnalytics } from './hooks/useAnalytics';

// Studio erst laden, wenn es geoeffnet wird - die oeffentliche Seite bleibt klein.
const StudioPage = lazy(() => import('./studio/StudioPage'));
const SettingsPage = lazy(() => import('./studio/SettingsPage'));
const StellaLoginPage = lazy(() => import('./studio/StellaLoginPage'));
const GuidePage = lazy(() => import('./pages/GuidePage'));
const ArchivePage = lazy(() => import('./studio/ArchivePage'));
const TopicFinderPage = lazy(() => import('./studio/TopicFinderPage'));
const SocialCalendarPage = lazy(() => import('./studio/SocialCalendarPage'));
const EpisodePage = lazy(() => import('./studio/EpisodePage'));
const ReportPage = lazy(() => import('./studio/ReportPage'));
const AppearancesPage = lazy(() => import('./studio/AppearancesPage'));
const ConsentFormPage = lazy(() => import('./studio/ConsentFormPage'));

function App() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isLoginRoute = location.pathname === '/login';

  useAnalytics();

  return (
    <AuthProvider>
      {!isAdminRoute && !isLoginRoute && <Navigation />}
      <CookieConsent />
      <Suspense fallback={<div className="min-h-screen bg-page-bg" />}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/episoden" element={<EpisodesPage />} />
        <Route path="/episode/:episodeNumber" element={<EpisodeDetailPage />} />
        <Route path="/login" element={<LoginPage />} />
        {/* Einwilligungsformular zum Drucken: ohne Menü */}
        <Route
          path="/admin/studio/einwilligung/:guestId"
          element={
            <ProtectedRoute>
              <ConsentFormPage />
            </ProtectedRoute>
          }
        />
        {/* alte Adressen aus Stufe 2 und 4 */}
        <Route path="/admin/studio/paket/:topicId" element={<LegacyStepRedirect step="vorbereitung" />} />
        <Route path="/admin/studio/aufnahme/:topicId" element={<LegacyStepRedirect step="aufnahme" />} />
        {/* Alle Admin-Seiten teilen sich ein Menü; Startseite ist der Redaktionsplan */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/admin/studio" replace />} />
          <Route path="studio" element={<StudioPage />} />
          <Route path="studio/folge/:topicId" element={<EpisodePage />} />
          <Route path="studio/themenfinder" element={<TopicFinderPage />} />
          <Route path="studio/kalender" element={<SocialCalendarPage />} />
          <Route path="studio/archiv" element={<ArchivePage />} />
          <Route path="studio/bericht" element={<ReportPage />} />
          <Route path="studio/gastauftritte" element={<AppearancesPage />} />
          <Route path="studio/einstellungen" element={<SettingsPage />} />
          <Route path="stella" element={<StellaLoginPage />} />
          <Route path="anleitung/:id" element={<GuidePage />} />
          <Route path="transcriptions" element={<AdminTranscriptionsPage />} />
          <Route path="links" element={<AdminLinksPage />} />
          <Route path="analytics" element={<AdminAnalyticsPage />} />
          <Route path="sync-episodes" element={<SyncEpisodesPage />} />
          <Route path="backup" element={<AdminBackupPage />} />
        </Route>
      </Routes>
      </Suspense>
    </AuthProvider>
  );
}

export default App;
