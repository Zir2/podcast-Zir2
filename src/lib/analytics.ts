import { api } from './api';
import { getOrCreateSessionId, hasConsent, getSessionId } from './cookieConsent';

interface EventData {
  [key: string]: unknown;
}

// Tracking schlaegt nie sichtbar fehl - ein verlorener Seitenaufruf ist
// kein Grund, die Seite zu stoeren.

export async function trackPageView(
  pagePath: string,
  pageTitle: string
): Promise<void> {
  // Die eigene Arbeit im Admin ist kein Besuch der Webseite
  if (!hasConsent() || pagePath.startsWith('/admin')) return;

  const sessionId = getOrCreateSessionId();
  if (!sessionId) return;

  // Ein Aufruf statt drei: Die API legt die Session beim ersten Mal an und
  // aktualisiert danach nur last_activity. Den User-Agent liest sie aus dem
  // Request-Header.
  try {
    await api('/analytics/page-view', {
      method: 'POST',
      body: {
        session_id: sessionId,
        page_path: pagePath,
        page_title: pageTitle,
        screen_width: window.screen.width,
        screen_height: window.screen.height,
        referrer: document.referrer || 'direct',
      },
    });
  } catch (error) {
    console.error('Failed to track page view:', error);
  }
}

export async function trackEvent(
  eventType: string,
  eventData?: EventData
): Promise<void> {
  if (!hasConsent()) return;

  const sessionId = getSessionId();
  if (!sessionId) return;

  try {
    await api('/analytics/event', {
      method: 'POST',
      body: {
        session_id: sessionId,
        event_type: eventType,
        event_data: eventData || null,
      },
      // Klicks auf Plattform-Links verlassen die Seite sofort
      keepalive: true,
    });
  } catch (error) {
    console.error('Failed to track event:', error);
  }
}

export async function trackEpisodePlay(
  episodeNumber: number,
  episodeTitle: string
): Promise<void> {
  await trackEvent('episode_play', {
    episode_number: episodeNumber,
    episode_title: episodeTitle,
  });
}

export async function trackNewsletterSignup(email: string): Promise<void> {
  await trackEvent('newsletter_signup', {
    email_domain: email.split('@')[1],
  });
}

export async function trackPlatformClick(platform: string, url: string): Promise<void> {
  await trackEvent('platform_click', {
    platform,
    url,
  });
}

export async function trackLinkClick(
  linkTitle: string,
  linkUrl: string
): Promise<void> {
  await trackEvent('link_click', {
    link_title: linkTitle,
    link_url: linkUrl,
  });
}
