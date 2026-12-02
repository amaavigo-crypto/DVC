import { SignUp } from '@clerk/nextjs';
import { Files } from 'lucide-react';
import Link from 'next/link';

export default function AcceptInvitation() {
  return <main className="auth-page">
    <Link className="brand auth-brand" href="/"><span><Files size={20}/></span>DVC</Link>
    <SignUp path="/accept-invite" routing="path" signInUrl="/login" forceRedirectUrl="/workspace"/>
  </main>;
}
