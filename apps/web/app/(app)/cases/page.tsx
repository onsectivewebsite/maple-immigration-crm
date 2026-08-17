'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/app-shell';
import { AsyncSection, useApi } from '@/components/data';
import { Card, CardContent, Select, StatusBadge, Table, Td, Th } from '@/components/ui';
import { formatDate, formatMoney, humanEnum } from '@/lib/utils';
import type { CaseFile, TeamMember } from '@/lib/types';

const FILING_STAGES = [
  'NOT_STARTED',
  'DOCUMENT_COLLECTION',
  'REVIEW',
  'READY_TO_FILE',
  'FILED',
  'FOLLOW_UP',
  'DECISION_RECEIVED',
];

const CASE_STATUSES = [
  'INTAKE',
  'PREPARING',
  'SUBMITTED',
  'IN_REVIEW',
  'ADDITIONAL_INFO_REQUESTED',
  'APPROVED',
  'REFUSED',
  'WITHDRAWN',
  'CLOSED',
];

export default function CasesPage() {
  const [status, setStatus] = useState('');
  const [filingStage, setFilingStage] = useState('');
  const [filingManagerId, setFilingManagerId] = useState('');

  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (filingStage) query.set('filingStage', filingStage);
  if (filingManagerId) query.set('filingManagerId', filingManagerId);

  const cases = useApi<{ items: CaseFile[]; total: number }>(`/cases?${query.toString()}`);
  const staff = useApi<TeamMember[]>('/users');

  return (
    <>
      <PageHeader title="Cases" description="Every matter, its filing stage and who owns it." />

      <Card className="mb-4">
        <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
          <Select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            {CASE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {humanEnum(value)}
              </option>
            ))}
          </Select>
          <Select value={filingStage} onChange={(event) => setFilingStage(event.target.value)}>
            <option value="">All filing stages</option>
            {FILING_STAGES.map((value) => (
              <option key={value} value={value}>
                {humanEnum(value)}
              </option>
            ))}
          </Select>
          <Select
            value={filingManagerId}
            onChange={(event) => setFilingManagerId(event.target.value)}
          >
            <option value="">All filing managers</option>
            {(staff.data ?? [])
              .filter((member) =>
                ['FILING_MANAGER', 'CASE_MANAGER', 'LAWYER'].includes(member.role),
              )
              .map((member) => (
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
            data={cases.data}
            error={cases.error}
            isLoading={cases.isLoading}
            empty={{
              title: 'No cases yet',
              hint: 'Cases open automatically when a retainer is signed.',
            }}
          >
            {(data) => (
              <Table>
                <thead>
                  <tr>
                    <Th>File</Th>
                    <Th>Client</Th>
                    <Th>Matter</Th>
                    <Th>Status</Th>
                    <Th>Filing stage</Th>
                    <Th>Filing manager</Th>
                    <Th>Fee</Th>
                    <Th>Opened</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((file) => (
                    <tr key={file.id} className="hover:bg-accent/40">
                      <Td>
                        <Link
                          href={`/cases/${file.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {file.fileNumber}
                        </Link>
                      </Td>
                      <Td>
                        {file.contact.firstName} {file.contact.lastName}
                        <span className="block text-xs text-muted-foreground">
                          {file.contact.clientNumber ?? ''}
                        </span>
                      </Td>
                      <Td>{humanEnum(file.caseType)}</Td>
                      <Td>
                        <StatusBadge value={file.status} />
                      </Td>
                      <Td>
                        <StatusBadge value={file.filingStage} />
                      </Td>
                      <Td>
                        {file.filingManager
                          ? `${file.filingManager.firstName} ${file.filingManager.lastName}`
                          : '—'}
                      </Td>
                      <Td>{formatMoney(file.feeQuotedCents)}</Td>
                      <Td className="whitespace-nowrap text-muted-foreground">
                        {formatDate(file.createdAt)}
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
