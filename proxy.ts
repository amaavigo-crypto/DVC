import { clerkMiddleware } from '@clerk/nextjs/server';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';

const clerk = clerkMiddleware(() => undefined, () => ({
  authorizedParties: [new URL(process.env.APP_URL!).origin],
}));

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  if (!process.env.CLERK_SECRET_KEY || !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.APP_URL) {
    return NextResponse.next();
  }
  return clerk(request, event);
}

export const config = {
  matcher: ['/login/:path*', '/accept-invite/:path*', '/workspace/:path*', '/api/workspace/:path*', '/api/files/:path*'],
};
