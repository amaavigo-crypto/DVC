import { ClerkProvider } from '@clerk/nextjs';
import { Files } from 'lucide-react';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!publishableKey || !process.env.CLERK_SECRET_KEY || !process.env.APP_URL) {
    return <main className="auth-page">
      <Link className="brand auth-brand" href="/"><span><Files size={20}/></span>DVC</Link>
      <div className="auth-card"><h1>Sign-in unavailable</h1><p>Clerk sign-in is not configured. Contact your DVC administrator.</p></div>
    </main>;
  }
  return <ClerkProvider publishableKey={publishableKey} signInUrl="/login" signUpUrl="/accept-invite"
    signInFallbackRedirectUrl="/workspace" signUpFallbackRedirectUrl="/workspace"
    appearance={{ variables: { colorPrimary: '#5a43bd', borderRadius: '0.65rem' } }}>{children}</ClerkProvider>;
}
