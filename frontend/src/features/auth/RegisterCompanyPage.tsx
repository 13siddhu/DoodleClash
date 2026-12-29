import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail } from 'lucide-react';
import { AuthLayout } from '@/components/AuthLayout';
import { Alert, Button, COMMON_TIMEZONES, TextField } from '@/components/UI';
import { ApiClientError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import type { RegisterCompanyResponse } from '@/types/api';

export function RegisterCompanyPage() {
  const { registerCompany } = useAuth();
  const [companyName, setCompanyName] = useState('');
  const [companyDomain, setCompanyDomain] = useState('');
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  );
  const [adminName, setAdminName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RegisterCompanyResponse | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const response = await registerCompany({
        companyName,
        ...(companyDomain.trim() ? { companyDomain: companyDomain.trim() } : {}),
        timezone,
        adminName,
        email,
        password,
      });
      setResult(response);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to register company right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <AuthLayout
        title="Verify your email"
        subtitle={`One quick step to launch ${result.company.name}.`}
      >
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <Mail className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <p className="font-semibold text-slate-900">Workspace created for {result.company.name}</p>
            <p className="text-sm text-slate-600">
              Your admin account <span className="font-semibold">{result.user.email}</span> must be
              verified before signing in.
            </p>
          </div>

          {result.emailDelivery.delivered ? (
            <Alert variant="success" title="Verification email sent">
              Check your inbox and click the single-use verification link to activate your
              workspace.
            </Alert>
          ) : (
            <Alert variant="warning" title="Email could not be delivered automatically">
              {result.emailDelivery.reason === 'RESEND_NOT_CONFIGURED'
                ? 'Resend email credentials (RESEND_API_KEY) are not configured on the backend server yet. Configure Resend and request a new verification email.'
                : `Email provider returned an error: ${result.emailDelivery.error ?? 'Unknown error'}.`}
            </Alert>
          )}

          <div className="flex flex-col gap-2.5 pt-2">
            <Link
              to="/verify-email"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
            >
              <CheckCircle2 className="h-4 w-4" />
              Go to Verification Page
            </Link>
            <Link
              to="/login"
              className="text-sm font-semibold text-slate-600 hover:text-slate-900"
            >
              Back to Sign in
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  const timezones = COMMON_TIMEZONES.includes(timezone)
    ? COMMON_TIMEZONES
    : [timezone, ...COMMON_TIMEZONES];

  return (
    <AuthLayout
      title="Create your company workspace"
      subtitle="The first account becomes your Company Admin."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        <TextField
          label="Company name"
          name="companyName"
          placeholder="Acme Studios"
          value={companyName}
          onChange={(e) => setCompanyName(e.target.value)}
          required
          minLength={2}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Company domain (optional)"
            name="companyDomain"
            placeholder="acme.com"
            value={companyDomain}
            onChange={(e) => setCompanyDomain(e.target.value)}
          />
          <div className="space-y-1.5">
            <label htmlFor="timezone" className="block text-sm font-semibold text-slate-700">
              Timezone
            </label>
            <select
              id="timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            >
              {timezones.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <hr className="border-slate-100" />

        <TextField
          label="Your full name (Company Admin)"
          name="adminName"
          placeholder="Priya Sharma"
          value={adminName}
          onChange={(e) => setAdminName(e.target.value)}
          required
          minLength={2}
        />

        <TextField
          label="Work email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="priya@acme.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="Create a strong password"
          hint="Minimum 8 characters with uppercase, lowercase, and a number."
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
        />

        <Button type="submit" className="w-full" size="lg" loading={submitting}>
          Create Workspace
        </Button>
      </form>
    </AuthLayout>
  );
}
