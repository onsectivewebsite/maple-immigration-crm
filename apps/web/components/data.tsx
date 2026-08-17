'use client';

import useSWR, { type SWRConfiguration } from 'swr';
import { fetcher } from '@/lib/api';
import { EmptyState, Spinner, ErrorNote } from '@/components/ui';
import type { ReactNode } from 'react';

export function useApi<T>(path: string | null, config?: SWRConfiguration) {
  return useSWR<T>(path, fetcher, { revalidateOnFocus: false, ...config });
}

export function Loader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
      <Spinner /> {label}
    </div>
  );
}

export function AsyncSection<T>({
  data,
  error,
  isLoading,
  empty,
  children,
}: {
  data: T | undefined;
  error?: Error;
  isLoading: boolean;
  empty?: { title: string; hint?: string };
  children: (data: T) => ReactNode;
}) {
  if (isLoading) return <Loader />;
  if (error) return <ErrorNote message={error.message} />;
  if (!data || (Array.isArray(data) && data.length === 0)) {
    return <EmptyState title={empty?.title ?? 'Nothing here yet'} hint={empty?.hint} />;
  }
  return <>{children(data)}</>;
}

export function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
