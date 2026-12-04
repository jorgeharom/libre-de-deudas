import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createContainer } from './app/container'
import { App } from './ui/App'
import { AppProvider } from './ui/AppContext'
import { ToastProvider } from './ui/components/Toast'
import { requestPersistentStorage } from './ui/platform'
import './ui/styles.css'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('No se encontró el elemento #root.')

const container = createContainer()
// Pide al navegador que no borre los datos cuando falte espacio.
void requestPersistentStorage()

createRoot(rootElement).render(
  <StrictMode>
    <ToastProvider>
      <AppProvider container={container}>
        <App />
      </AppProvider>
    </ToastProvider>
  </StrictMode>,
)
