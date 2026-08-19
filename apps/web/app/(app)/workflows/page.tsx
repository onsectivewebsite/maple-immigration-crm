'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { PageHeader } from '@/components/app-shell';
import { AsyncSection, useApi } from '@/components/data';
import { api } from '@/lib/api';
import {
  Badge,
  Button,
  buttonVariants,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorNote,
} from '@/components/ui';
import { formatDate, humanEnum } from '@/lib/utils';
import type { Workflow } from '@/lib/types';

interface Template {
  key: string;
  name: string;
  description: string;
  triggerType: string;
}

export default function WorkflowsPage() {
  const workflows = useApi<Workflow[]>('/workflows');
  const templates = useApi<Template[]>('/workflows/templates');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await workflows.mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Automations"
        description="Trigger → condition → action graphs that remove the manual follow-up work."
        action={
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void act(() => api('/workflows/install-defaults', { method: 'POST' }))}
            >
              <Download className="h-4 w-4" /> Install defaults
            </Button>
            <Link href="/workflows/new" className={buttonVariants()}>
              <Plus className="h-4 w-4" /> New
            </Link>
          </div>
        }
      />

      <ErrorNote message={error} />

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <AsyncSection
          {...workflows}
          empty={{ title: 'No automations yet', hint: 'Install the defaults to get started.' }}
        >
          {(data) =>
            data.map((workflow) => (
              <Card key={workflow.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle>{workflow.name}</CardTitle>
                      <CardDescription>{workflow.description}</CardDescription>
                    </div>
                    <Badge tone={workflow.enabled ? 'success' : 'neutral'}>
                      {workflow.enabled ? 'live' : 'paused'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">
                    On {humanEnum(workflow.triggerType)}
                  </p>
                  <WorkflowGraph workflow={workflow} />
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{workflow.runCount} runs</span>
                    <span>·</span>
                    <span>last run {formatDate(workflow.lastRunAt, true)}</span>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void act(() =>
                          api(
                            `/workflows/${workflow.id}/${workflow.enabled ? 'disable' : 'enable'}`,
                            {
                              method: 'POST',
                            },
                          ),
                        )
                      }
                    >
                      {workflow.enabled ? 'Pause' : 'Activate'}
                    </Button>
                    <Link
                      href={`/workflows/${workflow.id}`}
                      className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                    >
                      Open builder
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))
          }
        </AsyncSection>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Template library</CardTitle>
          <CardDescription>One click to add a proven automation to this firm.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <AsyncSection {...templates}>
            {(data) =>
              data.map((template) => (
                <div key={template.key} className="rounded-md border p-3">
                  <p className="text-sm font-medium">{template.name}</p>
                  <p className="mb-2 text-xs text-muted-foreground">{template.description}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void act(() =>
                        api(`/workflows/templates/${template.key}`, { method: 'POST' }),
                      )
                    }
                  >
                    Add automation
                  </Button>
                </div>
              ))
            }
          </AsyncSection>
        </CardContent>
      </Card>
    </>
  );
}

function WorkflowGraph({ workflow }: { workflow: Workflow }) {
  const nodes = workflow.graph?.nodes ?? [];
  return (
    <div className="scroll-x">
      <div className="flex min-w-max items-center gap-2">
        {nodes.map((node, index) => (
          <div key={node.id} className="flex items-center gap-2">
            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                node.type === 'trigger'
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : node.type === 'condition'
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'bg-secondary'
              }`}
            >
              <p className="font-medium">{node.label}</p>
              <p className="text-[10px] uppercase tracking-wide opacity-70">{node.type}</p>
            </div>
            {index < nodes.length - 1 ? <span className="text-muted-foreground">→</span> : null}
          </div>
        ))}
      </div>
    </div>
  );
}
