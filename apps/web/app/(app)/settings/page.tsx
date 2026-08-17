'use client';

import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/app-shell';
import { AsyncSection, Stat, useApi } from '@/components/data';
import { useAuth } from '@/components/auth-provider';
import { api } from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorNote,
  Input,
  Label,
  Modal,
  Select,
  StatusBadge,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { formatDate, formatMoney, humanEnum } from '@/lib/utils';
import type { Office, TeamMember } from '@/lib/types';

interface Firm {
  id: string;
  name: string;
  slug: string;
  soloPractitioner: boolean;
  twilioNumber: string | null;
  whatsappNumber: string | null;
  consultationFeeCents: number;
  primaryColor: string;
  plan: string;
  billedSeats: number;
}

interface Subscription {
  pricingModel: string;
  billableSeats: number;
  perSeatCents: number;
  recurringTotalCents: number;
  plan: string;
  planName: string;
  billingInterval: string;
  status: string;
  trialEndsAt: string | null;
  caseLimit: number | null;
  casesUsed: number;
  features: string[];
  stripeEnabled: boolean;
  invoices: {
    id: string;
    number: string | null;
    amountDueCents: number;
    amountPaidCents: number;
    currency: string;
    status: string;
    createdAt: string;
  }[];
}

const TABS = ['Firm', 'Offices', 'Team', 'Billing'] as const;

export default function SettingsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Firm');
  const firm = useApi<Firm>('/tenant');
  const solo = firm.data?.soloPractitioner ?? false;
  const tabs = TABS.filter((value) => value !== 'Team' || !solo);
  const active = tabs.includes(tab) ? tab : 'Firm';

  return (
    <>
      <PageHeader
        title="Settings"
        description="Firm profile, offices, team and per-seat billing."
      />
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {tabs.map((value) => (
          <Button
            key={value}
            size="sm"
            variant={active === value ? 'default' : 'outline'}
            onClick={() => setTab(value)}
          >
            {value}
          </Button>
        ))}
      </div>
      {active === 'Firm' ? <FirmSettings /> : null}
      {active === 'Offices' ? <OfficeSettings /> : null}
      {active === 'Team' ? <TeamSettings /> : null}
      {active === 'Billing' ? <BillingSettings /> : null}
    </>
  );
}

