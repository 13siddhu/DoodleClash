import { useCallback, useEffect, useState } from 'react';
import { Loader2, Search, Shield, UserCheck, UserX } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Avatar, Badge, Button } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import type { CompanyMember, CompanyRole, MembershipStatus } from '@/types/api';

function statusBadgeTone(status: MembershipStatus): 'green' | 'amber' | 'rose' | 'slate' {
  switch (status) {
    case 'ACTIVE':
      return 'green';
    case 'PENDING_VERIFICATION':
    case 'INVITED':
      return 'amber';
    case 'SUSPENDED':
    case 'REMOVED':
      return 'rose';
    default:
      return 'slate';
  }
}

export function EmployeesPage() {
  const { activeCompanyId } = useAuth();
  const [members, setMembers] = useState<CompanyMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const loadMembers = useCallback(async () => {
    if (!activeCompanyId) return;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (statusFilter) params.set('status', statusFilter);
    if (roleFilter) params.set('role', roleFilter);
    const qs = params.toString();

    try {
      const res = await apiRequest<{ members: CompanyMember[] }>(
        `/companies/current/members${qs ? `?${qs}` : ''}`,
      );
      setMembers(res.members);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load employees.');
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, search, statusFilter, roleFilter]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleUpdateMember = async (
    memberId: string,
    payload: { role?: CompanyRole; status?: 'ACTIVE' | 'SUSPENDED' | 'REMOVED' },
  ) => {
    setBusyId(memberId);
    setError(null);
    setActionMessage(null);
    try {
      const res = await apiRequest<{ member: CompanyMember }>(
        `/companies/current/members/${memberId}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
      );
      setMembers((prev) => prev.map((m) => (m.id === memberId ? res.member : m)));
      setActionMessage(`Updated membership for ${res.member.user.displayName}.`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update employee.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Employee Directory
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            View members in your company workspace, adjust company roles, and manage access.
          </p>
        </div>

        {error && <Alert variant="error">{error}</Alert>}
        {actionMessage && <Alert variant="success">{actionMessage}</Alert>}

        <div className="flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              placeholder="Search by name or email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter by role"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-brand-500 focus:outline-none"
          >
            <option value="">All roles</option>
            <option value="COMPANY_ADMIN">Company Admin</option>
            <option value="EMPLOYEE">Employee</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-brand-500 focus:outline-none"
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING_VERIFICATION">Pending verification</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="REMOVED">Removed</option>
          </select>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
              Loading members…
            </div>
          ) : members.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No employees matched your filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Employee</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Joined</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((member) => {
                    const isBusy = busyId === member.id;
                    const isAdmin = member.role === 'COMPANY_ADMIN';
                    return (
                      <tr key={member.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <Avatar
                              name={member.user.displayName}
                              color={member.user.avatarColor}
                              size="sm"
                            />
                            <div>
                              <p className="font-semibold text-slate-900">
                                {member.user.displayName}
                              </p>
                              <p className="text-xs text-slate-500">{member.user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge tone={isAdmin ? 'brand' : 'slate'}>
                            {isAdmin ? 'Company Admin' : 'Employee'}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge tone={statusBadgeTone(member.status)}>
                            {member.status.replace('_', ' ')}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500">
                          {member.joinedAt
                            ? new Date(member.joinedAt).toLocaleDateString()
                            : 'Pending'}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              loading={isBusy}
                              onClick={() =>
                                handleUpdateMember(member.id, {
                                  role: isAdmin ? 'EMPLOYEE' : 'COMPANY_ADMIN',
                                })
                              }
                            >
                              <Shield className="h-3.5 w-3.5" />
                              {isAdmin ? 'Make Employee' : 'Make Admin'}
                            </Button>

                            {member.status === 'ACTIVE' ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                loading={isBusy}
                                onClick={() =>
                                  handleUpdateMember(member.id, { status: 'SUSPENDED' })
                                }
                              >
                                <UserX className="h-3.5 w-3.5 text-rose-600" />
                                Suspend
                              </Button>
                            ) : member.status === 'SUSPENDED' || member.status === 'REMOVED' ? (
                              <Button
                                size="sm"
                                variant="outline"
                                loading={isBusy}
                                onClick={() =>
                                  handleUpdateMember(member.id, { status: 'ACTIVE' })
                                }
                              >
                                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                                Activate
                              </Button>
                            ) : null}
                          </div>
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
