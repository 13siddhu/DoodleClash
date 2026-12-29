import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { AuthLayout } from '@/components/AuthLayout';
import { Alert, Button, TextField } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import type { EmailDeliveryResult } from '@/types/api';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [status, setStatus] = useState<'idle' | 'verifying' | 'success' | 'error'>(
    token ? 'verifying' : 'idle',
  );
  const [message, setMessage] = useState<string>('');
  const [verifiedCompany, setVerifiedCompany] = useState<string | null>(null);

  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendResult, setResendResult] = useState<{
    variant: 'info' | 'warning' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setStatus('verifying');

    apiRequest<{
      verified: true;
      purpose: string;
      email: string;
      companyName: string | null;
    }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
      skipAuthRefresh: true,
      skipAuthHeader: true,
    })
      .then((res) => {
        if (!active) return;
        setStatus('success');
        setVerifiedCompany(res.companyName);
        setMessage(`Your email (${res.email}) has been verified and your workspace access is active.`);
      })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setMessage(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to verify email token. It may be invalid or expired.',
        );
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleResend = async (e: FormEvent) => {
    e.preventDefault();
    setResending(true);
    setResendResult(null);
    try {
      const res = await apiRequest<{
        sent: true;
        message: string;
        emailDelivery?: EmailDeliveryResult;
      }>('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email: resendEmail }),
        skipAuthRefresh: true,
        skipAuthHeader: true,
      });

      if (res.emailDelivery && !res.emailDelivery.delivered) {
        setResendResult({
          variant: 'warning',
          text:
            res.emailDelivery.reason === 'RESEND_NOT_CONFIGURED'
              ? 'Resend email delivery (RESEND_API_KEY) is not configured on the backend server yet.'
              : `Email delivery failed: ${res.emailDelivery.error ?? 'Unknown error'}`,
        });
      } else {
        setResendResult({ variant: 'info', text: res.message });
      }
    } catch (err) {
      setResendResult({
        variant: 'error',
        text: err instanceof Error ? err.message : 'Unable to send verification email.',
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Email verification"
      subtitle="Confirm your email address to activate your Doodle Clash access."
      footer={
        <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
          Return to Sign in
        </Link>
      }
    >
      {status === 'verifying' && (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
          <p className="text-sm font-medium text-slate-600">Verifying your link…</p>
        </div>
      )}

      {status === 'success' && (
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-slate-900">
              {verifiedCompany ? `${verifiedCompany} is ready!` : 'Email verified!'}
            </h2>
            <p className="text-sm text-slate-600">{message}</p>
          </div>
          <Link
            to="/login"
            className="inline-flex w-full items-center justify-center rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            Sign in to Workspace
          </Link>
        </div>
      )}

      {(status === 'error' || status === 'idle') && (
        <div className="space-y-5">
          {status === 'error' && (
            <Alert variant="error" title="Verification failed">
              <div className="flex items-start gap-2">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{message}</span>
              </div>
            </Alert>
          )}

          {status === 'idle' && (
            <Alert variant="info" title="Open your verification link">
              Click the link from your verification email, or enter your email below to request a
              fresh verification email.
            </Alert>
          )}

          <form onSubmit={handleResend} className="space-y-4">
            <TextField
              label="Account email"
              type="email"
              placeholder="you@company.com"
              value={resendEmail}
              onChange={(e) => setResendEmail(e.target.value)}
              required
            />
            {resendResult && <Alert variant={resendResult.variant}>{resendResult.text}</Alert>}
            <Button type="submit" className="w-full" loading={resending}>
              Resend Verification Email
            </Button>
          </form>
        </div>
      )}
    </AuthLayout>
  );
}
