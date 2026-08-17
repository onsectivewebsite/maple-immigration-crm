'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/components/auth-provider';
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

/** Staff and client-portal invitations both land here to set a password. */
export default function AcceptInvitePage({ params }: { params: { token: string } }) {
  const { login } = useAuth();
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (password !== confirm) {
      setError('The two passwords do not match');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ email: string }>('/users/accept-invite', {
        method: 'POST',
        body: { token: params.token, password },
        auth: false,
      });
      const session = await login(result.email, password);
      router.push(session.user?.role === 'CLIENT' ? '/portal' : '/dashboard');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not accept the invitation');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Set your password</CardTitle>
          <CardDescription>
            Choose a password to activate your access: at least 12 characters with upper case, lower
            case and a digit.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={submit}>
            <div className="space-y-2">
              <Label htmlFor="password">New password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">Confirm password</Label>
              <Input
                id="confirm"
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                required
              />
            </div>
            <ErrorNote message={error} />
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? 'Activating…' : 'Activate my account'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
