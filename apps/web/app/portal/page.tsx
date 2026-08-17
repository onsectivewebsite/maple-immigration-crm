'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { LogOut, Upload } from 'lucide-react';
import { AsyncSection, useApi } from '@/components/data';
import { useAuth } from '@/components/auth-provider';
import { api, API_URL, tokens } from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorNote,
  Select,
  Spinner,
  StatusBadge,
  Textarea,
} from '@/components/ui';
import { formatDate, humanEnum, relativeDays } from '@/lib/utils';

interface Overview {
  contact: { firstName: string; lastName: string; clientNumber: string | null };
  cases: {
    id: string;
    fileNumber: string;
    caseType: string;
    status: string;
    filingStage: string;
    outstandingRequirements: { id: string; name: string; status: string; dueAt: string | null }[];
  }[];
  appointments: { id: string; title: string; startsAt: string }[];
}

interface PortalDocument {
  id: string;
  name: string;
  category: string;
  createdAt: string;
  version: number;
}

interface PortalMessage {
  id: string;
  direction: string;
  body: string;
  createdAt: string;
}

export default function PortalPage() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const overview = useApi<Overview>(user ? '/portal/overview' : null);
  const documents = useApi<PortalDocument[]>(user ? '/portal/documents' : null);
  const messages = useApi<PortalMessage[]>(user ? '/portal/messages' : null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('OTHER');
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  async function upload(file: File) {
    setError(null);
    const body = new FormData();
    body.append('file', file);
    body.append('category', category);
    try {
      const response = await fetch(`${API_URL}/portal/documents`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens.access() ?? ''}` },
        body,
      });
      if (!response.ok) {
        throw new Error('Upload failed');
      }
      setBanner('Document uploaded — your case team has been notified.');
      await Promise.all([documents.mutate(), overview.mutate()]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Upload failed');
    }
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api('/portal/messages', { method: 'POST', body: { body: message } });
      setMessage('');
      await messages.mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send the message');
    }
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Your immigration file</h1>
          <p className="text-sm text-muted-foreground">
            {user.firstName} {user.lastName}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void logout()}>
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </header>

      {banner ? (
        <p className="mb-4 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{banner}</p>
      ) : null}
      <ErrorNote message={error} />

      <div className="space-y-4">
        <AsyncSection {...overview}>
          {(data) =>
            data.cases.map((file) => (
              <Card key={file.id}>
                <CardHeader>
                  <CardTitle>{humanEnum(file.caseType)}</CardTitle>
                  <CardDescription>
                    {file.fileNumber} · <StatusBadge value={file.status} />{' '}
                    <StatusBadge value={file.filingStage} />
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="mb-2 text-sm font-medium">Documents we still need</p>
                  {file.outstandingRequirements.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nothing outstanding — we will let you know if anything else is needed.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {file.outstandingRequirements.map((requirement) => (
                        <li
                          key={requirement.id}
                          className="flex items-center justify-between gap-2"
                        >
                          <span>{requirement.name}</span>
                          <Badge tone="warning">
                            {requirement.dueAt ? relativeDays(requirement.dueAt) : 'when you can'}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            ))
          }
        </AsyncSection>

        <Card>
          <CardHeader>
            <CardTitle>Upload a document</CardTitle>
            <CardDescription>
              PDF, JPG or PNG up to 50 MB. Everything is encrypted at rest.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Select value={category} onChange={(event) => setCategory(event.target.value)}>
              {[
                'PASSPORT',
                'IDENTITY',
                'EDUCATION',
                'LANGUAGE_TEST',
                'EMPLOYMENT',
                'FINANCIAL',
                'MEDICAL',
                'POLICE_CERTIFICATE',
                'FORM',
                'OTHER',
              ].map((value) => (
                <option key={value} value={value}>
                  {humanEnum(value)}
                </option>
              ))}
            </Select>
            <input
              ref={fileInput}
              type="file"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }}
            />
            <Button className="w-full" onClick={() => fileInput.current?.click()}>
              <Upload className="h-4 w-4" /> Choose file
            </Button>
            <AsyncSection {...documents} empty={{ title: 'No documents uploaded yet' }}>
              {(data) => (
                <ul className="space-y-2 text-sm">
                  {data.map((document) => (
                    <li
                      key={document.id}
                      className="flex items-center justify-between gap-2 rounded-md border p-2"
                    >
                      <span className="truncate">{document.name}</span>
                      <span className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDate(document.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </AsyncSection>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Messages</CardTitle>
            <CardDescription>Secure messaging with your case team.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <AsyncSection {...messages} empty={{ title: 'No messages yet' }}>
              {(data) => (
                <ul className="space-y-2">
                  {data.map((item) => (
                    <li
                      key={item.id}
                      className={`rounded-md p-3 text-sm ${
                        item.direction === 'OUTBOUND' ? 'bg-secondary' : 'bg-primary/10'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{item.body}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDate(item.createdAt, true)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </AsyncSection>
            <form className="space-y-2" onSubmit={send}>
              <Textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Ask your case team a question…"
                required
              />
              <Button type="submit" className="w-full">
                Send message
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
