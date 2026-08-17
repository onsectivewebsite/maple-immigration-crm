'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/app-shell';
import { AsyncSection, useApi } from '@/components/data';
import { api } from '@/lib/api';
import { Button, Card, CardContent, ErrorNote, StatusBadge, Table, Td, Th } from '@/components/ui';
import { formatDate, formatMoney } from '@/lib/utils';
import type { Retainer } from '@/lib/types';

export default function RetainersPage() {
  const retainers = useApi<Retainer[]>('/retainers');
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  async function resend(id: string) {
    setError(null);
    try {
      await api(`/retainers/${id}/send`, { method: 'POST' });
      setBanner('Retainer re-sent to the client.');
      await retainers.mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send the retainer');
    }
  }

  return (
    <>
      <PageHeader
        title="Retainers"
        description="Signed retainers open the case, generate the checklist and hand off to filing automatically."
      />
      {banner ? (
        <p className="mb-4 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{banner}</p>
      ) : null}
      <ErrorNote message={error} />
      <Card>
        <CardContent className="p-0 sm:p-0">
          <AsyncSection
            {...retainers}
            empty={{ title: 'No retainers yet', hint: 'Send one from a lead record.' }}
          >
            {(data) => (
              <Table>
                <thead>
                  <tr>
                    <Th>Client</Th>
                    <Th>Agreement</Th>
                    <Th>Fee</Th>
                    <Th>Status</Th>
                    <Th>Sent</Th>
                    <Th>Signed</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {data.map((retainer) => (
                    <tr key={retainer.id}>
                      <Td>
                        {retainer.contact.firstName} {retainer.contact.lastName}
                      </Td>
                      <Td>{retainer.title}</Td>
                      <Td>{formatMoney(retainer.feeCents)}</Td>
                      <Td>
                        <StatusBadge value={retainer.status} />
                      </Td>
                      <Td className="whitespace-nowrap">{formatDate(retainer.sentAt)}</Td>
                      <Td className="whitespace-nowrap">
                        {retainer.signedAt
                          ? `${formatDate(retainer.signedAt)} — ${retainer.signerName ?? ''}`
                          : '—'}
                      </Td>
                      <Td className="whitespace-nowrap">
                        {retainer.status === 'SIGNED' ? null : (
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => void resend(retainer.id)}
                            >
                              Send
                            </Button>
                            <a
                              className="text-xs text-primary underline"
                              href={`/sign/${retainer.signToken}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Preview
                            </a>
                          </div>
                        )}
                      </Td>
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
