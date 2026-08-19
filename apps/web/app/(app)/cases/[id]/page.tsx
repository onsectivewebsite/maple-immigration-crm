'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';
import { MailQuestion, Sparkles } from 'lucide-react';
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
  Select,
  StatusBadge,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { formatDate, formatMoney, humanEnum, relativeDays } from '@/lib/utils';
import type { TeamMember } from '@/lib/types';

interface CaseDetail {
  id: string;
  fileNumber: string;
  caseType: string;
  status: string;
  filingStage: string;
  priority: string;
  riskLevel: string;
  riskFactors: string[];
  summary: string | null;
  feeQuotedCents: number;
  contact: { id: string; firstName: string; lastName: string; clientNumber: string | null };
  assignedTo?: { id: string; firstName: string; lastName: string } | null;
  filingManager?: { id: string; firstName: string; lastName: string } | null;
  requirements: {
    id: string;
    name: string;
    status: string;
    required: boolean;
    dueAt: string | null;
  }[];
  deadlines: {
    id: string;
    title: string;
    dueAt: string;
    isStatutory: boolean;
    completedAt: string | null;
  }[];
  tasks: { id: string; title: string; status: string; dueAt: string | null }[];
  documents: { id: string; name: string; category: string; createdAt: string; version: number }[];
  timeline: { id: string; summary: string; createdAt: string; actorLabel: string | null }[];
}

const FILING_STAGES = [
  'NOT_STARTED',
  'DOCUMENT_COLLECTION',
  'REVIEW',
  'READY_TO_FILE',
  'FILED',
  'FOLLOW_UP',
  'DECISION_RECEIVED',
];

export default function CaseDetailPage() {
  const params = useParams<{ id: string }>();
  const detail = useApi<CaseDetail>(`/cases/${params.id}`);
  const staff = useApi<TeamMember[]>('/users');
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  async function run(action: () => Promise<string>) {
    setError(null);
    try {
      setBanner(await action());
      await detail.mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Action failed');
    }
  }

  return (
    <AsyncSection {...detail}>
      {(data) => (
        <>
          <PageHeader
            title={data.fileNumber}
            description={`${humanEnum(data.caseType)} · ${data.contact.firstName} ${data.contact.lastName}${data.contact.clientNumber ? ` (${data.contact.clientNumber})` : ''}`}
            action={
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() =>
                    void run(async () => {
                      const result = await api<{ requested: number }>(
                        `/cases/${data.id}/request-documents`,
                        { method: 'POST', body: {} },
                      );
                      return `Document request sent for ${result.requested} outstanding item(s).`;
                    })
                  }
                >
                  <MailQuestion className="h-4 w-4" /> Request documents
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    void run(async () => {
                      await api(`/ai/cases/${data.id}/summary`, { method: 'POST' });
                      return 'AI summary refreshed.';
                    })
                  }
                >
                  <Sparkles className="h-4 w-4" /> AI summary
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

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Document checklist</CardTitle>
              </CardHeader>
              <CardContent className="p-0 sm:p-0">
                {data.requirements.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">No checklist items.</p>
                ) : (
                  <Table>
                    <thead>
                      <tr>
                        <Th>Requirement</Th>
                        <Th>Status</Th>
                        <Th>Due</Th>
                        <Th />
                      </tr>
                    </thead>
                    <tbody>
                      {data.requirements.map((requirement) => (
                        <tr key={requirement.id}>
                          <Td>
                            {requirement.name}
                            {requirement.required ? null : (
                              <Badge className="ml-2" tone="neutral">
                                optional
                              </Badge>
                            )}
                          </Td>
                          <Td>
                            <StatusBadge value={requirement.status} />
                          </Td>
                          <Td className="whitespace-nowrap text-muted-foreground">
                            {requirement.dueAt ? relativeDays(requirement.dueAt) : '—'}
                          </Td>
                          <Td>
                            <Select
                              value={requirement.status}
                              onChange={(event) =>
                                void run(async () => {
                                  await api(`/cases/requirements/${requirement.id}`, {
                                    method: 'PATCH',
                                    body: { status: event.target.value },
                                  });
                                  return 'Checklist updated.';
                                })
                              }
                            >
                              {[
                                'PENDING',
                                'REQUESTED',
                                'RECEIVED',
                                'APPROVED',
                                'REJECTED',
                                'WAIVED',
                              ].map((value) => (
                                <option key={value} value={value}>
                                  {humanEnum(value)}
                                </option>
                              ))}
                            </Select>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Filing</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="space-y-1">
                  <p className="text-muted-foreground">Filing stage</p>
                  <Select
                    value={data.filingStage}
                    onChange={(event) =>
                      void run(async () => {
                        await api(`/cases/${data.id}`, {
                          method: 'PATCH',
                          body: { filingStage: event.target.value },
                        });
                        return 'Filing stage updated.';
                      })
                    }
                  >
                    {FILING_STAGES.map((value) => (
                      <option key={value} value={value}>
                        {humanEnum(value)}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <p className="text-muted-foreground">Filing manager</p>
                  <Select
                    value={data.filingManager?.id ?? ''}
                    onChange={(event) =>
                      void run(async () => {
                        await api(`/cases/${data.id}`, {
                          method: 'PATCH',
                          body: { filingManagerId: event.target.value || null },
                        });
                        return 'Filing manager updated.';
                      })
                    }
                  >
                    <option value="">Unassigned</option>
                    {(staff.data ?? [])
                      .filter((member) =>
                        ['FILING_MANAGER', 'CASE_MANAGER', 'LAWYER', 'CONSULTANT'].includes(
                          member.role,
                        ),
                      )
                      .map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.firstName} {member.lastName}
                        </option>
                      ))}
                  </Select>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <StatusBadge value={data.status} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Risk</span>
                  <StatusBadge value={data.riskLevel} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Fee</span>
                  <span className="font-medium">{formatMoney(data.feeQuotedCents)}</span>
                </div>
                {data.riskFactors.length ? (
                  <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    {data.riskFactors.map((factor) => (
                      <li key={factor}>{factor}</li>
                    ))}
                  </ul>
                ) : null}
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Deadlines and tasks</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-2 text-sm font-medium">Deadlines</p>
                  {data.deadlines.length === 0 ? (
                    <p className="text-sm text-muted-foreground">None.</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {data.deadlines.map((deadline) => (
                        <li key={deadline.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">{deadline.title}</span>
                          <Badge tone={deadline.completedAt ? 'success' : 'warning'}>
                            {deadline.completedAt ? 'done' : relativeDays(deadline.dueAt)}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium">Tasks</p>
                  {data.tasks.length === 0 ? (
                    <p className="text-sm text-muted-foreground">None.</p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {data.tasks.map((task) => (
                        <li key={task.id} className="flex items-center justify-between gap-2">
                          <span className="truncate">{task.title}</span>
                          <StatusBadge value={task.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Documents</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {data.documents.length === 0 ? (
                  <p className="text-muted-foreground">Nothing uploaded yet.</p>
                ) : (
                  data.documents.map((document) => (
                    <div
                      key={document.id}
                      className="flex items-center justify-between gap-2 rounded-md border p-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{document.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {humanEnum(document.category)} · v{document.version} ·{' '}
                          {formatDate(document.createdAt)}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </AsyncSection>
  );
}
