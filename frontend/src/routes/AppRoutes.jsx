import { Navigate, Route, Routes } from 'react-router-dom'
import PublicLayout from '../layouts/PublicLayout.jsx'
import AuthLayout from '../layouts/AuthLayout.jsx'
import AppLayout from '../layouts/AppLayout.jsx'
import RequireAuth, { RedirectIfAuthed } from './RequireAuth.jsx'
import Landing from '../pages/public/Landing.jsx'
import HowItWorks from '../pages/public/HowItWorks.jsx'
import Safety from '../pages/public/Safety.jsx'
import Login from '../pages/public/Login.jsx'
import Signup from '../pages/public/Signup.jsx'
import ForgotPassword from '../pages/public/ForgotPassword.jsx'
import Dashboard from '../pages/app/Dashboard.jsx'
import Journeys from '../pages/app/Journeys.jsx'
import NewJourney from '../pages/app/NewJourney.jsx'
import JourneyDetail from '../pages/app/JourneyDetail.jsx'
import Stops from '../pages/app/Stops.jsx'
import Family from '../pages/app/Family.jsx'
import Reports from '../pages/app/Reports.jsx'
import Settings from '../pages/app/Settings.jsx'
import NotFound from '../pages/app/NotFound.jsx'

export default function AppRoutes() {
  return (
    <Routes>
      {/* public website */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/safety" element={<Safety />} />
      </Route>
      {/* auth screens (separate shell) */}
      <Route element={<AuthLayout />}>
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route element={<RedirectIfAuthed />}>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
        </Route>
      </Route>
      {/* authenticated application */}
      <Route path="/app" element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="journeys" element={<Journeys />} />
          <Route path="journeys/new" element={<NewJourney />} />
          <Route path="journeys/:id" element={<JourneyDetail />} />
          <Route path="stops" element={<Stops />} />
          <Route path="family" element={<Family />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<NotFound inApp />} />
        </Route>
      </Route>
      <Route element={<PublicLayout />}><Route path="*" element={<NotFound />} /></Route>
    </Routes>
  )
}
