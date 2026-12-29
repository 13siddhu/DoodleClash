import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '@/components/AuthLayout';
import { Alert, Button, TextField } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import type { EmailDeliveryResult } from '@/types/api';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResendMessage(null);
    setUnverifiedEmail(false);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
        if (err.code === 'EMAIL_NOT_VERIFIED') {
          setUnverifiedEmail(true);
        }
      } else {
        setError('Unable to sign in right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setResendMessage(null);
    try {
      const res = await apiRequest<{
        sent: true;
        message: string;
        emailDelivery?: EmailDeliveryResult;
      }>('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
        skipAuthRefresh: true,
        skipAuthHeader: true,
      });
      if (res.emailDelivery && !res.emailDelivery.delivered) {
        setResendMessage(
          res.emailDelivery.reason === 'RESEND_NOT_CONFIGURED'
            ? 'Email delivery is not configured (RESEND_API_KEY missing on server).'
            : `Email delivery failed: ${res.emailDelivery.error ?? 'Unknown error'}`,
        );
      } else {
        setResendMessage(res.message);
      }
    } catch (err) {
      setResendMessage(err instanceof Error ? err.message : 'Could not resend verification email.');
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to access your company workspace."
      footer={
        <>
          Launching a new team?{' '}
          <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700">
            Register your company
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}

        {unverifiedEmail && (
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
            <p className="font-medium">Need a new verification link?</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={resending}
              onClick={handleResend}
            >
              Resend verification email
            </Button>
          </div>
        )}

        {resendMessage && <Alert variant="info">{resendMessage}</Alert>}

        <TextField
          label="Work email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        <Button type="submit" className="w-full" size="lg" loading={submitting}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}
