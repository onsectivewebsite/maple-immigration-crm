'use client';

import { PageHeader } from '@/components/app-shell';
import { AsyncSection, Stat, useApi } from '@/components/data';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusBadge,
  Table,
  Td,
  Th,
} from '@/components/ui';
import { formatDate, humanEnum } from '@/lib/utils';
import type { CallLog } from '@/lib/types';

interface CallStats {
  totalCalls: number;
  connected: number;
  byOutcome: { outcome: string | null; count: number }[];
  byAgent: { id: string; name: string; calls: number; talkTimeSeconds: number }[];
}

export default function CallsPage() {
  const calls = useApi<{ items: CallLog[]; total: number }>('/calls');
  const stats = useApi<CallStats>('/calls/stats?days=30');

  return (
    <>
      <PageHeader
        title="Calls"
        description="Click-to-call activity and tele-caller performance (last 30 days)."
      />

      <AsyncSection {...stats}>
        {(data) => (
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Calls" value={data.totalCalls} />
            <Stat label="Connected" value={data.connected} />
            <Stat
              label="Connect rate"
              value={
                data.totalCalls ? `${Math.round((data.connected / data.totalCalls) * 100)}%` : '—'
              }
            />
            <Stat label="Advisors calling" value={data.byAgent.length} />
          </div>
        )}
      </AsyncSection>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle>By advisor</CardTitle>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          <AsyncSection {...stats} empty={{ title: 'No calls logged yet' }}>
            {(data) =>
              data.byAgent.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">No calls in this period.</p>
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th>Advisor</Th>
                      <Th>Calls</Th>
                      <Th>Talk time</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byAgent.map((agent) => (
                      <tr key={agent.id}>
                        <Td>{agent.name}</Td>
                        <Td>{agent.calls}</Td>
                        <Td>{Math.round(agent.talkTimeSeconds / 60)} min</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )
            }
          </AsyncSection>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent calls</CardTitle>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          <AsyncSection
            data={calls.data}
            error={calls.error}
            isLoading={calls.isLoading}
            empty={{ title: 'No call history', hint: 'Place a call from a lead record.' }}
          >
            {(data) => (
              <Table>
                <thead>
                  <tr>
                    <Th>When</Th>
                    <Th>Lead</Th>
                    <Th>Advisor</Th>
                    <Th>Outcome</Th>
                    <Th>Duration</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((call) => (
                    <tr key={call.id}>
                      <Td className="whitespace-nowrap">{formatDate(call.startedAt, true)}</Td>
                      <Td>
                        {call.contact
                          ? `${call.contact.firstName} ${call.contact.lastName}`
                          : call.toNumber}
                      </Td>
                      <Td>{call.user ? `${call.user.firstName} ${call.user.lastName}` : '—'}</Td>
                      <Td>
                        <StatusBadge value={call.outcome ?? call.status} />
                      </Td>
                      <Td>{call.durationSeconds ? `${call.durationSeconds}s` : '—'}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </AsyncSection>
        </CardContent>
      </Card>
    </>
  );
}
