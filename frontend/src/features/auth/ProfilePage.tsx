import { useState, type FormEvent } from 'react';
import { Building2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Avatar, Badge, Button, TextField } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import type { SafeUser } from '@/types/api';

const SWATCHES = [
  '#4F46E5',
  '#7C3AED',
  '#DB2777',
  '#E11D48',
  '#EA580C',
  '#D97706',
  '#059669',
  '#0284C7',
];

export function ProfilePage() {
  const { user, memberships, setUser, switchCompany, activeCompanyId } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor ?? '#4F46E5');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ user: SafeUser }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, avatarColor }),
      });
      setUser(res.user);
      setSuccess('Profile updated.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            My Profile
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Customize how you appear across your company workspaces and game lobbies.
          </p>
        </div>

        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          {error && <Alert variant="error">{error}</Alert>}
          {success && <Alert variant="success">{success}</Alert>}

          <div className="flex items-center gap-4">
            <Avatar name={displayName || user?.displayName || 'DC'} color={avatarColor} size="lg" />
            <div>
              <p className="font-bold text-slate-900">{user?.email}</p>
              <p className="text-xs text-slate-500">
                Email verified:{' '}
                {user?.emailVerifiedAt
                  ? new Date(user.emailVerifiedAt).toLocaleDateString()
                  : 'Pending'}
              </p>
            </div>
          </div>

          <TextField
            label="Display name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            minLength={2}
          />

          <div className="space-y-2">
            <p className="text-sm font-semibold text-slate-700">Avatar color</p>
            <div className="flex flex-wrap gap-2.5">
              {SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setAvatarColor(swatch)}
                  aria-label={`Select color ${swatch}`}
                  className={`h-8 w-8 cursor-pointer rounded-full transition ${
                    avatarColor === swatch ? 'ring-2 ring-slate-900 ring-offset-2' : 'opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          <Button type="submit" loading={saving}>
            Save Profile
          </Button>
        </form>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-bold text-slate-900">Company Memberships</h2>
          <p className="mt-1 text-sm text-slate-500">
            Accounts can belong to multiple isolated company workspaces.
          </p>

          <div className="mt-4 space-y-3">
            {memberships.length === 0 ? (
              <p className="text-sm text-slate-500">No memberships found.</p>
            ) : (
              memberships.map((m) => (
                <div
                  key={m.membershipId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{m.companyName}</p>
                      <div className="mt-0.5 flex gap-2">
                        <Badge tone={m.role === 'COMPANY_ADMIN' ? 'brand' : 'slate'}>
                          {m.role === 'COMPANY_ADMIN' ? 'Company Admin' : 'Employee'}
                        </Badge>
                        <Badge tone={m.status === 'ACTIVE' ? 'green' : 'amber'}>
                          {m.status.replace('_', ' ')}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  {m.status === 'ACTIVE' && m.companyStatus === 'ACTIVE' && (
                    <Button
                      size="sm"
                      variant={m.companyId === activeCompanyId ? 'secondary' : 'outline'}
                      onClick={() => switchCompany(m.companyId)}
                      disabled={m.companyId === activeCompanyId}
                    >
                      {m.companyId === activeCompanyId ? 'Active' : 'Switch'}
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
