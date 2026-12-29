import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { Alert, Button, COMMON_TIMEZONES, TextField } from '@/components/UI';
import { ApiClientError, apiRequest } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import type { CompanyProfile } from '@/types/api';

export function CompanySettingsPage() {
  const { activeCompanyId, reloadMe } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [logoUrl, setLogoUrl] = useState('');
  const [slug, setSlug] = useState('');

  useEffect(() => {
    if (!activeCompanyId) return;
    let active = true;
    setLoading(true);
    apiRequest<{ company: CompanyProfile }>('/companies/current')
      .then(({ company }) => {
        if (!active) return;
        setName(company.name);
        setDomain(company.domain ?? '');
        setTimezone(company.timezone);
        setLogoUrl(company.logoUrl ?? '');
        setSlug(company.slug);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiClientError ? err.message : 'Unable to load settings.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeCompanyId]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMessage(null);
    try {
      await apiRequest<{ company: CompanyProfile }>('/companies/current', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          domain: domain.trim() || null,
          timezone,
          logoUrl: logoUrl.trim() || null,
        }),
      });
      await reloadMe();
      setSavedMessage('Company settings saved.');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save company settings.');
    } finally {
      setSaving(false);
    }
  };

  const timezones = COMMON_TIMEZONES.includes(timezone)
    ? COMMON_TIMEZONES
    : [timezone, ...COMMON_TIMEZONES];

  return (
    <AppShell>
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
            Company Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Update your organization's workspace identity and default scheduling timezone.
          </p>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
            Loading company settings…
          </div>
        ) : (
          <form
            onSubmit={handleSave}
            className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            {error && <Alert variant="error">{error}</Alert>}
            {savedMessage && <Alert variant="success">{savedMessage}</Alert>}

            <TextField
              label="Company name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
            />

            <TextField
              label="Workspace slug"
              value={slug}
              disabled
              hint="Permanent identifier assigned when your company was registered."
            />

            <TextField
              label="Email domain (optional)"
              placeholder="acme.com"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
            />

            <div className="space-y-1.5">
              <label htmlFor="company-tz" className="block text-sm font-semibold text-slate-700">
                Timezone
              </label>
              <select
                id="company-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
              >
                {timezones.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <TextField
              label="Logo URL (optional)"
              type="url"
              placeholder="https://example.com/logo.png"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
            />

            <div className="pt-2">
              <Button type="submit" loading={saving}>
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
