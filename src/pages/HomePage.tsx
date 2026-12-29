import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import Hero from '../components/Hero';
import Subscribe from '../components/Subscribe';
import LatestEpisode from '../components/LatestEpisode';
import Topics from '../components/Topics';
import Hosts from '../components/Hosts';
import Footer from '../components/Footer';
import SEO from '../components/SEO';
import StructuredData from '../components/StructuredData';
import { useScrollReveal } from '../hooks/useScrollReveal';
import backgroundTexture from '../assets/images/background-texture.jpg';

export default function HomePage() {
  useScrollReveal();
  const { hash } = useLocation();

  // Menuelink von einer anderen Seite (/#hosts): zum Abschnitt springen. Zweimal,
  // weil die neueste Episode nachlaedt und die Abschnitte darunter verschiebt.
  useEffect(() => {
    if (!hash) return;
    const jump = () => {
      const target = document.getElementById(hash.slice(1));
      if (target) window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 80 });
    };
    const timers = [100, 800].map((delay) => window.setTimeout(jump, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [hash]);

  useEffect(() => {
    const vignette = document.createElement('div');
    vignette.className = 'pointer-events-none fixed inset-0 -z-10';
    vignette.innerHTML = `
      <div class="absolute inset-0" style="background: radial-gradient(60% 60% at 70% 20%, rgb(var(--schein)/0.18) 0%, rgb(var(--schein)/0.05) 35%, rgba(10,15,31,0.0) 60%), radial-gradient(40% 40% at 20% 80%, rgb(var(--schein-2)/0.14) 0%, rgb(var(--schein-2)/0.05) 35%, rgba(10,15,31,0.0) 65%);"></div>
      <div class="absolute inset-0 opacity-[0.03] mix-blend-screen" style="background-image: url('${backgroundTexture}'); background-size: cover; background-position: center;"></div>
    `;
    document.body.appendChild(vignette);

    return () => {
      document.body.removeChild(vignette);
    };
  }, []);

  return (
    <>
      <SEO />
      <StructuredData type="podcast" />
      <main className="relative">
        <Hero />
        <LatestEpisode />
        <Subscribe />
        <Hosts />
        <Topics />
        <Footer />
      </main>
    </>
  );
}
