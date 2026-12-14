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
import StudioPage from './studio/StudioPage';
import SettingsPage from './studio/SettingsPage';
import ArchivePage from './studio/ArchivePage';
import TopicFinderPage from './studio/TopicFinderPage';
import SocialCalendarPage from './studio/SocialCalendarPage';
import EpisodePage from './studio/EpisodePage';
import ReportPage from './studio/ReportPage';
import AppearancesPage from './studio/AppearancesPage';
import ConsentFormPage from './studio/ConsentFormPage';
import { LegacyStepRedirect } from './studio/LegacyStepRedirect';
import AdminBackupPage from './pages/AdminBackupPage';
import ProtectedRoute from './components/ProtectedRoute';
import CookieConsent from './components/CookieConsent';
import { AuthProvider } from './contexts/AuthContext';
import { useAnalytics } from './hooks/useAnalytics';

function App() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isLoginRoute = location.pathname === '/login';

  useAnalytics();

  return (
    <AuthProvider>
      {!isAdminRoute && !isLoginRoute && <Navigation />}
      <CookieConsent />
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
    </AuthProvider>
  );
}

export default App;
