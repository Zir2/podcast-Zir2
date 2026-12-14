import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
// Schriften liegen im Bundle statt bei Google Fonts - so geht beim
// Seitenaufruf keine IP-Adresse an Google (DSGVO).
import '@fontsource-variable/inter'
import '@fontsource-variable/orbitron'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HelmetProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </HelmetProvider>
  </StrictMode>,
)
