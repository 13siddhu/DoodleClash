import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { CheckCircle2, Database, Loader2, Pencil, Sparkles, Trophy, Users, XCircle } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { appConfig } from '@/lib/config';
import type { HealthStatus } from '@/types/api';

function FoundationLanding() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<HealthStatus>('/health')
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
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
              <Pencil className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-lg font-bold tracking-tight text-slate-900">
                {appConfig.appName.toUpperCase()}
              </p>
              <p className="text-xs font-medium text-slate-500">{appConfig.tagline}</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            <Sparkles className="h-3.5 w-3.5" />
            Phase 1 Foundation
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-16">
        <section className="max-w-3xl">
          <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Workplace drawing battles, built for isolated company teams.
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-slate-600">
            Doodle Clash is a multi-tenant SaaS gaming platform. Organizations onboard their
            employees securely, spin up real-time drawing and guessing rooms, schedule recurring
            events, and run internal tournaments.
          </p>
        </section>

        <section className="mt-12 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              <Users className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">Strict Tenant Isolation</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Membership-based workspace model with company-scoped indexes ready for PostgreSQL
              Row Level Security.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Pencil className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">Real-Time Multiplayer</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Single Node.js + Socket.IO modular monolith powering synchronized canvas strokes,
              timers, and authoritative scoring.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Trophy className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">Events & Tournaments</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Database-backed scheduling, company leaderboards, and qualification-to-final
              tournament brackets.
            </p>
          </div>
        </section>

        <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">System Health</h2>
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

          <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-xs font-medium text-slate-500">Backend Service</p>
              <p className="mt-1 font-semibold text-slate-900">
                {loading
                  ? 'Connecting…'
                  : error
                    ? error
                    : `${health?.service} • uptime ${health?.uptimeSeconds}s`}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-xs font-medium text-slate-500">PostgreSQL Database</p>
              <p className="mt-1 font-semibold text-slate-900">
                {loading
                  ? 'Checking…'
                  : !health
                    ? 'Unknown'
                    : !health.database.configured
                      ? 'Not configured (set DATABASE_URL in backend/.env)'
                      : health.database.connected
                        ? `Connected (${health.database.latencyMs ?? 0}ms)`
                        : `Connection error: ${health.database.error ?? 'unavailable'}`}
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="*" element={<FoundationLanding />} />
      </Routes>
    </BrowserRouter>
  );
}
