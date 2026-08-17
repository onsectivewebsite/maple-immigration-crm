'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { AsyncSection, useApi } from '@/components/data';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorNote,
  Input,
  Label,
} from '@/components/ui';
import { formatMoney } from '@/lib/utils';

interface PublicRetainer {
  id: string;
  title: string;
  body: string;
  feeCents: number;
  status: string;
  firmName: string;
  clientName: string;
  expiresAt: string | null;
  signedAt: string | null;
}

export default function SignRetainerPage() {
  const params = useParams<{ token: string }>();
  const retainer = useApi<PublicRetainer>(`/retainers/public/${params.token}`);
  const [signerName, setSignerName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [signed, setSigned] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/retainers/public/${params.token}/sign`, {
        method: 'POST',
        body: { signerName, agreed: true },
        auth: false,
      });
      setSigned(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record your signature');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <AsyncSection {...retainer}>
        {(data) => (
          <Card>
            <CardHeader>
              <CardTitle>{data.title}</CardTitle>
              <CardDescription>
                {data.firmName} · Professional fee {formatMoney(data.feeCents)}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-4 text-sm">
                {data.body}
              </div>

              {signed || data.signedAt ? (
                <p className="rounded-md bg-emerald-50 px-3 py-3 text-sm text-emerald-800">
                  Thank you — your retainer is signed. Your file has been opened and your case team
                  will contact you with the document checklist.
                </p>
              ) : (
                <form className="space-y-3" onSubmit={submit}>
                  <div className="space-y-1">
                    <Label htmlFor="signerName">Type your full legal name to sign</Label>
                    <Input
                      id="signerName"
                      required
                      value={signerName}
                      onChange={(event) => setSignerName(event.target.value)}
                      placeholder={data.clientName}
                    />
                  </div>
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4"
                      checked={agreed}
                      onChange={(event) => setAgreed(event.target.checked)}
                    />
                    <span>
                      I have read the agreement and I consent to signing it electronically. My name,
                      IP address and the time of signing will be recorded.
                    </span>
                  </label>
                  <ErrorNote message={error} />
                  <Button type="submit" className="w-full" disabled={busy || !agreed}>
                    {busy ? 'Signing…' : 'Sign retainer'}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        )}
      </AsyncSection>
    </main>
  );
}
