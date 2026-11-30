import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import FatalScreen from './components/FatalScreen.tsx'
import { db } from './database/db'
import { requestPersistentStorage } from './lib/storage'

async function bootstrap() {
  const root = createRoot(document.getElementById('root')!)

  try {
    await db.open()
  } catch (error) {
    console.error('Falha ao abrir o IndexedDB:', error)
    root.render(<FatalScreen />)
    return
  }

  // Pede ao navegador para não apagar os dados quando faltar espaço em disco.
  void requestPersistentStorage()

  root.render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
}

void bootstrap()
