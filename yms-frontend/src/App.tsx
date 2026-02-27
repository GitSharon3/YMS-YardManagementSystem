/**
 * Main React App - Routes and Authentication
 * 
 * Handles app routing and redirects users based on auth status.
 * - Routes: / (redirect), /login, /app/* (protected)
 * - Auth flow: unauthenticated → login, authenticated → app
 */

// React Router for navigation
import { Navigate, Route, Routes } from 'react-router-dom'

// Styles and components
import './App.css'
import { useAuth } from './auth/AuthContext'
import { ProtectedRoute } from './auth/ProtectedRoute'
import MainDashboard from './pages/Dashboard/AdminDashboard'
import LoginPage from './pages/LoginPage/LoginPage'
import ForgotPassword from './pages/LoginPage/ForgotPassword'

/**
 * Home Redirect - Handles initial routing
 * 
 * Checks if user is logged in and redirects:
 * - Loading → Shows "Loading..."
 * - Authenticated → /app
 * - Not authenticated → /login
 */
function HomeRedirect() {
  const { user, loading } = useAuth()

  if (loading) return <div style={{ padding: '2rem' }}>Loading…</div>
  
  return user ? <Navigate to="/app" replace /> : <Navigate to="/login" replace />
}

/**
 * Main App Component - Defines all routes
 * 
 * Route Structure:
 * - "/" → HomeRedirect (auth check)
 * - "/login" → LoginPage (public)
 * - "/app/*" → Protected MainDashboard (auth required)
 * - "*" → Redirect to "/" (catch-all)
 */
function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route
        path="/app/*"
        element={
          <ProtectedRoute>
            <MainDashboard />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
