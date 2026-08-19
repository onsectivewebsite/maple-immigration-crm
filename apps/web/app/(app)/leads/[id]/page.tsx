'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { CalendarPlus, FileSignature, KeyRound, PhoneCall, Sparkles, UserCheck } from 'lucide-react';
import { PageHeader } from '@/components/app-shell';
import { AsyncSection, useApi } from '@/components/data';
import { api } from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorNote,
  Input,
  Label,
  Modal,
  Select,
  StatusBadge,
  Textarea,
} from '@/components/ui';
import { formatDate, formatMoney, humanEnum } from '@/lib/utils';
import type { Contact, TeamMember } from '@/lib/types';

interface LeadDetail extends Contact {
  intakeAnswers?: { inquiry?: string } | null;
  cases: { id: string; fileNumber: string; caseType: string; status: string }[];
  appointments: {
    id: string;
    title: string;
    startsAt: string;
    consultationType: string;
    paymentStatus: string;
    feeCents: number;
  }[];
  communications: {
    id: string;
    channel: string;
    direction: string;
    body: string;
    createdAt: string;
  }[];
  timeline: {
    id: string;
    action: string;
    summary: string;
    createdAt: string;
    actorLabel: string | null;
    actor?: { firstName: string; lastName: string } | null;
  }[];
}

const CASE_TYPES = [
  'EXPRESS_ENTRY',
  'PROVINCIAL_NOMINEE',
  'FAMILY_SPONSORSHIP',
  'WORK_PERMIT',
  'STUDY_PERMIT',
  'VISITOR_VISA',
  'CITIZENSHIP',
  'REFUGEE_CLAIM',
  'APPEAL',
  'OTHER',
];

