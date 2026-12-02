import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'DVC | Document Version Control', template: '%s · DVC' },
  description: 'A workspace for document versions, approvals, publishing and acknowledgements.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
