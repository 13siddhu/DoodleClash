import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  Loader2,
  Mail,
  Pencil,
  ShieldCheck,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { appConfig } from '@/lib/config';
import { useAuth } from '@/features/auth/AuthContext';
import type { HealthStatus } from '@/types/api';

export function LandingPage() {
  const { isAuthenticated } = useAuth();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<HealthStatus>('/health', { skipAuthRefresh: true, skipAuthHeader: true })
      .then((data) => {
        if (active) {
          setHealth(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to reach API');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white shadow-xs">
              <Pencil className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-lg font-bold leading-none tracking-tight text-slate-900">
                {appConfig.appName.toUpperCase()}
              </p>
              <p className="mt-0.5 text-xs font-medium text-slate-500">{appConfig.tagline}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700"
              >
                Open Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-700"
                >
                  Register Company
                  <ArrowRight className="hidden h-4 w-4 sm:inline" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
        <section className="max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Multi-tenant workplace gaming platform
          </span>
          <h1 className="mt-5 font-display text-4xl font-bold tracking-tight text-slate-900 sm:text-6xl">
            Draw it. Guess it. Win it — with your team.
          </h1>
          <p className="mt-5 text-lg leading-relaxed text-slate-600">
            Launch a private, tenant-isolated Doodle Clash workspace for your organization.
            Onboard employees via verified email invitations, manage team roles, and get ready for
            real-time drawing battles and company tournaments.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-700"
            >
              Create Company Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Sign in to Workspace
            </Link>
          </div>
        </section>

        <section className="mt-14 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Users className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">Strict Tenant Isolation</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Every company operates inside its own membership-verified workspace. Data from one
              organization is never accessible to another.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Mail className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">Verified Onboarding</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Invite teammates individually or in bulk with hashed single-use links, expiry rules,
              and mandatory email verification.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Trophy className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">Built for Multiplayer</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Auth, roles, and workspace security are live. The real-time drawing engine,
              leaderboards, and tournaments arrive in upcoming phases.
            </p>
          </div>
        </section>

        <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Platform Status</h2>
                <p className="text-xs text-slate-500">Live check against {appConfig.apiUrl}/health</p>
              </div>
            </div>

            {loading ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Checking API…
              </span>
            ) : error ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
                <XCircle className="h-3.5 w-3.5" />
                API Unreachable
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                API Online ({health?.environment})
              </span>
            )}
          </div>

          <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-xs font-medium text-slate-500">Backend Service</p>
              <p className="mt-1 font-semibold text-slate-900">
                {loading
                  ? 'Connecting…'
                  : error
                    ? error
                    : `${health?.service} • up ${health?.uptimeSeconds}s`}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-xs font-medium text-slate-500">PostgreSQL</p>
              <p className="mt-1 font-semibold text-slate-900">
                {loading
                  ? 'Checking…'
                  : !health?.database.configured
                    ? 'DATABASE_URL not set'
                    : health.database.connected
                      ? `Connected (${health.database.latencyMs ?? 0}ms)`
                      : 'Connection error'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-xs font-medium text-slate-500">Email (Resend)</p>
              <p className="mt-1 font-semibold text-slate-900">
                {loading
                  ? 'Checking…'
                  : health?.email?.configured
                    ? 'Configured'
                    : 'RESEND_API_KEY not set'}
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
