'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Files, LockKeyhole } from 'lucide-react';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { authClient } from '@/lib/client';

export default function Login() {
  const router = useRouter();
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [email, setEmail] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true); setError(''); setDone(false);
    try {
      const auth = await authClient();
      if (reset) {
        await sendPasswordResetEmail(auth, email.trim()).catch((e) => { if (e.code !== 'auth/user-not-found') throw e; });
        setDone(true);
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), String(values.get('password')));
        router.replace('/workspace');
      }
    } catch (error) {
      const code = (error as { code?: string }).code;
      setError(code ? (reset ? 'Password reset is unavailable. Try again later.' : 'Sign-in failed. Check your email and password.') :
        error instanceof Error ? error.message : 'Sign-in failed.');
    } finally { setBusy(false); }
  }

  return <main className="auth-page">
    <Link className="brand auth-brand" href="/"><span><Files size={20}/></span>DVC</Link>
    <div className="auth-card">
      <span className="feature-icon"><LockKeyhole size={21}/></span>
      <h1>{reset ? 'Reset your password' : 'Sign in to DVC'}</h1>
      <p>{reset ? 'Enter the email you use for your workspace.' : 'Use your Documents invitation to set up your account.'}</p>
      <form onSubmit={submit} className="flow">
        <label>Email<input required name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)}/></label>
        {!reset && <label>Password<input required name="password" type="password" autoComplete="current-password"/></label>}
        {error && <div className="error" role="alert">{error}</div>}
        {done && <div className="success" role="status">If that account exists, a password reset email is on its way.</div>}
        <button className="button primary" disabled={busy}>{busy ? 'Please wait…' : reset ? 'Send reset email' : 'Sign in'}</button>
      </form>
      <button type="button" className="text-button" onClick={() => { setReset(!reset); setError(''); setDone(false); }}>{reset ? 'Back to sign in' : 'Forgot password?'}</button>
    </div>
  </main>;
}
