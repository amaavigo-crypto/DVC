import Link from 'next/link';
import { ClipboardCheck, Files, History, ShieldCheck } from 'lucide-react';

const features = [
  { Icon: History, title: 'Version history', body: 'Keep every revision, compare changes side by side, and see exactly which version is published.' },
  { Icon: ShieldCheck, title: 'Review and publish', body: 'Send drafts to reviewers, comment inline, resolve feedback, and publish stamped controlled copies.' },
  { Icon: ClipboardCheck, title: 'Acknowledgements', body: 'See who has read the latest policy and follow up automatically on outstanding sign-offs.' },
];
const steps = [
  { title: 'Draft', body: 'Upload a file or write in the built-in editor.' },
  { title: 'Review', body: 'Reviewers comment on exact passages and compare versions.' },
  { title: 'Publish', body: 'Approved versions are stamped and shared with the right people.' },
  { title: 'Re-review', body: 'Scheduled reminders keep every document current.' },
];
const history = [{ v: 'Version 2.0', note: 'Current version', current: true }, { v: 'Version 1.1', note: 'Superseded' }, { v: 'Version 1.0', note: 'Superseded' }];
const button = 'rounded-[10px] px-6 py-[13px] text-[15px] font-semibold';

export default function Home() {
  return <div className="min-h-screen bg-white">
    <header className="mx-auto flex max-w-[1160px] flex-wrap items-center gap-4 px-8 py-5">
      <Link className="brand" href="/"><span><Files size={15}/></span>DVC</Link>
      <nav className="ml-10 flex gap-7 text-sm text-gray-600"><a className="hover:text-gray-900" href="#features">Features</a><a className="hover:text-gray-900" href="#how">How it works</a></nav>
      <span className="flex-1"/>
      <Link className="rounded-lg border border-gray-300 bg-white px-[18px] py-[9px] text-sm font-semibold" href="/login">Sign in</Link>
    </header>
    <main>
      <section className="mx-auto flex max-w-[1160px] flex-wrap items-center gap-14 px-8 pb-[72px] pt-14">
        <div className="min-w-0 flex-[1_1_440px]">
          <span className="inline-block rounded-full bg-brand-tint px-3 py-[5px] text-[13px] font-semibold text-brand-ink">Document Version Control</span>
          <h1 className="mb-4 mt-5 text-[52px] font-bold leading-[1.08] tracking-[-.03em] max-sm:text-4xl">Every revision, tracked.<br/>Every policy, approved.</h1>
          <p className="mb-[30px] max-w-[480px] text-lg leading-relaxed text-gray-600">One workspace for the documents your team relies on. Draft, review, publish and collect acknowledgements without losing a single version.</p>
          <div className="flex flex-wrap gap-3"><Link className={`${button} bg-brand-600 text-white hover:bg-brand-700`} href="/login">Open your workspace</Link><a className={`${button} border border-gray-300`} href="#features">See how it works</a></div>
        </div>
        <div className="min-w-0 flex-[1_1_440px] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-[0_20px_50px_-20px_rgba(17,24,39,.18)]" aria-hidden="true">
          <div className="flex items-center gap-[7px] border-b border-gray-100 bg-gray-50 px-4 py-3"><span className="h-2.5 w-2.5 rounded-full bg-gray-200"/><span className="h-2.5 w-2.5 rounded-full bg-gray-200"/><span className="h-2.5 w-2.5 rounded-full bg-gray-200"/><span className="ml-2.5 text-xs text-gray-500">Documents</span></div>
          <div className="flex flex-col gap-3.5 p-5">
            <div className="flex items-center gap-3"><span className="flex h-[38px] w-[38px] items-center justify-center rounded-[9px] bg-brand-tint text-[11px] font-bold text-brand-ink">DOC</span>
              <span className="flex-1"><strong className="block text-sm">Travel and expense policy</strong><span className="text-xs text-gray-500">POL-004 · Operations</span></span>
              <span className="rounded-full bg-green-100 px-2.5 py-[3px] text-xs font-semibold text-green-800">Published</span></div>
            {history.map((item) => <div key={item.v} className="flex items-center gap-3 rounded-[10px] border border-gray-100 px-3 py-2.5"><span className={`h-2 w-2 rounded-full ${item.current ? 'bg-brand-600' : 'bg-gray-300'}`}/><span className="flex-1 text-[13px] font-semibold">{item.v}</span><span className="text-xs text-gray-500">{item.note}</span></div>)}
            <div className="flex items-center gap-2 rounded-[10px] bg-brand-tint px-3 py-2.5 text-[13px] font-semibold text-brand-ink"><ShieldCheck size={16}/>Approval recorded · 38 of 42 acknowledged</div>
          </div>
        </div>
      </section>
      <section id="features" className="border-y border-gray-100 bg-gray-50">
        <div className="mx-auto max-w-[1160px] px-8 py-[72px]">
          <h2 className="mb-2 text-[30px]">Built for controlled documents</h2>
          <p className="mb-9 text-base text-gray-600">Everything from first draft to audit trail, in one place.</p>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {features.map(({ Icon, title, body }) => <article key={title} className="rounded-[14px] border border-gray-200 bg-white p-6">
              <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-[10px] bg-brand-tint text-brand-ink"><Icon size={20}/></span>
              <h3 className="mb-2 text-[17px]">{title}</h3><p className="text-sm leading-relaxed text-gray-600">{body}</p></article>)}
          </div>
        </div>
      </section>
      <section id="how" className="mx-auto max-w-[1160px] px-8 py-[72px]">
        <h2 className="mb-9 text-[30px]">How it works</h2>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => <div key={step.title}><span className="mb-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">{index + 1}</span>
            <h3 className="mb-1.5 text-base">{step.title}</h3><p className="text-sm leading-relaxed text-gray-600">{step.body}</p></div>)}
        </div>
      </section>
      <section className="mx-auto max-w-[1160px] px-8 pb-20"><div className="flex flex-wrap items-center gap-6 rounded-[20px] bg-brand-950 p-12">
        <div className="flex-[1_1_360px]"><h2 className="mb-2 text-[28px] text-white">Ready to take control of your documents?</h2><p className="text-[15px] text-brand-200">Sign in to your company workspace.</p></div>
        <Link className={`${button} bg-white text-brand-950`} href="/login">Open your workspace</Link></div></section>
    </main>
    <footer className="border-t border-gray-200"><div className="mx-auto flex max-w-[1160px] flex-wrap justify-between px-8 py-6 text-[13px] text-gray-500"><span className="font-semibold text-gray-900">DVC</span><span>Document Version Control</span></div></footer>
  </div>;
}
