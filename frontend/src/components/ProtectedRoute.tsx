import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import type { CompanyRole } from '@/types/api';

export function ProtectedRoute({ allowedRoles }: { allowedRoles?: CompanyRole[] }) {
  const { isAuthenticated, isLoading, activeMembership } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
          Restoring workspace session…
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }

  if (allowedRoles && (!activeMembership || !allowedRoles.includes(activeMembership.role))) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
