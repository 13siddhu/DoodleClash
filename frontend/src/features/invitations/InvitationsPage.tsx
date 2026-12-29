import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Loader2, MailPlus, RotateCcw, Trash2, Users } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Badge, Button, TextField } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import type {
  BulkInvitationResponse,
  CompanyRole,
  EmailDeliveryResult,
  InvitationRecord,
} from '@/types/api';

function inviteStatusTone(status: string): 'green' | 'amber' | 'rose' | 'slate' {
  switch (status) {
    case 'ACCEPTED':
      return 'green';
    case 'PENDING':
      return 'amber';
    case 'REVOKED':
    case 'EXPIRED':
      return 'rose';
    default:
      return 'slate';
  }
}

export function InvitationsPage() {
  const { activeCompanyId } = useAuth();
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [singleEmail, setSingleEmail] = useState('');
  const [bulkEmails, setBulkEmails] = useState('');
  const [role, setRole] = useState<CompanyRole>('EMPLOYEE');
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    variant: 'success' | 'warning' | 'info';
    title: string;
    text: string;
  } | null>(null);

  const loadInvitations = useCallback(async () => {
    if (!activeCompanyId) return;
    setLoading(true);
    setError(null);
    const qs = statusFilter ? `?status=${statusFilter}` : '';
    try {
      const res = await apiRequest<{ invitations: InvitationRecord[] }>(`/invitations${qs}`);
      setInvitations(res.invitations);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load invitations.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, statusFilter]);

  useEffect(() => {
    void loadInvitations();
  }, [loadInvitations]);

  const handleSingleInvite = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        invitation: InvitationRecord;
        emailDelivery: EmailDeliveryResult;
      }>('/invitations', {
        method: 'POST',
        body: JSON.stringify({ email: singleEmail, role }),
      });
      setSingleEmail('');
      setFeedback(
        res.emailDelivery.delivered
          ? {
              variant: 'success',
              title: 'Invitation sent',
              text: `An email invitation was sent to ${res.invitation.email}.`,
            }
          : {
              variant: 'warning',
              title: 'Invitation created, email not delivered',
              text:
                res.emailDelivery.reason === 'RESEND_NOT_CONFIGURED'
                  ? `Stored invitation for ${res.invitation.email}, but RESEND_API_KEY is not configured on the backend.`
                  : `Stored invitation, but Resend returned an error: ${res.emailDelivery.error ?? 'Unknown error'}.`,
            },
      );
      await loadInvitations();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to send invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkInvite = async (e: FormEvent) => {
    e.preventDefault();
    const parsedEmails = bulkEmails
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);

    if (parsedEmails.length === 0) {
      setError('Enter at least one valid email address.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<BulkInvitationResponse>('/invitations/bulk', {
        method: 'POST',
        body: JSON.stringify({ emails: parsedEmails, role }),
      });
      const undelivered = res.invited.filter((i) => !i.emailDelivery.delivered).length;
      setBulkEmails('');
      setFeedback({
        variant: undelivered > 0 ? 'warning' : 'success',
        title: `Bulk invite processed: ${res.invited.length} created, ${res.skipped.length} skipped, ${res.failed.length} failed`,
        text:
          undelivered > 0
            ? `${undelivered} invitation email(s) could not be delivered (check RESEND_API_KEY configuration).`
            : 'All invitation records were processed successfully.',
      });
      await loadInvitations();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to process bulk invitations.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async (id: string) => {
    setBusyId(id);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        invitation: InvitationRecord;
        emailDelivery: EmailDeliveryResult;
      }>(`/invitations/${id}/resend`, { method: 'POST' });
      setFeedback(
        res.emailDelivery.delivered
          ? {
              variant: 'success',
              title: 'Invitation resent',
              text: `Fresh invitation link sent to ${res.invitation.email}.`,
            }
          : {
              variant: 'warning',
              title: 'Token rotated, email not delivered',
              text:
                res.emailDelivery.reason === 'RESEND_NOT_CONFIGURED'
                  ? 'RESEND_API_KEY is not configured on the backend server.'
                  : `Resend returned an error: ${res.emailDelivery.error ?? 'Unknown error'}.`,
            },
      );
      await loadInvitations();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to resend invitation.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (id: string) => {
    setBusyId(id);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/invitations/${id}`, { method: 'DELETE' });
      setFeedback({
        variant: 'info',
        title: 'Invitation revoked',
        text: 'The invitation link can no longer be used.',
      });
      await loadInvitations();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to revoke invitation.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Invitations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Invite employees with single-use, hashed, expiring email links scoped to your company.
          </p>
        </div>

        {error && <Alert variant="error">{error}</Alert>}
        {feedback && (
          <Alert variant={feedback.variant} title={feedback.title}>
            {feedback.text}
          </Alert>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-slate-900">Send Invitations</h2>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setMode('single')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  mode === 'single' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                <MailPlus className="h-3.5 w-3.5" />
                Single
              </button>
              <button
                type="button"
                onClick={() => setMode('bulk')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  mode === 'bulk' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Bulk
              </button>
            </div>
          </div>

          {mode === 'single' ? (
            <form onSubmit={handleSingleInvite} className="grid gap-4 sm:grid-cols-[1fr_180px_auto] sm:items-end">
              <TextField
                label="Employee email"
                type="email"
                placeholder="alex@company.com"
                value={singleEmail}
                onChange={(e) => setSingleEmail(e.target.value)}
                required
              />
              <div className="space-y-1.5">
                <label htmlFor="invite-role" className="block text-sm font-semibold text-slate-700">
                  Role
                </label>
                <select
                  id="invite-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as CompanyRole)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none"
                >
                  <option value="EMPLOYEE">Employee</option>
                  <option value="COMPANY_ADMIN">Company Admin</option>
                </select>
              </div>
              <Button type="submit" loading={submitting}>
                Send Invite
              </Button>
            </form>
          ) : (
            <form onSubmit={handleBulkInvite} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="bulk-emails" className="block text-sm font-semibold text-slate-700">
                  Employee email addresses (comma, semicolon, or newline separated — max 100)
                </label>
                <textarea
                  id="bulk-emails"
                  rows={4}
                  placeholder={'alex@company.com\npriya@company.com\njordan@company.com'}
                  value={bulkEmails}
                  onChange={(e) => setBulkEmails(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
                  required
                />
              </div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="w-48 space-y-1.5">
                  <label htmlFor="bulk-role" className="block text-sm font-semibold text-slate-700">
                    Assigned role
                  </label>
                  <select
                    id="bulk-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as CompanyRole)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none"
                  >
                    <option value="EMPLOYEE">Employee</option>
                    <option value="COMPANY_ADMIN">Company Admin</option>
                  </select>
                </div>
                <Button type="submit" loading={submitting}>
                  Send Bulk Invitations
                </Button>
              </div>
            </form>
          )}
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-bold text-slate-900">Invitation History</h2>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter invitations by status"
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="EXPIRED">Expired</option>
              <option value="REVOKED">Revoked</option>
            </select>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
              Loading invitations…
            </div>
          ) : invitations.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No invitations found yet. Use the form above to invite your team.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Expires</th>
                    <th className="px-5 py-3">Invited By</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invitations.map((inv) => {
                    const canManage =
                      inv.effectiveStatus === 'PENDING' || inv.effectiveStatus === 'EXPIRED';
                    const isBusy = busyId === inv.id;
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 font-medium text-slate-900">{inv.email}</td>
                        <td className="px-5 py-3.5">
                          <Badge tone={inv.role === 'COMPANY_ADMIN' ? 'brand' : 'slate'}>
                            {inv.role === 'COMPANY_ADMIN' ? 'Admin' : 'Employee'}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge tone={inviteStatusTone(inv.effectiveStatus)}>
                            {inv.effectiveStatus}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500">
                          {new Date(inv.expiresAt).toLocaleString()}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600">
                          {inv.invitedBy.displayName}
                        </td>
                        <td className="px-5 py-3.5">
                          {canManage ? (
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                loading={isBusy}
                                onClick={() => handleResend(inv.id)}
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Resend
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                loading={isBusy}
                                onClick={() => handleRevoke(inv.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                                Revoke
                              </Button>
                            </div>
                          ) : (
                            <span className="block text-right text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
