import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './AppShell'
import { HomePage } from './pages/HomePage'
import { NewLessonPage } from './pages/NewLessonPage'
import { EditorPage } from './pages/EditorPage'
import { VoicesPage } from './pages/VoicesPage'
import { SettingsPage } from './pages/SettingsPage'
import { RenderPage } from './pages/RenderPage'
import { AuthGate } from './pages/LoginPage'
import { ToastProvider } from './components/ui'
import './styles/index.css'

const root = createRoot(document.getElementById('root')!)

// The headless render target mounts without any app chrome or providers.
if (window.location.pathname.startsWith('/render')) {
  root.render(<RenderPage />)
} else {
  root.render(
    <StrictMode>
      <ToastProvider>
        <AuthGate>
        <BrowserRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/aulas/nova" element={<NewLessonPage />} />
              <Route path="/aulas/:id" element={<EditorPage />} />
              <Route path="/vozes" element={<VoicesPage />} />
              <Route path="/configuracoes" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
        </AuthGate>
      </ToastProvider>
    </StrictMode>,
  )
}
