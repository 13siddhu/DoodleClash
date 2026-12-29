import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Building2, CheckCircle2, Loader2 } from 'lucide-react';
import { AuthLayout } from '@/components/AuthLayout';
import { Alert, Badge, Button, TextField } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import type { AcceptInvitationResponse, VerifyInvitationResponse } from '@/types/api';

export function AcceptInvitationPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [checking, setChecking] = useState(Boolean(token));
  const [inviteInfo, setInviteInfo] = useState<VerifyInvitationResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(
    token ? null : 'Invitation token is missing from this link.',
  );

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<AcceptInvitationResponse | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setChecking(true);

    apiRequest<VerifyInvitationResponse>(`/invitations/verify/${encodeURIComponent(token)}`, {
      skipAuthRefresh: true,
      skipAuthHeader: true,
    })
      .then((info) => {
        if (!active) return;
        setInviteInfo(info);
        setEmail(info.email);
        setVerifyError(null);
      })
      .catch((err) => {
        if (!active) return;
        setVerifyError(
          err instanceof ApiClientError ? err.message : 'Invitation link could not be validated.',
        );
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleAccept = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !inviteInfo) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const payload = inviteInfo.existingUser
        ? { token, email, existingAccountPassword: password }
        : { token, email, displayName, password };

      const res = await apiRequest<AcceptInvitationResponse>('/invitations/accept', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAccepted(res);
    } catch (err) {
      setSubmitError(
        err instanceof ApiClientError ? err.message : 'Unable to accept invitation.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (accepted) {
    return (
      <AuthLayout
        title="Invitation accepted!"
        subtitle={`Welcome to ${accepted.companyName}.`}
      >
        <div className="space-y-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>

          {accepted.verificationRequired ? (
            <>
              <p className="text-sm text-slate-600">
                Your account has been created with a pending membership. Please verify your email
                address before signing in.
              </p>
              {accepted.emailDelivery && !accepted.emailDelivery.delivered ? (
                <Alert variant="warning" title="Email delivery unavailable">
                  {accepted.emailDelivery.reason === 'RESEND_NOT_CONFIGURED'
                    ? 'RESEND_API_KEY is not configured on the backend server yet, so the verification email could not be delivered.'
                    : `Email delivery failed: ${accepted.emailDelivery.error ?? 'Unknown error'}`}
                </Alert>
              ) : (
                <Alert variant="success" title="Verification email sent">
                  Click the link sent to your inbox to activate your membership.
                </Alert>
              )}
              <Link
                to="/verify-email"
                className="inline-flex w-full items-center justify-center rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
              >
                Go to Email Verification
              </Link>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-600">
                Your existing verified account now has active{' '}
                <strong>{accepted.role === 'COMPANY_ADMIN' ? 'Company Admin' : 'Employee'}</strong>{' '}
                access to <strong>{accepted.companyName}</strong>.
              </p>
              <Link
                to="/login"
                className="inline-flex w-full items-center justify-center rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
              >
                Sign in to Workspace
              </Link>
            </>
          )}
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Join your team"
      subtitle="Accept your Doodle Clash workspace invitation."
      footer={
        <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
          Already have access? Sign in
        </Link>
      }
    >
      {checking && (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
          <p className="text-sm font-medium text-slate-600">Validating invitation link…</p>
        </div>
      )}

      {!checking && verifyError && (
        <Alert variant="error" title="Invitation unavailable">
          {verifyError}
        </Alert>
      )}

      {!checking && inviteInfo && (
        <form onSubmit={handleAccept} className="space-y-4">
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-slate-900">{inviteInfo.companyName}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <Badge tone="brand">
                  {inviteInfo.role === 'COMPANY_ADMIN' ? 'Company Admin' : 'Employee'}
                </Badge>
                <span>Expires {new Date(inviteInfo.expiresAt).toLocaleDateString()}</span>
              </div>
            </div>
          </div>

          {submitError && <Alert variant="error">{submitError}</Alert>}

          <TextField
            label="Invited email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            hint="Must match the invited email address."
          />

          {inviteInfo.existingUser ? (
            <>
              <Alert variant="info">
                An account already exists for <strong>{inviteInfo.email}</strong>. Enter your
                existing password to join <strong>{inviteInfo.companyName}</strong>.
              </Alert>
              <TextField
                label="Existing account password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </>
          ) : (
            <>
              <TextField
                label="Full name"
                placeholder="Jordan Lee"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                minLength={2}
              />
              <TextField
                label="Create password"
                type="password"
                autoComplete="new-password"
                hint="Minimum 8 characters with uppercase, lowercase, and a number."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
            </>
          )}

          <Button type="submit" className="w-full" size="lg" loading={submitting}>
            Accept Invitation
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
