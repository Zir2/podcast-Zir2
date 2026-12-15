import { lazy, Suspense } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import Navigation from './components/Navigation';
import HomePage from './pages/HomePage';
import EpisodesPage from './pages/EpisodesPage';
import EpisodeDetailPage from './pages/EpisodeDetailPage';
import SyncEpisodesPage from './pages/SyncEpisodesPage';
import LoginPage from './pages/LoginPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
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
        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <AdminDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/transcriptions"
          element={
            <ProtectedRoute>
              <AdminTranscriptionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/links"
          element={
            <ProtectedRoute>
              <AdminLinksPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/sync-episodes"
          element={
            <ProtectedRoute>
              <SyncEpisodesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/studio"
          element={
            <ProtectedRoute>
              <StudioPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/studio/gastauftritte"
          element={
            <ProtectedRoute>
              <AppearancesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/studio/einwilligung/:guestId"
          element={
            <ProtectedRoute>
              <ConsentFormPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/studio/bericht"
          element={
            <ProtectedRoute>
              <ReportPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/studio/folge/:topicId"
          element={
            <ProtectedRoute>
              <EpisodePage />
            </ProtectedRoute>
          }
        />
        {/* alte Adressen aus Stufe 2 und 4 */}
        <Route path="/admin/studio/paket/:topicId" element={<LegacyStepRedirect step="vorbereitung" />} />
        <Route
          path="/admin/studio/einstellungen"
          element={
            <ProtectedRoute>
              <SettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/studio/archiv"
          element={
            <ProtectedRoute>
              <ArchivePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/studio/themenfinder"
          element={
            <ProtectedRoute>
              <TopicFinderPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/studio/kalender"
          element={
            <ProtectedRoute>
              <SocialCalendarPage />
            </ProtectedRoute>
          }
        />
        <Route path="/admin/studio/aufnahme/:topicId" element={<LegacyStepRedirect step="aufnahme" />} />
        <Route
          path="/admin/analytics"
          element={
            <ProtectedRoute>
              <AdminAnalyticsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/backup"
          element={
            <ProtectedRoute>
              <AdminBackupPage />
            </ProtectedRoute>
          }
        />
      </Routes>
      </Suspense>
    </AuthProvider>
  );
}

export default App;
