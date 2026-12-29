const studio = (name) => `rgb(var(--studio-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Farben der oeffentlichen Seite: Werte in src/index.css, damit man
        // eine Farbvariante umschalten kann
        'page-bg': 'rgb(var(--seite) / <alpha-value>)',
        'card-bg': 'rgb(var(--karte) / <alpha-value>)',
        cyan: Object.fromEntries(
          [200, 300, 400, 500, 600, 900].map((n) => [n, `rgb(var(--akzent-${n}) / <alpha-value>)`])
        ),
        // Nur unter /admin: Werte stehen in src/index.css unter .studio
        studio: {
          page: studio('page'),
          nav: studio('nav'),
          panel: studio('panel'),
          field: studio('field'),
          ink: studio('ink'),
          muted: studio('muted'),
          line: studio('line'),
          accent: studio('accent'),
          'on-accent': studio('on-accent'),
          ok: studio('ok'),
          wait: studio('wait'),
          danger: studio('danger'),
          'tint-blue': studio('tint-blue'),
          'tint-blue-ink': studio('tint-blue-ink'),
          'tint-green': studio('tint-green'),
          'tint-green-ink': studio('tint-green-ink'),
          'tint-pink': studio('tint-pink'),
          'tint-pink-ink': studio('tint-pink-ink'),
          'tint-yellow': studio('tint-yellow'),
          'tint-yellow-ink': studio('tint-yellow-ink'),
          'tint-red': studio('tint-red'),
          'tint-red-ink': studio('tint-red-ink'),
        },
      },
      // Studio: drei Rundungen (Bedienelement, Flaeche, rounded-full), eine Titelgroesse, zwei Schatten
      borderRadius: { control: '10px', surface: '16px' },
      fontSize: { title: ['28px', '36px'] },
      boxShadow: {
        raised: '0 1px 2px rgb(22 27 46 / 0.08)',
        overlay: '0 8px 24px rgb(22 27 46 / 0.14)',
      },
      fontFamily: {
        'studio-mono': ['JetBrains Mono Variable', 'ui-monospace', 'monospace'],
        'compress': ['Inter Variable', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        'tech': ['Orbitron Variable', 'Orbitron', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
