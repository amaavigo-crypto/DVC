import { SignIn } from '@clerk/nextjs';
import { Files } from 'lucide-react';
import Link from 'next/link';

export default function Login() {
  return <main className="auth-page">
    <Link className="brand auth-brand" href="/"><span><Files size={20}/></span>DVC</Link>
    <SignIn path="/login" routing="path" signUpUrl="/accept-invite" forceRedirectUrl="/workspace"/>
  </main>;
}
