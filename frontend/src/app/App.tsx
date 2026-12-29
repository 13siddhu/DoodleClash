import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AuthProvider } from '@/features/auth/AuthContext';
import { LoginPage } from '@/features/auth/LoginPage';
import { ProfilePage } from '@/features/auth/ProfilePage';
import { RegisterCompanyPage } from '@/features/auth/RegisterCompanyPage';
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage';
import { CompanySettingsPage } from '@/features/companies/CompanySettingsPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { LandingPage } from '@/features/dashboard/LandingPage';
import { EmployeesPage } from '@/features/employees/EmployeesPage';
import { GameLobbyPage } from '@/features/games/GameLobbyPage';
import { GameRoomPage } from '@/features/games/GameRoomPage';
import { HistoryPage } from '@/features/games/HistoryPage';
import { SchedulesPage } from '@/features/games/SchedulesPage';
import { AcceptInvitationPage } from '@/features/invitations/AcceptInvitationPage';
import { InvitationsPage } from '@/features/invitations/InvitationsPage';
import { LeaderboardPage } from '@/features/leaderboard/LeaderboardPage';
import { TournamentDetailPage } from '@/features/tournaments/TournamentDetailPage';
import { TournamentsPage } from '@/features/tournaments/TournamentsPage';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/register" element={<RegisterCompanyPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/invitations/accept" element={<AcceptInvitationPage />} />

          {/* Authenticated workspace routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/play" element={<GameLobbyPage />} />
            <Route path="/play/:code" element={<GameRoomPage />} />
            <Route path="/schedules" element={<SchedulesPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/leaderboard" element={<LeaderboardPage />} />
            <Route path="/tournaments" element={<TournamentsPage />} />
            <Route path="/tournaments/:id" element={<TournamentDetailPage />} />
            <Route path="/profile" element={<ProfilePage />} />
          </Route>

          {/* Company Admin routes (UI guard; backend enforces authoritative RBAC) */}
          <Route element={<ProtectedRoute allowedRoles={['COMPANY_ADMIN']} />}>
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/invitations" element={<InvitationsPage />} />
            <Route path="/settings/company" element={<CompanySettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
