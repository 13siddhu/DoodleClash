import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, ShieldCheck } from 'lucide-react';
import { appConfig } from '@/lib/config';

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-xs">
              <Pencil className="h-4 w-4" />
            </div>
            <div>
              <p className="font-display text-base font-bold leading-none text-slate-900">
                {appConfig.appName.toUpperCase()}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-slate-500">{appConfig.tagline}</p>
            </div>
          </Link>
          <div className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 sm:flex">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Tenant-isolated workspaces
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-md">
          <div className="mb-6 text-center">
            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
              {title}
            </h1>
            <p className="mt-2 text-sm text-slate-600">{subtitle}</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
            {children}
          </div>

          {footer && <div className="mt-6 text-center text-sm text-slate-600">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
