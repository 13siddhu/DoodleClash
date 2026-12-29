import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Gamepad2,
  Loader2,
  MailPlus,
  Settings,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Badge } from '@/components/UI';
import { apiRequest, ApiClientError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import type { CompanyProfile } from '@/types/api';

export function DashboardPage() {
  const { user, activeCompanyId, activeMembership } = useAuth();
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = activeMembership?.role === 'COMPANY_ADMIN';

  useEffect(() => {
    if (!activeCompanyId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);

    apiRequest<{ company: CompanyProfile }>('/companies/current')
      .then((res) => {
        if (active) setCompany(res.company);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : 'Unable to load workspace');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeCompanyId]);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-600">
              {company?.name ?? activeMembership?.companyName ?? 'Your Workspace'}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-slate-900">
              Welcome, {user?.displayName}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {isAdmin
                ? 'Manage your team, invite employees, and prepare your workspace for live games.'
                : 'Your company membership is active and verified for upcoming Doodle Clash games.'}
            </p>
          </div>
          <Badge tone={isAdmin ? 'brand' : 'green'}>
            {isAdmin ? 'Company Admin' : 'Active Employee'}
          </Badge>
        </div>

        {!activeCompanyId && (
          <Alert variant="warning" title="No active company workspace">
            Your account does not currently have an active company membership. Accept a company
            invitation or register a new company workspace to continue.
          </Alert>
        )}

        {error && <Alert variant="error">{error}</Alert>}

        {loading ? (
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
            Loading live workspace metrics…
          </div>
        ) : company ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Active Members
                  </span>
                  <Users className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {company.stats.activeMembers}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {company.stats.adminCount} admin{company.stats.adminCount === 1 ? '' : 's'}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Pending Verification
                  </span>
                  <Clock className="h-4 w-4 text-amber-600" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {company.stats.pendingMembers}
                </p>
                <p className="mt-1 text-xs text-slate-500">Awaiting email confirmation</p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Pending Invites
                  </span>
                  <MailPlus className="h-4 w-4 text-brand-600" />
                </div>
                <p className="mt-3 font-display text-3xl font-bold text-slate-900">
                  {company.stats.pendingInvitations}
                </p>
                <p className="mt-1 text-xs text-slate-500">Active unexpired links</p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Workspace Timezone
                  </span>
                  <Building2 className="h-4 w-4 text-slate-500" />
                </div>
                <p className="mt-3 truncate font-display text-xl font-bold text-slate-900">
                  {company.timezone}
                </p>
                <p className="mt-1 truncate text-xs text-slate-500">
                  {company.domain ? `Domain: ${company.domain}` : `Slug: ${company.slug}`}
                </p>
              </div>
            </div>

            {isAdmin && (
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="text-base font-bold text-slate-900">Onboarding Checklist</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Prepare your company workspace before launching live games.
                  </p>
                  <ul className="mt-5 space-y-3 text-sm">
                    <li className="flex items-center gap-3">
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                      <span className="font-medium text-slate-800">
                        Company registered & email verified
                      </span>
                    </li>
                    <li className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <CheckCircle2
                          className={`h-5 w-5 shrink-0 ${
                            company.stats.activeMembers >= 3
                              ? 'text-emerald-600'
                              : 'text-slate-300'
                          }`}
                        />
                        <span className="font-medium text-slate-800">
                          Invite at least 3 teammates (minimum players per game)
                        </span>
                      </div>
                      <Link
                        to="/invitations"
                        className="shrink-0 text-xs font-semibold text-brand-600 hover:text-brand-700"
                      >
                        Invite →
                      </Link>
                    </li>
                    <li className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <CheckCircle2
                          className={`h-5 w-5 shrink-0 ${
                            company.domain ? 'text-emerald-600' : 'text-slate-300'
                          }`}
                        />
                        <span className="font-medium text-slate-800">
                          Configure company domain & timezone
                        </span>
                      </div>
                      <Link
                        to="/settings/company"
                        className="shrink-0 text-xs font-semibold text-brand-600 hover:text-brand-700"
                      >
                        Settings →
                      </Link>
                    </li>
                  </ul>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="text-base font-bold text-slate-900">Quick Admin Actions</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    All endpoints enforce strict tenant isolation and admin role checks.
                  </p>
                  <div className="mt-5 grid gap-3">
                    <Link
                      to="/invitations"
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800 transition hover:border-brand-200 hover:bg-brand-50/50"
                    >
                      <span className="flex items-center gap-2.5">
                        <MailPlus className="h-4 w-4 text-brand-600" />
                        Invite employees (single or bulk)
                      </span>
                      <ArrowRight className="h-4 w-4 text-slate-400" />
                    </Link>
                    <Link
                      to="/employees"
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800 transition hover:border-brand-200 hover:bg-brand-50/50"
                    >
                      <span className="flex items-center gap-2.5">
                        <Users className="h-4 w-4 text-emerald-600" />
                        Manage employee directory & roles
                      </span>
                      <ArrowRight className="h-4 w-4 text-slate-400" />
                    </Link>
                    <Link
                      to="/settings/company"
                      className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800 transition hover:border-brand-200 hover:bg-brand-50/50"
                    >
                      <span className="flex items-center gap-2.5">
                        <Settings className="h-4 w-4 text-slate-600" />
                        Update company profile
                      </span>
                      <ArrowRight className="h-4 w-4 text-slate-400" />
                    </Link>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-200 bg-brand-50/70 p-6">
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-xs">
                  <Gamepad2 className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      Doodle Clash Multiplayer Arena
                    </h2>
                    <Badge tone="green">Live</Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    Create a private instant game or join teammates with a room code for real-time
                    drawing, guessing, and scoring.
                  </p>
                </div>
              </div>
              <Link
                to="/play"
                className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-700"
              >
                Open Arena
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
