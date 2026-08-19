'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/app-shell';
import { AsyncSection, useApi } from '@/components/data';
import { api } from '@/lib/api';
import { Button, Card, CardContent, ErrorNote, StatusBadge, Table, Td, Th } from '@/components/ui';
import { formatDate, formatMoney, humanEnum } from '@/lib/utils';
import type { Appointment } from '@/lib/types';

export default function AppointmentsPage() {
  const appointments = useApi<Appointment[]>('/appointments');
  const [error, setError] = useState<string | null>(null);

  async function markPaid(id: string) {
    setError(null);
    try {
      await api(`/appointments/${id}/mark-paid`, { method: 'POST', body: {} });
      await appointments.mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record the payment');
    }
  }

  return (
    <>
      <PageHeader
        title="Consultations"
        description="Free and paid consultations with payment status."
      />
      <ErrorNote message={error} />
      <Card>
        <CardContent className="p-0 sm:p-0">
          <AsyncSection
            {...appointments}
            empty={{ title: 'No consultations booked', hint: 'Book one from a lead record.' }}
          >
            {(data) => (
              <Table>
                <thead>
                  <tr>
                    <Th>When</Th>
                    <Th>Client</Th>
                    <Th>Type</Th>
                    <Th>Fee</Th>
                    <Th>Payment</Th>
                    <Th>Status</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {data.map((appointment) => (
                    <tr key={appointment.id}>
                      <Td className="whitespace-nowrap">
                        {formatDate(appointment.startsAt, true)}
                      </Td>
                      <Td>
                        {appointment.contact
                          ? `${appointment.contact.firstName} ${appointment.contact.lastName}`
                          : '—'}
                      </Td>
                      <Td>{humanEnum(appointment.consultationType)}</Td>
                      <Td>{appointment.feeCents ? formatMoney(appointment.feeCents) : '—'}</Td>
                      <Td>
                        <StatusBadge value={appointment.paymentStatus} />
                      </Td>
                      <Td>
                        <StatusBadge value={appointment.status} />
                      </Td>
                      <Td>
                        {appointment.consultationType === 'PAID' &&
                        appointment.paymentStatus !== 'PAID' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void markPaid(appointment.id)}
                          >
                            Mark paid
                          </Button>
                        ) : null}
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
