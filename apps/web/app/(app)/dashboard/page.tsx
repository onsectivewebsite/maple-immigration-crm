'use client';

import Link from 'next/link';
import { AsyncSection, Stat, useApi } from '@/components/data';
import { PageHeader } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusBadge,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { formatDate, formatMoney, humanEnum, relativeDays } from '@/lib/utils';

interface FirmDashboard {
  pipeline: { newLeads: number; leadsThisMonth: number; activeCases: number };
  conversion: { retainersSignedThisMonth: number; lostThisMonth: number; rate: number };
  revenue: { contractedCents: number; currency: string };
  casesByStatus: { status: string; count: number }[];
  workload: { overdueTasks: number; tasksCompletedThisMonth: number };
  upcomingDeadlines: {
    id: string;
    title: string;
    dueAt: string;
    caseId: string;
    fileNumber: string;
    client: string;
    assignedTo: string | null;
  }[];
  team: { id: string; name: string; role: string; openCases: number; openTasks: number }[];
}

interface Pipeline {
  leadsBySource: { source: string; count: number }[];
  filingStages: { stage: string; count: number }[];
  calls: { thisMonth: number; byOutcome: { outcome: string | null; count: number }[] };
  conversion: { leadsThisMonth: number; clientsThisMonth: number; rate: number };
  telecallers: { id: string; name: string; assignedLeads: number; calls: number }[];
  offices: { id: string; name: string; leads: number; cases: number; staff: number }[];
}

export default function DashboardPage() {
  const { user } = useAuth();
  const canSeeFirm = ['FIRM_OWNER', 'LAWYER', 'CONSULTANT'].includes(user?.role ?? '');
  const firm = useApi<FirmDashboard>(canSeeFirm ? '/dashboard/firm' : null);
  const pipeline = useApi<Pipeline>(canSeeFirm ? '/dashboard/pipeline' : null);
  const mine = useApi<{
    cases: { id: string; fileNumber: string; caseType: string; status: string }[];
    tasks: { id: string; title: string; dueAt: string | null; priority: string }[];
    deadlines: { id: string; title: string; dueAt: string; case: { fileNumber: string } }[];
  }>('/dashboard/me');

  return (
    <>
      <PageHeader
        title={`Welcome back, ${user?.firstName ?? ''}`}
        description="Everything the firm needs today — pipeline, deadlines and workload."
      />

      {canSeeFirm ? (
        <AsyncSection {...firm}>
          {(data) => (
            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat
                label="Open leads"
                value={data.pipeline.newLeads}
                hint={`${data.pipeline.leadsThisMonth} new this month`}
              />
              <Stat label="Active cases" value={data.pipeline.activeCases} />
              <Stat
                label="Conversion"
                value={`${data.conversion.rate}%`}
                hint={`${data.conversion.retainersSignedThisMonth} retainers signed`}
              />
              <Stat
                label="Contracted fees"
                value={formatMoney(data.revenue.contractedCents, data.revenue.currency)}
              />
            </div>
          )}
        </AsyncSection>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>My upcoming deadlines</CardTitle>
          </CardHeader>
          <CardContent>
            <AsyncSection {...mine} empty={{ title: 'No deadlines in sight' }}>
              {(data) =>
                data.deadlines.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing due soon.</p>
                ) : (
                  <ul className="space-y-3">
                    {data.deadlines.map((deadline) => (
                      <li key={deadline.id} className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{deadline.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {deadline.case.fileNumber}
                          </p>
                        </div>
                        <Badge tone="warning">{relativeDays(deadline.dueAt)}</Badge>
                      </li>
                    ))}
                  </ul>
                )
              }
            </AsyncSection>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>My open tasks</CardTitle>
          </CardHeader>
          <CardContent>
            <AsyncSection {...mine} empty={{ title: 'No tasks assigned' }}>
              {(data) =>
                data.tasks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Your queue is clear.</p>
                ) : (
                  <ul className="space-y-3">
                    {data.tasks.slice(0, 6).map((task) => (
                      <li key={task.id} className="flex items-center justify-between gap-3">
                        <p className="truncate text-sm font-medium">{task.title}</p>
                        <span className="whitespace-nowrap text-xs text-muted-foreground">
                          {task.dueAt ? relativeDays(task.dueAt) : 'no due date'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )
              }
            </AsyncSection>
          </CardContent>
        </Card>
      </div>

      {canSeeFirm ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Lead sources (all time)</CardTitle>
            </CardHeader>
            <CardContent>
              <AsyncSection {...pipeline}>
                {(data) => (
                  <ul className="space-y-2">
                    {data.leadsBySource.map((row) => (
                      <li key={row.source} className="flex items-center justify-between text-sm">
                        <span>{humanEnum(row.source)}</span>
                        <Badge tone="info">{row.count}</Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </AsyncSection>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tele-caller load</CardTitle>
            </CardHeader>
            <CardContent>
              <AsyncSection {...pipeline}>
                {(data) =>
                  data.telecallers.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Invite tele-callers from Settings → Team.
                    </p>
                  ) : (
                    <Table>
                      <thead>
                        <tr>
                          <Th>Advisor</Th>
                          <Th>Leads</Th>
                          <Th>Calls</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.telecallers.map((row) => (
                          <tr key={row.id}>
                            <Td>{row.name}</Td>
                            <Td>{row.assignedLeads}</Td>
                            <Td>{row.calls}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )
                }
              </AsyncSection>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {canSeeFirm ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Firm-wide deadlines</CardTitle>
          </CardHeader>
          <CardContent>
            <AsyncSection {...firm}>
              {(data) =>
                data.upcomingDeadlines.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No statutory deadlines within 14 days.
                  </p>
                ) : (
                  <Table>
                    <thead>
                      <tr>
                        <Th>Deadline</Th>
                        <Th>File</Th>
                        <Th>Client</Th>
                        <Th>Due</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.upcomingDeadlines.map((deadline) => (
                        <tr key={deadline.id}>
                          <Td>{deadline.title}</Td>
                          <Td>
                            <Link
                              href={`/cases/${deadline.caseId}`}
                              className="text-primary hover:underline"
                            >
                              {deadline.fileNumber}
                            </Link>
                          </Td>
                          <Td>{deadline.client}</Td>
                          <Td>
                            {formatDate(deadline.dueAt)}{' '}
                            <span className="text-xs text-muted-foreground">
                              ({relativeDays(deadline.dueAt)})
                            </span>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                )
              }
            </AsyncSection>
          </CardContent>
        </Card>
      ) : null}

      {canSeeFirm ? (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Filing pipeline</CardTitle>
          </CardHeader>
          <CardContent>
            <AsyncSection {...pipeline}>
              {(data) => (
                <div className="flex flex-wrap gap-2">
                  {data.filingStages.map((stage) => (
                    <div key={stage.stage} className="rounded-md border px-3 py-2 text-sm">
                      <StatusBadge value={stage.stage} />
                      <span className="ml-2 font-semibold">{stage.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </AsyncSection>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
