'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Play, Save } from 'lucide-react';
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
  Select,
  Textarea,
} from '@/components/ui';
import { humanEnum } from '@/lib/utils';
import type { Workflow, WorkflowNode } from '@/lib/types';

interface Metadata {
  triggers: string[];
  actions: string[];
}

/**
 * Node-graph editor. Nodes are edited as an ordered chain (the shape every
 * template uses) and saved back as the full nodes/edges graph the engine runs.
 */
export default function WorkflowBuilderPage() {
  const params = useParams<{ id: string }>();
  const workflow = useApi<Workflow>(`/workflows/${params.id}`);
  const metadata = useApi<Metadata>('/workflows/metadata');
  const [nodes, setNodes] = useState<WorkflowNode[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (workflow.data) {
      setNodes(workflow.data.graph.nodes);
    }
  }, [workflow.data]);

  function updateNode(id: string, patch: Partial<WorkflowNode>) {
    setNodes((current) => current.map((node) => (node.id === id ? { ...node, ...patch } : node)));
  }

  function addAction() {
    const id = `action-${nodes.length + 1}-${Date.now()}`;
    setNodes((current) => [
      ...current,
      {
        id,
        type: 'action',
        label: 'Send email',
        position: { x: 0, y: (current.length + 1) * 120 },
        config: { action: 'SEND_EMAIL', subject: '', body: '' },
      },
    ]);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const edges = nodes.slice(0, -1).map((node, index) => ({
        id: `edge-${index}`,
        source: node.id,
        target: nodes[index + 1].id,
      }));
      await api(`/workflows/${params.id}`, { method: 'PATCH', body: { graph: { nodes, edges } } });
      setBanner('Automation saved.');
      await workflow.mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the automation');
    } finally {
      setBusy(false);
    }
  }

  async function testRun() {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ status: string }>(`/workflows/${params.id}/test-run`, {
        method: 'POST',
        body: {
          payload: {
            contactName: 'Test Lead',
            email: 'test@example.com',
            phone: '+15550000000',
            whatsapp: '+15550000000',
          },
        },
      });
      setBanner(`Test run finished with status ${result.status}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Test run failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AsyncSection {...workflow}>
      {(data) => (
        <>
          <PageHeader
            title={data.name}
            description={`Runs on ${humanEnum(data.triggerType)} · ${data.runCount} runs`}
            action={
              <div className="flex gap-2">
                <Button variant="outline" disabled={busy} onClick={() => void testRun()}>
                  <Play className="h-4 w-4" /> Test run
                </Button>
                <Button disabled={busy} onClick={() => void save()}>
                  <Save className="h-4 w-4" /> Save
                </Button>
              </div>
            }
          />

          {banner ? (
            <p className="mb-4 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              {banner}
            </p>
          ) : null}
          <ErrorNote message={error} />

          <div className="space-y-3">
            {nodes.map((node, index) => (
              <Card key={node.id}>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <Badge tone={node.type === 'trigger' ? 'primary' : 'info'}>{node.type}</Badge>
                    Step {index + 1}
                  </CardTitle>
                  {node.type === 'action' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setNodes((current) => current.filter((item) => item.id !== node.id))
                      }
                    >
                      Remove
                    </Button>
                  ) : null}
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Label</Label>
                    <Input
                      value={node.label}
                      onChange={(event) => updateNode(node.id, { label: event.target.value })}
                    />
                  </div>
                  {node.type === 'action' ? (
                    <div className="space-y-1">
                      <Label>Action</Label>
                      <Select
                        value={String(node.config.action ?? '')}
                        onChange={(event) =>
                          updateNode(node.id, {
                            config: { ...node.config, action: event.target.value },
                          })
                        }
                      >
                        {(metadata.data?.actions ?? []).map((action) => (
                          <option key={action} value={action}>
                            {humanEnum(action)}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : null}
                  {node.type === 'action' &&
                  ['SEND_EMAIL', 'SEND_SMS', 'SEND_WHATSAPP'].includes(
                    String(node.config.action),
                  ) ? (
                    <>
                      <div className="space-y-1 sm:col-span-2">
                        <Label>Subject</Label>
                        <Input
                          value={String(node.config.subject ?? '')}
                          onChange={(event) =>
                            updateNode(node.id, {
                              config: { ...node.config, subject: event.target.value },
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label>Message</Label>
                        <Textarea
                          value={String(node.config.body ?? '')}
                          onChange={(event) =>
                            updateNode(node.id, {
                              config: { ...node.config, body: event.target.value },
                            })
                          }
                        />
                        <p className="text-xs text-muted-foreground">
                          Use {'{{contactName}}'} and other trigger fields as placeholders.
                        </p>
                      </div>
                    </>
                  ) : null}
                  {node.type === 'action' && node.config.action === 'CREATE_TASK' ? (
                    <>
                      <div className="space-y-1">
                        <Label>Task title</Label>
                        <Input
                          value={String(node.config.title ?? '')}
                          onChange={(event) =>
                            updateNode(node.id, {
                              config: { ...node.config, title: event.target.value },
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Due in days</Label>
                        <Input
                          type="number"
                          min="0"
                          value={String(node.config.dueInDays ?? 1)}
                          onChange={(event) =>
                            updateNode(node.id, {
                              config: { ...node.config, dueInDays: Number(event.target.value) },
                            })
                          }
                        />
                      </div>
                    </>
                  ) : null}
                </CardContent>
              </Card>
            ))}
            <Button variant="outline" onClick={addAction}>
              Add action step
            </Button>
          </div>
        </>
      )}
    </AsyncSection>
  );
}
