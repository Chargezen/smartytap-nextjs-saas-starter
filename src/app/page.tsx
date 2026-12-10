'use client';

import { useRef, useState, type FormEvent } from 'react';

// A minimal sign-in-with-a-code form for trying the two API routes by hand.
export default function Home() {
  // One requestId per sign-in attempt, reused if the first send is retried.
  const requestId = useRef<string | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function post(path: string, body: unknown) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  }

  async function requestCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    requestId.current ??= crypto.randomUUID();
    const { ok, data } = await post('/api/auth/otp', { email, requestId: requestId.current });
    setBusy(false);
    if (!ok) return setMessage(data.error ?? 'Something went wrong.');
    setMessage(data.status === 'held_for_approval' ? 'The email is waiting for approval in Chargezen.' : 'Check your inbox.');
    setStep('code');
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { ok, data } = await post('/api/auth/otp/verify', { requestId: requestId.current, code });
    setBusy(false);
    if (!ok) return setMessage(data.error ?? 'Something went wrong.');
    setMessage(`Signed in as ${data.email}.`);
    setStep('done');
  }

  function startOver() {
    requestId.current = null;
    setCode('');
    setMessage('');
    setStep('email');
  }

  return (
    <main>
      <h1>Sign in with a code</h1>
      {step === 'email' && (
        <form onSubmit={requestCode}>
          <label>
            Email <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>{' '}
          <button disabled={busy}>Email me a code</button>
        </form>
      )}
      {step === 'code' && (
        <form onSubmit={verify}>
          <label>
            Code <input inputMode="numeric" pattern="\d{6}" required value={code} onChange={(e) => setCode(e.target.value)} />
          </label>{' '}
          <button disabled={busy}>Sign in</button>{' '}
          <button type="button" onClick={startOver}>
            Start over
          </button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
    </main>
  );
}