export default function LeadDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const lead = useApi<LeadDetail>(`/contacts/${id}`);
  const telecallers = useApi<TeamMember[]>('/users/telecallers');
  const [dialog, setDialog] = useState<'assign' | 'call' | 'consult' | 'retainer' | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<string>) {
    setError(null);
    try {
      setBanner(await action());
      await lead.mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Action failed');
    }
  }

  return (
    <>
      <AsyncSection {...lead}>
        {(data) => (
          <>
            <PageHeader
              title={`${data.firstName} ${data.lastName}`}
              description={`${data.leadNumber ?? ''}${data.clientNumber ? ` · ${data.clientNumber}` : ''} · ${humanEnum(data.leadSource)}`}
              action={
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setDialog('assign')}>
                    <UserCheck className="h-4 w-4" /> Assign
                  </Button>
                  <Button variant="outline" onClick={() => setDialog('call')}>
                    <PhoneCall className="h-4 w-4" /> Call
                  </Button>
                  <Button variant="outline" onClick={() => setDialog('consult')}>
                    <CalendarPlus className="h-4 w-4" /> Consultation
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      void run(async () => {
                        const invite = await api<{ inviteUrl?: string }>(
                          `/contacts/${id}/portal-invite`,
                          { method: 'POST', body: {} },
                        );
                        return invite.inviteUrl
                          ? `Portal invitation ready: ${invite.inviteUrl}`
                          : 'Portal invitation emailed to the client.';
                      })
                    }
                  >
                    <KeyRound className="h-4 w-4" /> Portal access
                  </Button>
                  <Button onClick={() => setDialog('retainer')}>
                    <FileSignature className="h-4 w-4" /> Retainer
                  </Button>
                </div>
              }
            />

            {banner ? (
              <p className="mb-4 break-all rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                {banner}
              </p>
            ) : null}
            <ErrorNote message={error} />

            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Enquiry</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <p className="whitespace-pre-wrap">
                    {data.intakeAnswers?.inquiry ?? 'No enquiry text captured.'}
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void run(async () => {
                        const result = await api<{
                          caseType: string;
                          priority: string;
                          leadScore: number;
                        }>(`/ai/intake/${data.id}`, { method: 'POST' });
                        return `AI triage: ${humanEnum(result.caseType)}, ${humanEnum(result.priority)} priority, score ${result.leadScore}.`;
                      })
                    }
                  >
                    <Sparkles className="h-4 w-4" /> Re-run AI triage
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Details</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <Row label="Status" value={<StatusBadge value={data.status} />} />
                  <Row label="Lead score" value={String(data.score)} />
                  <Row label="Email" value={data.email ?? '—'} />
                  <Row label="Phone" value={data.phone ?? '—'} />
                  <Row label="Citizenship" value={data.countryOfCitizenship ?? '—'} />
                  <Row
                    label="Tele-caller"
                    value={
                      data.telecaller ? (
                        `${data.telecaller.firstName} ${data.telecaller.lastName}`
                      ) : (
                        <Badge tone="warning">unassigned</Badge>
                      )
                    }
                  />
                  <Row label="Office" value={data.office?.name ?? '—'} />
                  <Row label="Created" value={formatDate(data.createdAt, true)} />
                </CardContent>
              </Card>

              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Activity timeline</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.timeline.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
                  ) : (
                    <ol className="space-y-3">
                      {data.timeline.map((entry) => (
                        <li key={entry.id} className="border-l-2 border-muted pl-3">
                          <p className="text-sm">{entry.summary}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatDate(entry.createdAt, true)} ·{' '}
                            {entry.actor
                              ? `${entry.actor.firstName} ${entry.actor.lastName}`
                              : (entry.actorLabel ?? 'System')}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </CardContent>
              </Card>

              <div className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Consultations</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {data.appointments.length === 0 ? (
                      <p className="text-muted-foreground">None booked.</p>
                    ) : (
                      data.appointments.map((appointment) => (
                        <div key={appointment.id} className="rounded-md border p-2">
                          <p className="font-medium">{appointment.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatDate(appointment.startsAt, true)} ·{' '}
                            {humanEnum(appointment.consultationType)}
                            {appointment.feeCents ? ` · ${formatMoney(appointment.feeCents)}` : ''}
                          </p>
                          <StatusBadge value={appointment.paymentStatus} />
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Cases</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-sm">
                    {data.cases.length === 0 ? (
                      <p className="text-muted-foreground">No case opened yet.</p>
                    ) : (
                      data.cases.map((file) => (
                        <Link
                          key={file.id}
                          href={`/cases/${file.id}`}
                          className="block rounded-md border p-2 hover:bg-accent"
                        >
                          <p className="font-medium text-primary">{file.fileNumber}</p>
                          <p className="text-xs text-muted-foreground">
                            {humanEnum(file.caseType)} · {humanEnum(file.status)}
                          </p>
                        </Link>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>

            <Modal
              open={dialog === 'assign'}
              onClose={() => setDialog(null)}
              title="Assign tele-caller"
              description="Ownership is locked once set — only an unassigned lead can be assigned."
            >
              <AssignForm
                contact={data}
                telecallers={telecallers.data ?? []}
                onDone={(message) => {
                  setDialog(null);
                  void run(async () => message);
                }}
              />
            </Modal>

            <Modal
              open={dialog === 'call'}
              onClose={() => setDialog(null)}
              title="Call this lead"
              description="Twilio rings your phone first, then bridges the lead. Log the outcome afterwards."
            >
              <CallForm
                contact={data}
                onDone={(message) => {
                  setDialog(null);
                  void run(async () => message);
                }}
              />
            </Modal>

            <Modal
              open={dialog === 'consult'}
              onClose={() => setDialog(null)}
              title="Book consultation"
              description="Free or paid — paid consultations default to the firm's configured fee."
            >
              <ConsultationForm
                contact={data}
                onDone={(message) => {
                  setDialog(null);
                  void run(async () => message);
                }}
              />
            </Modal>

            <Modal
              open={dialog === 'retainer'}
              onClose={() => setDialog(null)}
              title="Send retainer"
              description="The client signs online; the case, checklist and filing manager are created automatically."
            >
              <RetainerForm
                contact={data}
                onDone={(message) => {
                  setDialog(null);
                  void run(async () => message);
                }}
              />
            </Modal>
          </>
        )}
      </AsyncSection>
    </>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function AssignForm({
  contact,
  telecallers,
  onDone,
}: {
  contact: Contact;
  telecallers: TeamMember[];
  onDone: (message: string) => void;
}) {
  const [telecallerId, setTelecallerId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (telecallerId) {
        await api(`/contacts/${contact.id}/assign`, { method: 'POST', body: { telecallerId } });
      } else {
        await api(`/contacts/${contact.id}/auto-assign`, { method: 'POST' });
      }
      onDone('Tele-caller assigned. This ownership is now locked.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Assignment failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      {contact.telecaller ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Already owned by {contact.telecaller.firstName} {contact.telecaller.lastName}. Assignment
          cannot be changed.
        </p>
      ) : null}
      <div className="space-y-1">
        <Label htmlFor="telecaller">Tele-caller</Label>
        <Select
          id="telecaller"
          value={telecallerId}
          onChange={(event) => setTelecallerId(event.target.value)}
        >
          <option value="">Auto-assign (lowest load)</option>
          {telecallers.map((member) => (
            <option key={member.id} value={member.id}>
              {member.firstName} {member.lastName} — {member._count?.assignedLeads ?? 0} leads
            </option>
          ))}
        </Select>
      </div>
      <ErrorNote message={error} />
      <Button type="submit" className="w-full" disabled={busy || Boolean(contact.telecaller)}>
        {busy ? 'Assigning…' : 'Assign'}
      </Button>
    </form>
  );
}

function CallForm({ contact, onDone }: { contact: Contact; onDone: (message: string) => void }) {
  const [outcome, setOutcome] = useState('CONNECTED');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function place() {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ simulated?: boolean; status: string }>('/calls', {
        method: 'POST',
        body: { contactId: contact.id },
      });
      onDone(
        result.simulated
          ? 'Twilio is not configured in this environment — the call was simulated and logged.'
          : `Call started (${result.status}). Answer your phone to be connected.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not place the call');
    } finally {
      setBusy(false);
    }
  }

  async function log(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/calls/log', {
        method: 'POST',
        body: { contactId: contact.id, outcome, notes: notes || undefined },
      });
      onDone('Call outcome logged.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not log the call');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Button className="w-full" onClick={() => void place()} disabled={busy || !contact.phone}>
        <PhoneCall className="h-4 w-4" /> Call {contact.phone ?? 'no number on file'}
      </Button>
      <form className="space-y-3 border-t pt-4" onSubmit={log}>
        <div className="space-y-1">
          <Label htmlFor="outcome">Outcome</Label>
          <Select id="outcome" value={outcome} onChange={(event) => setOutcome(event.target.value)}>
            {[
              'CONNECTED',
              'NO_ANSWER',
              'BUSY',
              'VOICEMAIL',
              'WRONG_NUMBER',
              'CALLBACK_REQUESTED',
              'NOT_INTERESTED',
              'CONSULTATION_BOOKED',
            ].map((value) => (
              <option key={value} value={value}>
                {humanEnum(value)}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="notes">Notes</Label>
          <Textarea id="notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
        <ErrorNote message={error} />
        <Button type="submit" variant="outline" className="w-full" disabled={busy}>
          Log outcome
        </Button>
      </form>
    </div>
  );
}

function ConsultationForm({
  contact,
  onDone,
}: {
  contact: Contact;
  onDone: (message: string) => void;
}) {
  const [consultationType, setConsultationType] = useState('FREE');
  const [startsAt, setStartsAt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const start = new Date(startsAt);
      await api('/appointments', {
        method: 'POST',
        body: {
          title: `${consultationType === 'PAID' ? 'Paid' : 'Free'} consultation — ${contact.firstName} ${contact.lastName}`,
          startsAt: start.toISOString(),
          endsAt: new Date(start.getTime() + 45 * 60_000).toISOString(),
          contactId: contact.id,
          consultationType,
        },
      });
      onDone('Consultation booked and the client has been notified.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not book the consultation');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      <div className="space-y-1">
        <Label htmlFor="startsAt">Date and time</Label>
        <Input
          id="startsAt"
          type="datetime-local"
          required
          value={startsAt}
          onChange={(event) => setStartsAt(event.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="type">Type</Label>
        <Select
          id="type"
          value={consultationType}
          onChange={(event) => setConsultationType(event.target.value)}
        >
          <option value="FREE">Free consultation</option>
          <option value="PAID">Paid consultation</option>
        </Select>
      </div>
      <ErrorNote message={error} />
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? 'Booking…' : 'Book consultation'}
      </Button>
    </form>
  );
}

function RetainerForm({
  contact,
  onDone,
}: {
  contact: Contact;
  onDone: (message: string) => void;
}) {
  const [caseType, setCaseType] = useState('EXPRESS_ENTRY');
  const [fee, setFee] = useState('5500');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const retainer = await api<{ id: string }>('/retainers', {
        method: 'POST',
        body: { contactId: contact.id, caseType, feeCents: Math.round(Number(fee) * 100) },
      });
      await api(`/retainers/${retainer.id}/send`, { method: 'POST' });
      onDone('Retainer sent for signature.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send the retainer');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      <div className="space-y-1">
        <Label htmlFor="caseType">Matter</Label>
        <Select
          id="caseType"
          value={caseType}
          onChange={(event) => setCaseType(event.target.value)}
        >
          {CASE_TYPES.map((value) => (
            <option key={value} value={value}>
              {humanEnum(value)}
            </option>
          ))}
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="fee">Professional fee (CAD)</Label>
        <Input
          id="fee"
          type="number"
          min="0"
          step="50"
          value={fee}
          onChange={(event) => setFee(event.target.value)}
        />
      </div>
      <ErrorNote message={error} />
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? 'Sending…' : 'Create and send'}
      </Button>
    </form>
  );
}
