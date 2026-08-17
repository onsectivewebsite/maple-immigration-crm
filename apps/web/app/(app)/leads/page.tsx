'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { PageHeader } from '@/components/app-shell';
import { AsyncSection, useApi } from '@/components/data';
import { api } from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  ErrorNote,
  Input,
  Label,
  Modal,
  Select,
  StatusBadge,
  Table,
  Td,
  Textarea,
  Th,
} from '@/components/ui';
import { formatDate, humanEnum } from '@/lib/utils';
import type { Contact, TeamMember } from '@/lib/types';

const LEAD_SOURCES = [
  'WEBSITE',
  'META_ADS',
  'FACEBOOK',
  'INSTAGRAM',
  'WHATSAPP',
  'GOOGLE_ADS',
  'WALK_IN',
  'REFERRAL',
  'PHONE',
  'EMAIL',
  'OTHER',
];

const LEAD_STATUSES = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'CONSULTATION_BOOKED',
  'RETAINER_SENT',
  'RETAINER_SIGNED',
  'ACTIVE',
  'ON_HOLD',
  'LOST',
];

export default function LeadsPage() {
  const [status, setStatus] = useState('');
  const [leadSource, setLeadSource] = useState('');
  const [telecallerId, setTelecallerId] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);

  const query = new URLSearchParams({ type: 'LEAD' });
  if (status) query.set('status', status);
  if (leadSource) query.set('leadSource', leadSource);
  if (telecallerId) query.set('telecallerId', telecallerId);
  if (search) query.set('search', search);

  const leads = useApi<{ items: Contact[]; total: number }>(`/contacts?${query.toString()}`);
  const telecallers = useApi<TeamMember[]>('/users/telecallers');

  return (
    <>
      <PageHeader
        title="Leads"
        description="Every enquiry from Meta, WhatsApp, walk-ins, referrals and the website."
        action={
          <Button onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> New lead
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            placeholder="Search name, email, lead ID…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            {LEAD_STATUSES.map((value) => (
              <option key={value} value={value}>
                {humanEnum(value)}
              </option>
            ))}
          </Select>
          <Select value={leadSource} onChange={(event) => setLeadSource(event.target.value)}>
            <option value="">All sources</option>
            {LEAD_SOURCES.map((value) => (
              <option key={value} value={value}>
                {humanEnum(value)}
              </option>
            ))}
          </Select>
          <Select value={telecallerId} onChange={(event) => setTelecallerId(event.target.value)}>
            <option value="">All tele-callers</option>
            {(telecallers.data ?? []).map((member) => (
              <option key={member.id} value={member.id}>
                {member.firstName} {member.lastName}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0 sm:p-0">
          <AsyncSection
            data={leads.data}
            error={leads.error}
            isLoading={leads.isLoading}
            empty={{
              title: 'No leads match these filters',
              hint: 'Try clearing the filters or add a lead.',
            }}
          >
            {(data) => (
              <Table>
                <thead>
                  <tr>
                    <Th>Lead ID</Th>
                    <Th>Name</Th>
                    <Th>Source</Th>
                    <Th>Status</Th>
                    <Th>Tele-caller</Th>
                    <Th>Score</Th>
                    <Th>Created</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((lead) => (
                    <tr key={lead.id} className="hover:bg-accent/40">
                      <Td>
                        <Link
                          href={`/leads/${lead.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {lead.leadNumber ?? '—'}
                        </Link>
                      </Td>
                      <Td>
                        <div className="min-w-[140px]">
                          <p className="font-medium">
                            {lead.firstName} {lead.lastName}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {lead.email ?? lead.phone ?? '—'}
                          </p>
                        </div>
                      </Td>
                      <Td>{humanEnum(lead.leadSource)}</Td>
                      <Td>
                        <StatusBadge value={lead.status} />
                      </Td>
                      <Td>
                        {lead.telecaller ? (
                          `${lead.telecaller.firstName} ${lead.telecaller.lastName}`
                        ) : (
                          <Badge tone="warning">unassigned</Badge>
                        )}
                      </Td>
                      <Td>{lead.score}</Td>
                      <Td className="whitespace-nowrap text-muted-foreground">
                        {formatDate(lead.createdAt)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </AsyncSection>
        </CardContent>
      </Card>

      <NewLeadModal
        open={open}
        onClose={() => setOpen(false)}
        onCreated={() => void leads.mutate()}
      />
    </>
  );
}

function NewLeadModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    leadSource: 'WALK_IN',
    countryOfCitizenship: '',
    inquiry: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api<Contact>('/contacts', {
        method: 'POST',
        body: {
          ...form,
          email: form.email || undefined,
          phone: form.phone || undefined,
          countryOfCitizenship: form.countryOfCitizenship || undefined,
          inquiry: form.inquiry || undefined,
          type: 'LEAD',
          consentToContact: true,
        },
      });
      await api(`/contacts/${created.id}/auto-assign`, { method: 'POST' }).catch(() => null);
      onCreated();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the lead');
    } finally {
      setBusy(false);
    }
  }

  function field(name: keyof typeof form) {
    return {
      value: form[name],
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
      ) => setForm((current) => ({ ...current, [name]: event.target.value })),
    };
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New lead"
      description="Walk-in or phone enquiry. A Lead ID is generated and a tele-caller is assigned automatically."
    >
      <form className="space-y-3" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="firstName">First name</Label>
            <Input id="firstName" required {...field('firstName')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lastName">Last name</Label>
            <Input id="lastName" required {...field('lastName')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" {...field('email')} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" {...field('phone')} placeholder="+16475550123" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="leadSource">Source</Label>
            <Select id="leadSource" {...field('leadSource')}>
              {LEAD_SOURCES.map((value) => (
                <option key={value} value={value}>
                  {humanEnum(value)}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="country">Citizenship</Label>
            <Input id="country" {...field('countryOfCitizenship')} />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="inquiry">Enquiry</Label>
          <Textarea id="inquiry" placeholder="What does the client need?" {...field('inquiry')} />
        </div>
        <ErrorNote message={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Create lead'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
