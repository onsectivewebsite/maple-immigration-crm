'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/app-shell';
import { useApi } from '@/components/data';
import { api } from '@/lib/api';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorNote,
  Input,
  Label,
  Select,
  Textarea,
} from '@/components/ui';
import { humanEnum } from '@/lib/utils';
import type { Workflow } from '@/lib/types';

export default function NewWorkflowPage() {
  const router = useRouter();
  const metadata = useApi<{ triggers: string[]; actions: string[] }>('/workflows/metadata');
  const [form, setForm] = useState({
    name: '',
    description: '',
    triggerType: 'LEAD_CREATED',
    actionType: 'SEND_EMAIL',
    subject: 'Thanks for contacting us',
    body: 'Hello {{contactName}},\n\nThank you for your enquiry. An advisor will be in touch shortly.',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api<Workflow>('/workflows', {
        method: 'POST',
        body: {
          name: form.name,
          description: form.description || undefined,
          triggerType: form.triggerType,
          graph: {
            nodes: [
              {
                id: 'trigger',
                type: 'trigger',
                label: humanEnum(form.triggerType),
                position: { x: 0, y: 0 },
                config: { triggerType: form.triggerType },
              },
              {
                id: 'action-1',
                type: 'action',
                label: humanEnum(form.actionType),
                position: { x: 0, y: 120 },
                config: { actionType: form.actionType, subject: form.subject, body: form.body },
              },
            ],
            edges: [{ id: 'edge-0', source: 'trigger', target: 'action-1' }],
          },
        },
      });
      router.push(`/workflows/${created.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the automation');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="New automation"
        description="Pick a trigger and a first action; refine it in the builder."
      />
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Automation basics</CardTitle>
          <CardDescription>
            You can add more steps, conditions and delays after saving.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-3" onSubmit={submit}>
            <div className="space-y-1">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="description">Description</Label>
              <Input
                id="description"
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="trigger">Trigger</Label>
                <Select
                  id="trigger"
                  value={form.triggerType}
                  onChange={(event) => setForm({ ...form, triggerType: event.target.value })}
                >
                  {(metadata.data?.triggers ?? []).map((trigger) => (
                    <option key={trigger} value={trigger}>
                      {humanEnum(trigger)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="action">First action</Label>
                <Select
                  id="action"
                  value={form.actionType}
                  onChange={(event) => setForm({ ...form, actionType: event.target.value })}
                >
                  {(metadata.data?.actions ?? []).map((action) => (
                    <option key={action} value={action}>
                      {humanEnum(action)}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="subject">Subject</Label>
              <Input
                id="subject"
                value={form.subject}
                onChange={(event) => setForm({ ...form, subject: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="body">Message</Label>
              <Textarea
                id="body"
                value={form.body}
                onChange={(event) => setForm({ ...form, body: event.target.value })}
              />
            </div>
            <ErrorNote message={error} />
            <Button type="submit" disabled={busy}>
              {busy ? 'Creating…' : 'Create automation'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
