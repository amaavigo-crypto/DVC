import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Check, CheckCircle2, ClipboardCheck, FileText, Files, History, ShieldCheck, GitCompare, FolderOpen, Bell, Clock, Lock, Search, ChevronDown, LayoutDashboard, Users, Activity } from 'lucide-react';
import styles from './landing.module.css';
import { LandingLoader } from './landing-loader';

const features = [
  { Icon: History, title: 'Every version, accounted for.', body: 'Retain original files, trace the history of revisions and know exactly which version is current.', tag: 'Version control', theme: 'purple' },
  { Icon: ShieldCheck, title: 'Approval without ambiguity.', body: 'Send drafts for review, resolve comments and publish only approved versions.', tag: 'Review & publish', theme: 'green' },
  { Icon: ClipboardCheck, title: 'Know who has read what.', body: 'Track acknowledgements by person or policy and follow up on outstanding sign-offs.', tag: 'Compliance', theme: 'orange' },
  { Icon: GitCompare, title: 'See what actually changed.', body: 'Compare supported text documents across revisions instead of searching through copies.', tag: 'Comparison', theme: 'purple' },
  { Icon: FolderOpen, title: 'A home for every source file.', body: 'Organize your library in folders and reuse source files when creating documents or revisions.', tag: 'File library', theme: 'green' },
  { Icon: Activity, title: 'A clear record of decisions.', body: 'Review activity and export audit and acknowledgement reports when you need them.', tag: 'Audit trail', theme: 'orange' },
] as const;

const steps = [
  { Icon: FileText, title: 'Create', body: 'Upload the source and start a controlled draft.' },
  { Icon: Users, title: 'Review', body: 'Collect decisions and resolve feedback.' },
  { Icon: ShieldCheck, title: 'Publish', body: 'Release an approved version to its audience.' },
  { Icon: ClipboardCheck, title: 'Acknowledge', body: 'Track sign-offs and follow up on pending readers.' },
];

const faqs = [
  ['Can I keep previous versions of a document?', 'Yes. Original revision files and their history are retained, and the previous publication is superseded when a new approved version is published.'],
  ['Who can publish a document?', 'Publishing is restricted to authorized roles. A reviewer can approve a revision, and a publisher can release the approved latest version.'],
  ['Can I track employee acknowledgements?', 'Yes. The compliance tracker records acknowledgements against the specific published version. Authorized users can review progress, export reports and send reminders.'],
  ['What file types can I compare?', 'Text comparison is supported for DOCX, TXT and Markdown files within the supported size limit. PDF and other supported formats can be stored as revisions.'],
  ['How do I access my workspace?', 'Your company administrator can invite you. Sign in with your assigned account, or use the password reset option on the sign-in page.'],
];

function Brand() {
  return <Link href="/" className={styles.brand} aria-label="DVC home"><span><Files size={23}/></span><b>DVC<small>DOCUMENT CONTROL</small></b></Link>;
}

function Preview() {
  return <div className={styles.previewStage} aria-label="Illustrative document governance dashboard">
    <div className={styles.orbit} aria-hidden="true"/>
    <div className={styles.window}>
      <div className={styles.windowTop}><span className={styles.dots}><i/><i/><i/></span><span>Document workspace</span><span className={styles.live}><i/> Overview</span></div>
      <div className={styles.windowGrid}>
        <aside className={styles.mockSidebar} aria-hidden="true">
          <b><Files size={15}/> DVC</b>
          <span className={styles.selected}><LayoutDashboard size={14}/> Overview</span>
          <span><FolderOpen size={14}/> Library</span>
          <span><ShieldCheck size={14}/> Review & publish</span>
          <span><ClipboardCheck size={14}/> Compliance</span>
          <span><Activity size={14}/> Activity</span>
        </aside>
        <div className={styles.mockMain}>
          <div className={styles.mockHeading}><div><small>YOUR WORKSPACE</small><strong>Document overview</strong></div><span><Search size={15}/> <Bell size={15}/></span></div>
          <div className={styles.metrics}>{[['24','Published'],['06','In review'],['92%','Acknowledged']].map(([n,l])=><div key={l}><small>{l}</small><b>{n}</b><i/></div>)}</div>
          <div className={styles.tableHead}><b>Recent documents</b><small>Latest activity</small></div>
          {[['Travel & expense policy','v2.0','Published'],['Information security','v1.3','In review'],['Employee handbook','v3.1','Published']].map(([name,v,status])=><div className={styles.docRow} key={name}><span className={styles.docIcon}><FileText size={16}/></span><div><b>{name}</b><small>{v} · Policy</small></div><span className={status==='Published'?styles.status:styles.pending}>{status}</span></div>)}
          <div className={styles.progress}><span><b>Policy acknowledgement</b><small>92%</small></span><div><i/></div></div>
        </div>
      </div>
    </div>
    <div className={styles.floatApproval}><span><CheckCircle2 size={23}/></span><div><b>Approval recorded</b><small>Ready to publish</small></div></div>
    <div className={styles.floatVersion}><History size={19}/><div><b>Version 2.0</b><small>Current publication</small></div><Check size={16}/></div>
    <p className={styles.previewLabel}>Illustrative workspace · sample data</p>
  </div>;
}