function FirmSettings() {
  const firm = useApi<Firm>('/tenant');
  const { refreshUser } = useAuth();
  const [form, setForm] = useState({
    name: '',
    twilioNumber: '',
    whatsappNumber: '',
    consultationFee: '0',
    soloPractitioner: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (firm.data) {
      setForm({
        name: firm.data.name,
        twilioNumber: firm.data.twilioNumber ?? '',
        whatsappNumber: firm.data.whatsappNumber ?? '',
        consultationFee: String(firm.data.consultationFeeCents / 100),
        soloPractitioner: firm.data.soloPractitioner,
      });
    }
  }, [firm.data]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/tenant', {
        method: 'PATCH',
        body: {
          name: form.name,
          twilioNumber: form.twilioNumber || undefined,
          whatsappNumber: form.whatsappNumber || undefined,
          consultationFeeCents: Math.round(Number(form.consultationFee) * 100),
          soloPractitioner: form.soloPractitioner,
        },
      });
      setBanner('Firm settings saved.');
      await Promise.all([firm.mutate(), refreshUser()]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save settings');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Firm profile</CardTitle>
        <CardDescription>
          Solo mode is for a single lawyer running the whole firm — assignments default to the owner
          and team management is hidden.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="name">Firm name</Label>
            <Input
              id="name"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="twilio">Firm calling number</Label>
            <Input
              id="twilio"
              value={form.twilioNumber}
              placeholder="+16475550100"
              onChange={(event) => setForm({ ...form, twilioNumber: event.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="whatsapp">WhatsApp number</Label>
            <Input
              id="whatsapp"
              value={form.whatsappNumber}
              placeholder="+16475550100"
              onChange={(event) => setForm({ ...form, whatsappNumber: event.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="fee">Default paid consultation fee (CAD)</Label>
            <Input
              id="fee"
              type="number"
              min="0"
              step="10"
              value={form.consultationFee}
              onChange={(event) => setForm({ ...form, consultationFee: event.target.value })}
            />
          </div>
          <div className="flex items-end gap-2">
            <input
              id="solo"
              type="checkbox"
              className="h-4 w-4"
              checked={form.soloPractitioner}
              onChange={(event) => setForm({ ...form, soloPractitioner: event.target.checked })}
            />
            <Label htmlFor="solo">Solo practitioner mode</Label>
          </div>
          <div className="sm:col-span-2">
            <ErrorNote message={error} />
            {banner ? <p className="text-sm text-emerald-700">{banner}</p> : null}
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save firm settings'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function OfficeSettings() {
  const offices = useApi<Office[]>('/offices');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', city: '', province: '', phone: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/offices', {
        method: 'POST',
        body: {
          name: form.name,
          city: form.city || undefined,
          province: form.province || undefined,
          phone: form.phone || undefined,
        },
      });
      setOpen(false);
      setForm({ name: '', city: '', province: '', phone: '' });
      await offices.mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the office');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div>
          <CardTitle>Office locations</CardTitle>
          <CardDescription>Leads, cases and staff can each belong to a location.</CardDescription>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          Add office
        </Button>
      </CardHeader>
      <CardContent className="p-0 sm:p-0">
        <AsyncSection {...offices} empty={{ title: 'No offices yet' }}>
          {(data) => (
            <Table>
              <thead>
                <tr>
                  <Th>Office</Th>
                  <Th>City</Th>
                  <Th>Staff</Th>
                  <Th>Leads</Th>
                  <Th>Cases</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.map((office) => (
                  <tr key={office.id}>
                    <Td>
                      {office.name}{' '}
                      {office.isPrimary ? (
                        <Badge tone="primary" className="ml-1">
                          primary
                        </Badge>
                      ) : null}
                    </Td>
                    <Td>{[office.city, office.province].filter(Boolean).join(', ') || '—'}</Td>
                    <Td>{office._count?.users ?? 0}</Td>
                    <Td>{office._count?.contacts ?? 0}</Td>
                    <Td>{office._count?.cases ?? 0}</Td>
                    <Td>
                      {office.isPrimary ? null : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            await api(`/offices/${office.id}`, {
                              method: 'PATCH',
                              body: { isPrimary: true },
                            });
                            await offices.mutate();
                          }}
                        >
                          Make primary
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </AsyncSection>
      </CardContent>

      <Modal open={open} onClose={() => setOpen(false)} title="Add office">
        <form className="space-y-3" onSubmit={submit}>
          <div className="space-y-1">
            <Label htmlFor="officeName">Name</Label>
            <Input
              id="officeName"
              required
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="city">City</Label>
              <Input
                id="city"
                value={form.city}
                onChange={(event) => setForm({ ...form, city: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="province">Province</Label>
              <Input
                id="province"
                value={form.province}
                onChange={(event) => setForm({ ...form, province: event.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="officePhone">Phone</Label>
            <Input
              id="officePhone"
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
          </div>
          <ErrorNote message={error} />
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Saving…' : 'Add office'}
          </Button>
        </form>
      </Modal>
    </Card>
  );
}

function TeamSettings() {
  const team = useApi<TeamMember[]>('/users');
  const offices = useApi<Office[]>('/offices');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    email: '',
    firstName: '',
    lastName: '',
    role: 'TELECALLER',
    officeId: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ inviteUrl?: string }>('/users/invite', {
        method: 'POST',
        body: { ...form, officeId: form.officeId || undefined },
      });
      setOpen(false);
      setBanner(
        result.inviteUrl
          ? `Invitation created. Share this link: ${result.inviteUrl}`
          : 'Invitation emailed.',
      );
      await team.mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not invite the user');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div>
          <CardTitle>Team</CardTitle>
          <CardDescription>
            Each active staff member counts as one billable seat per month.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          Invite user
        </Button>
      </CardHeader>
      <CardContent className="p-0 sm:p-0">
        {banner ? <p className="p-4 text-sm text-emerald-700 break-all">{banner}</p> : null}
        <AsyncSection {...team} empty={{ title: 'No team members' }}>
          {(data) => (
            <Table>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th>Role</Th>
                  <Th>Office</Th>
                  <Th>Status</Th>
                  <Th>MFA</Th>
                  <Th>Leads</Th>
                  <Th>Last login</Th>
                </tr>
              </thead>
              <tbody>
                {data.map((member) => (
                  <tr key={member.id}>
                    <Td>
                      <p className="font-medium">
                        {member.firstName} {member.lastName}
                      </p>
                      <p className="text-xs text-muted-foreground">{member.email}</p>
                    </Td>
                    <Td>{humanEnum(member.role)}</Td>
                    <Td>{member.office?.name ?? '—'}</Td>
                    <Td>
                      <StatusBadge value={member.status} />
                    </Td>
                    <Td>
                      <Badge tone={member.mfaEnabled ? 'success' : 'warning'}>
                        {member.mfaEnabled ? 'on' : 'off'}
                      </Badge>
                    </Td>
                    <Td>{member._count?.assignedLeads ?? 0}</Td>
                    <Td className="whitespace-nowrap">{formatDate(member.lastLoginAt)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </AsyncSection>
      </CardContent>

      <Modal open={open} onClose={() => setOpen(false)} title="Invite team member">
        <form className="space-y-3" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="inviteFirst">First name</Label>
              <Input
                id="inviteFirst"
                required
                value={form.firstName}
                onChange={(event) => setForm({ ...form, firstName: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="inviteLast">Last name</Label>
              <Input
                id="inviteLast"
                required
                value={form.lastName}
                onChange={(event) => setForm({ ...form, lastName: event.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="inviteEmail">Work email</Label>
            <Input
              id="inviteEmail"
              type="email"
              required
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="inviteRole">Role</Label>
              <Select
                id="inviteRole"
                value={form.role}
                onChange={(event) => setForm({ ...form, role: event.target.value })}
              >
                {[
                  'LAWYER',
                  'CONSULTANT',
                  'CASE_MANAGER',
                  'FILING_MANAGER',
                  'TELECALLER',
                  'ASSISTANT',
                ].map((role) => (
                  <option key={role} value={role}>
                    {humanEnum(role)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="inviteOffice">Office</Label>
              <Select
                id="inviteOffice"
                value={form.officeId}
                onChange={(event) => setForm({ ...form, officeId: event.target.value })}
              >
                <option value="">Unassigned</option>
                {(offices.data ?? []).map((office) => (
                  <option key={office.id} value={office.id}>
                    {office.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <ErrorNote message={error} />
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Inviting…' : 'Send invitation'}
          </Button>
        </form>
      </Modal>
    </Card>
  );
}

function BillingSettings() {
  const subscription = useApi<Subscription>('/billing/subscription');
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function checkout(tier: string, interval: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ checkoutUrl?: string; simulated?: boolean }>('/billing/checkout', {
        method: 'POST',
        body: { tier, interval },
      });
      if (result.checkoutUrl) {
        window.location.href = result.checkoutUrl;
        return;
      }
      setBanner(
        'Stripe is not configured here, so the subscription was activated in simulation mode.',
      );
      await subscription.mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Checkout failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AsyncSection {...subscription}>
      {(data) => (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Plan" value={data.planName} hint={humanEnum(data.status)} />
            <Stat label="Billable seats" value={data.billableSeats} hint="active staff users" />
            <Stat label="Per seat / month" value={formatMoney(data.perSeatCents)} />
            <Stat label="Recurring total" value={formatMoney(data.recurringTotalCents)} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Plans</CardTitle>
              <CardDescription>
                Priced per active user per month. Annual billing is charged as ten months.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              {['SOLO', 'FIRM', 'ENTERPRISE'].map((tier) => (
                <div key={tier} className="rounded-md border p-3">
                  <p className="font-medium">{humanEnum(tier)}</p>
                  <div className="mt-2 flex flex-col gap-2">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void checkout(tier, 'MONTHLY')}
                    >
                      Monthly
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void checkout(tier, 'ANNUAL')}
                    >
                      Annual
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <ErrorNote message={error} />
          {banner ? <p className="text-sm text-emerald-700">{banner}</p> : null}

          <Card>
            <CardHeader>
              <CardTitle>Invoices</CardTitle>
            </CardHeader>
            <CardContent className="p-0 sm:p-0">
              {data.invoices.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">No invoices yet.</p>
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th>Number</Th>
                      <Th>Amount</Th>
                      <Th>Status</Th>
                      <Th>Date</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.invoices.map((invoice) => (
                      <tr key={invoice.id}>
                        <Td>{invoice.number ?? invoice.id.slice(0, 8)}</Td>
                        <Td>{formatMoney(invoice.amountDueCents)}</Td>
                        <Td>
                          <StatusBadge value={invoice.status} />
                        </Td>
                        <Td>{formatDate(invoice.createdAt)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </AsyncSection>
  );
}
