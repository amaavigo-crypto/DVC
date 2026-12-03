'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Files } from 'lucide-react';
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

  const input = 'h-11 rounded-[10px] border border-gray-300 bg-white px-3.5 text-[15px] outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100';
  return <main className="flex min-h-screen flex-wrap bg-white">
    <div className="box-border flex min-w-0 flex-[1_1_480px] flex-col px-12 py-8">
      <Link className="brand" href="/"><span><Files size={15}/></span>DVC</Link>
      <div className="flex flex-1 items-center justify-center py-8">
        <form onSubmit={submit} className="flex w-full max-w-[380px] flex-col gap-[18px]">
          <div><h1 className="mb-1.5 text-[28px] leading-tight">{reset ? 'Reset your password' : 'Welcome back'}</h1>
            <p className="text-[15px] text-gray-600">{reset ? 'Enter the email you use for your workspace.' : 'Sign in to your company workspace.'}</p></div>
          <label className="gap-1.5 text-[13px] font-semibold">Work email<input className={input} required name="email" type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)}/></label>
          {!reset && <label className="gap-1.5 text-[13px] font-semibold"><span className="flex justify-between">Password
            <button type="button" className="text-button font-medium" onClick={() => { setReset(true); setError(''); setDone(false); }}>Forgot password?</button></span>
            <input className={input} required name="password" type="password" autoComplete="current-password" placeholder="Enter your password"/></label>}
          {error && <div className="error" role="alert">{error}</div>}
          {done && <div className="success" role="status">If that account exists, a password reset email is on its way.</div>}
          <button className="h-[46px] rounded-[10px] bg-brand-600 text-[15px] font-semibold text-white hover:bg-brand-700 disabled:opacity-60" disabled={busy}>{busy ? 'Please wait…' : reset ? 'Send reset email' : 'Sign in'}</button>
          {reset ? <button type="button" className="text-button text-center" onClick={() => { setReset(false); setError(''); setDone(false); }}>Back to sign in</button>
            : <p className="text-center text-[13px] text-gray-500">Access is by invitation from your company administrator.</p>}
        </form>
      </div>
    </div>
    <div className="box-border flex min-w-0 flex-[1_1_480px] items-center justify-center bg-brand-950 p-12 text-white max-md:hidden">
      <div className="max-w-[420px]">
        <div className="mb-8 rounded-2xl border border-white/15 bg-white/10 p-5">
          <div className="mb-3.5 flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-[9px] bg-white text-[11px] font-bold text-brand-ink">DOC</span>
            <span className="flex-1"><strong className="block text-sm">Code of conduct</strong><span className="text-xs text-brand-200">HR-001 · v3.1</span></span>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-green-800">Published</span></div>
          <div className="h-1.5 rounded-full bg-white/15"><div className="h-1.5 w-[90%] rounded-full bg-brand-300"/></div>
          <div className="mt-2 text-xs text-brand-200">38 of 42 acknowledged</div>
        </div>
        <h2 className="mb-2.5 text-[26px] leading-tight">Know which version is live. Always.</h2>
        <p className="text-[15px] leading-relaxed text-brand-200">Review, approve and publish documents with a complete audit trail behind every change.</p>
      </div>
    </div>
  </main>;
}
