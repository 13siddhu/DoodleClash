import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Award,
  Building2,
  Calendar,
  ChevronDown,
  Gamepad2,
  History,
  LayoutDashboard,
  LogOut,
  MailPlus,
  Menu,
  Pencil,
  Settings,
  Trophy,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { Avatar, Badge } from '@/components/UI';

export function AppShell({ children }: { children: ReactNode }) {
  const { user, memberships, activeMembership, activeCompanyId, switchCompany, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();

  const isAdmin = activeMembership?.role === 'COMPANY_ADMIN';
  const activeMemberships = memberships.filter(
    (m) => m.status === 'ACTIVE' && m.companyStatus === 'ACTIVE',
  );

  const navItems = [
    { to: '/dashboard', label: 'Workspace', icon: LayoutDashboard, show: true },
    { to: '/play', label: 'Play Arena', icon: Gamepad2, show: true },
    { to: '/schedules', label: 'Scheduled Games', icon: Calendar, show: true },
    { to: '/leaderboard', label: 'Leaderboard', icon: Trophy, show: true },
    { to: '/tournaments', label: 'Tournaments', icon: Award, show: true },
    { to: '/history', label: 'Game History', icon: History, show: true },
    { to: '/employees', label: 'Employees', icon: Users, show: isAdmin },
    { to: '/invitations', label: 'Invitations', icon: MailPlus, show: isAdmin },
    { to: '/settings/company', label: 'Company Settings', icon: Settings, show: isAdmin },
    { to: '/profile', label: 'My Profile', icon: UserCircle2, show: true },
  ].filter((item) => item.show);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <Link to="/dashboard" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-xs">
            <Pencil className="h-4 w-4" />
          </div>
          <div>
            <p className="font-display text-base font-bold leading-none tracking-tight text-slate-900">
              DOODLE CLASH
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-slate-500">Draw. Guess. Win.</p>
          </div>
        </Link>
        <button
          type="button"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {activeMembership && (
        <div className="border-b border-slate-100 px-4 py-3">
          <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Active Workspace
          </p>
          {activeMemberships.length > 1 ? (
            <div className="relative mt-1.5">
              <Building2 className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <select
                value={activeCompanyId ?? ''}
                onChange={(e) => {
                  switchCompany(e.target.value);
                  navigate('/dashboard');
                }}
                aria-label="Switch company workspace"
                className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-8 text-sm font-semibold text-slate-800 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
              >
                {activeMemberships.map((m) => (
                  <option key={m.companyId} value={m.companyId}>
                    {m.companyName}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-slate-400" />
            </div>
          ) : (
            <div className="mt-1.5 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
              <Building2 className="h-4 w-4 shrink-0 text-brand-600" />
              <span className="truncate text-sm font-semibold text-slate-800">
                {activeMembership.companyName}
              </span>
            </div>
          )}
        </div>
      )}

      <nav className="flex-1 space-y-1 px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4">
        <div className="flex items-center gap-3">
          <Avatar name={user?.displayName ?? 'User'} color={user?.avatarColor} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{user?.displayName}</p>
            <div className="mt-0.5">
              <Badge tone={isAdmin ? 'brand' : 'slate'}>
                {isAdmin ? 'Company Admin' : 'Employee'}
              </Badge>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-rose-50 hover:text-rose-700"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile sidebar drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-50 w-72 max-w-[85vw] bg-white shadow-xl">{navContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-display text-base font-bold text-slate-900">DOODLE CLASH</span>
          <Avatar name={user?.displayName ?? 'User'} color={user?.avatarColor} size="sm" />
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
