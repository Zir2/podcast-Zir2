import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

// Farben als Variablen (src/index.css): Hell und Dunkel teilen dieselben Namen,
// .dark definiert sie nur neu (Stella-Spec 5.3).
/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [path.join(root, 'index.html'), path.join(root, 'src/**/*.{ts,tsx}')],
  theme: {
    extend: {
      colors: {
        page: v('page'),
        card: v('card'),
        foreground: v('foreground'),
        muted: v('muted'),
        'muted-foreground': v('muted-foreground'),
        border: v('border'),
        primary: v('primary'),
        'primary-foreground': v('primary-foreground'),
        danger: v('danger'),
        success: v('success'),
        warning: v('warning'),
      },
      fontFamily: {
        sans: ['Outfit Variable', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono Variable', 'ui-monospace', 'monospace'],
      },
      boxShadow: { none: 'none' },
    },
  },
  plugins: [],
};
