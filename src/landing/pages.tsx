import React, { useState } from 'react';
import { ArrowRight, Check, ChevronDown, FileCheck2 } from 'lucide-react';
import { useFaqs, useFeatureCards, useSecurityCards, useSteps, useWhyCards, type Card } from './data';
import { Rich, useT } from './content';
import { Link, Reveal, spotlight, useRotation } from './hooks';
import { CtaBand, PageHero, SectionHead, goToLogin } from './Layout';

const Faq: React.FC = () => {
  const FAQS = useFaqs();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="lp-faq">
      {FAQS.map((f, i) => (
        <Reveal key={f.q} delay={i * 60} className={`lp-faq-item ${open === i ? 'is-open' : ''}`}>
          <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
            <span>{f.q}</span>
            <ChevronDown size={18} />
          </button>
          <div className="lp-faq-body"><div><p>{f.a}</p></div></div>
        </Reveal>
      ))}
    </div>
  );
};

const Steps: React.FC<{ steps: { title: string; text: string }[] }> = ({ steps }) => (
  <div className="lp-steps">
    <div className="lp-steps-line"><i /></div>
    {steps.map((s, i) => (
      <Reveal key={i} delay={i * 140} className="lp-step">
        <span className="lp-step-num">{String(i + 1).padStart(2, '0')}</span>
        <h3>{s.title}</h3>
        <p>{s.text}</p>
      </Reveal>
    ))}
  </div>
);

const CardGrid: React.FC<{ cards: Card[] }> = ({ cards }) => (
  <div className="lp-why">
    {cards.map((c, i) => {
      const Icon = c.icon;
      return (
        <Reveal key={i} delay={i * 90} className="lp-card lp-spot" {...spotlight}>
          <span className="lp-iconbadge is-large tone-violet"><Icon size={20} /></span>
          <h3>{c.title}</h3>
          <p>{c.text}</p>
        </Reveal>
      );
    })}
  </div>
);

const Rotor: React.FC = () => {
  const t = useT();
  const words = t('home.hero.rotor').split(',').map((w) => w.trim()).filter(Boolean);
  const list = words.length ? words : ['reviewed'];
  const [i] = useRotation(list.length, 2200, false, 'rotor');
  const word = list[i % list.length];
  return <span className="lp-rotor"><span key={word} className="lp-rotor-word">{word}</span></span>;
};

/** The home headline: `{rotor}` in the text is where the rotating word goes. */
const HeroTitle: React.FC = () => {
  const t = useT();
  const parts = t('home.hero.title').split('{rotor}');
  return (
    <h1>
      {parts.map((part, i) => (
        <React.Fragment key={i}>
          {i > 0 && <Rotor />}
          <Rich text={part} />
        </React.Fragment>
      ))}
    </h1>
  );
};

/** A small illustration of a document's life: versions, status and acknowledgement progress. */
const HeroPicture: React.FC = () => {
  const rows: [string, string, string][] = [
    ['Version 3.0', 'Approved and published', '92% acknowledged'],
    ['Version 2.1', 'Superseded', 'Kept on record'],
    ['Version 2.0', 'Superseded', 'Kept on record'],
  ];
  return (
    <div className="lp-card" style={{ padding: 22, maxWidth: 420, width: '100%' }} aria-hidden="true">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <span className="lp-iconbadge tone-violet"><FileCheck2 size={18} /></span>
        <b>Code of Conduct</b>
      </div>
      {rows.map(([v, s, a], i) => (
        <div key={v} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: i ? '1px solid rgba(0,0,0,.08)' : 'none', opacity: i ? 0.65 : 1 }}>
          <span><b>{v}</b><br /><small>{s}</small></span>
          <small style={{ alignSelf: 'center' }}>{a}</small>
        </div>
      ))}
    </div>
  );
};

export const HomePage: React.FC = () => {
  const t = useT();
  const r = (key: string) => <Rich text={t(key)} />;
  const why = useWhyCards();
  const steps = useSteps('home.how');
  return (
    <>
      <section className="lp-hero">
        <div className="lp-grid-bg" aria-hidden="true" />
        <div className="lp-hero-inner">
          <div className="lp-hero-copy">
            <div className="lp-eyebrow"><span className="lp-dot" /> {t('home.hero.eyebrow')}</div>
            <HeroTitle />
            <p className="lp-lede">{t('home.hero.text')}</p>
            <div className="lp-hero-actions">
              <button type="button" className="lp-btn lp-btn-primary" onClick={goToLogin}>{t('home.hero.primary')} <ArrowRight size={17} /></button>
              <Link to="/features" className="lp-btn lp-btn-outline">{t('home.hero.secondary')}</Link>
            </div>
            <div className="lp-proof">
              <span><Check size={14} /> {t('home.hero.proof1')}</span>
              <span><Check size={14} /> {t('home.hero.proof2')}</span>
              <span><Check size={14} /> {t('home.hero.proof3')}</span>
            </div>
          </div>
          <HeroPicture />
        </div>
      </section>

      <section className="lp-section">
        <SectionHead kicker={t('home.why.kicker')} title={r('home.why.title')} text={t('home.why.text')} />
        <CardGrid cards={why} />
      </section>

      <section className="lp-section lp-section-tint">
        <SectionHead kicker={t('home.how.kicker')} title={r('home.how.title')} center />
        <Steps steps={steps} />
      </section>

      <section className="lp-section">
        <SectionHead kicker={t('home.security.kicker')} title={r('home.security.title')} text={t('home.security.text')} />
        <Reveal><Link to="/security" className="lp-textlink">{t('home.security.link')} <ArrowRight size={15} /></Link></Reveal>
      </section>

      <section className="lp-section lp-section-tint">
        <SectionHead kicker={t('home.faq.kicker')} title={r('home.faq.title')} center />
        <Faq />
      </section>

      <CtaBand />
    </>
  );
};

export const FeaturesPage: React.FC = () => {
  const t = useT();
  const cards = useFeatureCards();
  return (
    <>
      <PageHero kicker={t('features.hero.kicker')} title={<Rich text={t('features.hero.title')} />} text={t('features.hero.text')} />
      <section className="lp-section">
        <CardGrid cards={cards} />
      </section>
      <CtaBand />
    </>
  );
};

export const SecurityPage: React.FC = () => {
  const t = useT();
  const cards = useSecurityCards();
  return (
    <>
      <PageHero kicker={t('security.hero.kicker')} title={<Rich text={t('security.hero.title')} />} text={t('security.hero.text')} />
      <section className="lp-section">
        <CardGrid cards={cards} />
      </section>
      <CtaBand />
    </>
  );
};

export const HowItWorksPage: React.FC = () => {
  const t = useT();
  const steps = useSteps('how.step');
  return (
    <>
      <PageHero kicker={t('how.hero.kicker')} title={<Rich text={t('how.hero.title')} />} text={t('how.hero.text')} />
      <section className="lp-section">
        <Steps steps={steps} />
      </section>
      <section className="lp-section lp-section-tint">
        <SectionHead kicker={t('how.faq.kicker')} title={<Rich text={t('how.faq.title')} />} center />
        <Faq />
      </section>
      <CtaBand />
    </>
  );
};
