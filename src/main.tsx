import '@fontsource-variable/inter/wght.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800.css'
import './style.css'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import App from './App'

createRoot(document.getElementById('root')!).render(<HashRouter><App /></HashRouter>)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const workerUrl = new URL('sw.js', document.baseURI)
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(workerUrl, { updateViaCache: 'none' })
      .catch((error: unknown) => console.warn('Modo offline indisponível', error))
  })
}
