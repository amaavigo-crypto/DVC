import Link from 'next/link';
import { Check, ClipboardCheck, FileText, Files, History, ShieldCheck } from 'lucide-react';

const features = [
  { Icon: History, title: 'Version history', body: 'Keep every revision, compare changes, and see which version is published.' },
  { Icon: ShieldCheck, title: 'Review and publish', body: 'Send drafts to reviewers, resolve feedback, and publish approved copies.' },
  { Icon: ClipboardCheck, title: 'Acknowledgements', body: 'See who has read the latest policy and follow up on outstanding acknowledgements.' },
];

export default function Home() {
  return <div className="marketing">
    <header className="marketing-nav wrap">
      <Link className="brand" href="/"><span><Files size={20}/></span>DVC</Link>
      <Link className="button secondary" href="/login">Sign in</Link>
    </header>
    <main>
      <section className="hero wrap">
        <div>
          <p className="eyebrow">Document Version Control</p>
          <h1>Manage every revision.<br/><em>Publish with confidence.</em></h1>
          <p className="lede">A dedicated workspace for the documents your team relies on, from the first draft to the published policy.</p>
          <Link className="button primary" href="/login">Open your workspace</Link>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="visual-window">
            <div className="visual-top"><span/><span/><span/><strong>Document library</strong></div>
            <div className="visual-body">
              <div className="visual-icon"><FileText size={27}/></div>
              <div><strong>Travel & expense policy</strong><small>POL-004 · Operations</small></div>
              <small className="badge published">Published</small>
            </div>
            <div className="visual-history">
              <div><span className="visual-check"><Check size={13}/></span><strong>Version 2.0</strong><small>Current version</small></div>
              <div><span className="visual-step"/><strong>Version 1.1</strong><small>Superseded</small></div>
              <div><span className="visual-step"/><strong>Version 1.0</strong><small>Superseded</small></div>
            </div>
          </div>
          <div className="visual-caption"><ShieldCheck size={19}/> Approval recorded</div>
        </div>
      </section>
      <section className="marketing-features wrap" aria-label="Product features">
        {features.map(({ Icon, title, body }) => <article key={title}><span className="feature-icon"><Icon size={21}/></span><h2>{title}</h2><p>{body}</p></article>)}
      </section>
    </main>
    <footer className="marketing-footer wrap"><Link className="brand" href="/"><span><Files size={18}/></span>DVC</Link><p>Document Version Control</p></footer>
  </div>;
}
