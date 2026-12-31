import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/lilita-one/latin-400.css'
import './styles/base.css'
import App from './App'

const Admin = lazy(() => import('./Admin'))
createRoot(document.getElementById('root')!).render(
  <Suspense fallback={null}>{/^\/admin\/?$/.test(location.pathname) ? <Admin /> : <App />}</Suspense>,
)
