/**
 * React App Bootstrap - Entry Point
 * 
 * Initializes React app with providers:
 * - StrictMode: Development warnings
 * - AuthProvider: Global auth state
 * - BrowserRouter: Navigation
 * - App: Main routing component
 */

// React core and routing
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'

// App components and styles
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './auth/AuthContext'

// Render app with providers (StrictMode → AuthProvider → BrowserRouter → App)
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
)