export default function Home() {
  return <div className={styles.site}>
    <LandingLoader/>
    <a href="#main" className={styles.skip}>Skip to content</a>
    <div className={styles.announcement}><ShieldCheck size={15}/> One controlled workspace for your company documents <a href="#workflow">See how it works <ArrowRight size={13}/></a></div>
    <header className={styles.header}>
      <nav className={styles.nav} aria-label="Main navigation">
        <Brand/>
        <div className={styles.navLinks}><a href="#features">Product</a><a href="#workflow">How it works</a><a href="#governance">Governance</a><a href="#faq">FAQs</a></div>
        <Link href="/login" className={styles.navCta}>Sign in <ArrowUpRight size={16}/></Link>
      </nav>
    </header>
    <main id="main">
      <section className={styles.hero}>
        <div className={styles.heroGlow} aria-hidden="true"/>
        <div className={styles.heroInner}>
          <div className={styles.heroCopy}>
            <div className={styles.heroBadge}><span/> DOCUMENT GOVERNANCE, SIMPLIFIED</div>
            <h1>Every document.<br/>Every decision.<br/><em>Under control.</em></h1>
            <p>Bring versions, approvals, published policies and employee acknowledgements together in one dedicated workspace.</p>
            <div className={styles.actions}><Link href="/login" className={styles.primary}>Open your workspace <ArrowRight size={19}/></Link><a href="#features" className={styles.outline}>Explore the platform <ChevronDown size={16}/></a></div>
            <div className={styles.proof}><span><Check size={15}/> Controlled revisions</span><span><Check size={15}/> Role-based access</span></div>
          </div>
          <Preview/>
        </div>
      </section>
      <section className={styles.strip} aria-label="Core capabilities"><div className={styles.wrap}>{steps.map(({Icon,title})=><div key={title}><Icon size={22}/><span>{title}</span></div>)}</div></section>
      <section id="features" className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.heading}><span className={styles.kicker}>THE PLATFORM</span><h2>Built for the way<br/>documents <em>really move.</em></h2><p>From the first draft to the final sign-off, give your team a single place to manage the document lifecycle.</p></div>
          <div className={styles.featureGrid}>{features.map(({Icon,title,body,tag,theme},i)=><article key={title} className={styles.feature} data-theme={theme} style={{animationDelay:`${i*70}ms`}}><div className={styles.featureTop}><span className={styles.featureIcon}><Icon size={24}/></span><small>{tag}</small></div><h3>{title}</h3><p>{body}</p><span className={styles.featureLine}/></article>)}</div>
        </div>
      </section>
      <section id="workflow" className={styles.workflow}>
        <div className={styles.wrap}><div className={styles.heading}><span className={styles.kicker}>ONE CONNECTED WORKFLOW</span><h2>From draft to <em>done.</em></h2><p>Keep the next step clear for every person involved.</p></div>
          <div className={styles.steps}>{steps.map(({Icon,title,body},i)=><article key={title} className={styles.step}><div className={styles.stepNumber}>0{i+1}</div><span className={styles.stepIcon}><Icon size={26}/></span><h3>{title}</h3><p>{body}</p></article>)}</div>
        </div>
      </section>
      <section id="governance" className={styles.section}>
        <div className={styles.wrap}><div className={styles.governance}>
          <div className={styles.govCopy}><span className={styles.kicker}>GOVERNANCE BY DESIGN</span><h2>Confidence in<br/>every <em>published policy.</em></h2><p>Give authors, reviewers, publishers and readers the right access at each stage. Keep important decisions traceable.</p><div className={styles.govList}>{[[Lock,'Role-based permissions'],[History,'Retained revision history'],[Clock,'Review dates and reminders']].map(([Icon,label])=>{const Item=Icon as typeof Lock;return <span key={String(label)}><Item size={18}/>{String(label)}</span>})}</div></div>
          <div className={styles.govVisual}><div className={styles.govCard}><div className={styles.govTop}><span className={styles.docIcon}><FileText size={22}/></span><div><b>Travel & expense policy</b><small>POL-004 · Version history</small></div><span className={styles.status}>Published</span></div>{[['Version 2.0','Current publication'],['Version 1.1','Superseded'],['Version 1.0','Superseded']].map(([v,s],i)=><div className={styles.timeline} key={v}><span className={i===0?styles.timelineActive:styles.timelineDot}>{i===0?<Check size={15}/>:null}</span><div><b>{v}</b><small>{s}</small></div></div>)}<div className={styles.govFoot}><ShieldCheck size={19}/> Approved revision · illustrative example</div></div></div>
        </div></div>
      </section>
      <section id="faq" className={styles.faqSection}><div className={styles.wrap}><div className={styles.faqGrid}><div className={styles.heading}><span className={styles.kicker}>GOOD TO KNOW</span><h2>Frequently asked <em>questions.</em></h2><p>Get familiar with your document control workspace.</p></div><div className={styles.faqList}>{faqs.map(([q,a])=><details key={q}><summary>{q}<ChevronDown size={18}/></summary><p>{a}</p></details>)}</div></div></div></section>
      <section className={styles.finalCta}><div className={styles.wrap}><span className={styles.kicker}>YOUR DOCUMENTS. YOUR CONTROL.</span><h2>Make the next version<br/>your best one.</h2><p>Bring clarity to the documents your company depends on.</p><Link href="/login" className={styles.primary}>Open your workspace <ArrowRight size={19}/></Link></div></section>
    </main>
    <footer className={styles.footer}><div className={styles.wrap}><Brand/><p>Document Version Control</p><div><a href="#features">Product</a><a href="#faq">FAQs</a><Link href="/login">Sign in <ArrowUpRight size={14}/></Link></div></div></footer>
  </div>;
}
