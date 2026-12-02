import React, { useEffect, useState } from 'react';
import { ArrowRight, ArrowUp, ArrowUpRight, ChevronDown, ChevronRight, Menu, Sparkles, X } from 'lucide-react';
import { AmaavigoLogo } from '../components/AmaavigoLogo';
import { Rich, usePlans, useT } from './content';
import { Link, Reveal, useScroll } from './hooks';
import { normalizePath } from './routes';

export const goToLogin = () => {
  window.location.assign('/login');
};

export const SectionHead: React.FC<{ kicker: string; title: React.ReactNode; text?: string; center?: boolean; light?: boolean }> = ({
  kicker,
  title,
  text,
  center = false,
  light = false,
}) => (
  <Reveal className={`lp-sechead ${center ? 'is-center' : ''} ${light ? 'is-light' : ''}`}>
    <div className="lp-kicker">{kicker}</div>
    <h2>{title}</h2>
    {text && <p>{text}</p>}
  </Reveal>
);

export const CtaBand: React.FC = () => {
  const t = useT();
  return (
    <section className="lp-cta">
      <div className="lp-cta-blob lp-cta-blob-a" />
      <div className="lp-cta-blob lp-cta-blob-b" />
      <Reveal className="lp-cta-inner">
        <div className="lp-kicker">{t('site.cta.kicker')}</div>
        <h2><Rich text={t('site.cta.title')} /></h2>
        <p>{t('site.cta.text')}</p>
        <div className="lp-cta-actions">
          <button type="button" className="lp-btn lp-btn-white" onClick={goToLogin}>{t('site.cta.primary')} <ArrowRight size={17} /></button>
          <Link to="/features" className="lp-btn lp-btn-outline">{t('site.cta.secondary')}</Link>
        </div>
      </Reveal>
    </section>
  );
};

export const Header: React.FC<{ path: string }> = ({ path }) => {
  const t = useT();
  const hasPlans = !!usePlans()?.length;
  const { y, progress } = useScroll();
  const [menu, setMenu] = useState(false);
  const [mega, setMega] = useState(false);
  const [mobileModules, setMobileModules] = useState(false);

  useEffect(() => {
    setMenu(false);
    setMega(false);
  }, [path]);

  const active = (to: string) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`));

  return (
    <>
      <div className="lp-progress" aria-hidden="true"><i style={{ transform: `scaleX(${progress})` }} /></div>
      <div className="lp-strip">
        <Sparkles size={13} />
        <span>{t('site.strip.text')}</span>
        <Link to="/how-it-works">{t('site.strip.link')} <ChevronRight size={13} /></Link>
      </div>
      <header className={`lp-header ${y > 8 ? 'is-scrolled' : ''}`}>
        <nav className="lp-nav" aria-label="Main navigation" onMouseLeave={() => setMega(false)}>
          <Link to="/" className="lp-brand" aria-label="Amaavigo home">
            <AmaavigoLogo size="md" variant="full" theme="light" height={36} align="left" />
          </Link>

          <div className={`lp-links ${menu ? 'is-open' : ''}`}>
            <Link to="/features" className={`lp-link ${active('/features') ? 'is-active' : ''}`}>{t('site.nav.features')}</Link>
            <Link to="/security" className={`lp-link ${active('/security') ? 'is-active' : ''}`}>{t('site.nav.security')}</Link>
            <Link to="/how-it-works" className={`lp-link ${active('/how-it-works') ? 'is-active' : ''}`}>{t('site.nav.how')}</Link>
            {hasPlans && <Link to="/pricing" className={`lp-link ${active('/pricing') ? 'is-active' : ''}`}>{t('site.nav.pricing')}</Link>}
            <button type="button" className="lp-btn lp-btn-ghost lp-mobile-signin" onClick={goToLogin}>{t('site.nav.signin')} <ArrowUpRight size={15} /></button>
          </div>

          <div className="lp-nav-actions">
            <button type="button" className="lp-btn lp-btn-ghost" onClick={goToLogin}>{t('site.nav.signin')}</button>
            <button type="button" className="lp-btn lp-btn-solid" onClick={goToLogin}>{t('site.nav.getstarted')} <ArrowRight size={15} /></button>
          </div>
          <button
            type="button"
            className="lp-menu-toggle"
            aria-label={menu ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
          >
            {menu ? <X size={21} /> : <Menu size={21} />}
          </button>
        </nav>
      </header>
    </>
  );
};

export const Footer: React.FC = () => {
  const t = useT();
  const hasPlans = !!usePlans()?.length;
  const { y } = useScroll();
  return (
    <>
      <footer className="lp-footer">
        <div className="lp-footer-top">
          <div className="lp-footer-about">
            <Link to="/" aria-label="Amaavigo home"><AmaavigoLogo size="md" variant="full" theme="dark" height={34} align="left" /></Link>
            <p>{t('site.footer.tagline')}</p>
            <button type="button" className="lp-btn lp-btn-solid" onClick={goToLogin}>{t('site.footer.signin')} <ArrowUpRight size={15} /></button>
          </div>
          <div className="lp-footer-col">
            <b>{t('site.footer.platform')}</b>
            <Link to="/features">{t('site.nav.features')}</Link>
            <Link to="/security">{t('site.nav.security')}</Link>
            <Link to="/how-it-works">{t('site.nav.how')}</Link>
            {hasPlans && <Link to="/pricing">{t('site.nav.pricing')}</Link>}
          </div>
        </div>
        <div className="lp-footer-bottom"><span>{t('site.footer.copyright', { year: String(new Date().getFullYear()) })}</span></div>
      </footer>
      <button
        type="button"
        className={`lp-totop ${y > 700 ? 'is-visible' : ''}`}
        aria-label="Back to top"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      >
        <ArrowUp size={18} />
      </button>
    </>
  );
};

export const PageHero: React.FC<{
  crumbs?: { label: string; to?: string }[];
  kicker: string;
  title: React.ReactNode;
  text: string;
  visual?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ crumbs, kicker, title, text, visual, actions }) => (
  <section className="lp-pagehero">
    <div className="lp-grid-bg" aria-hidden="true" />
    <div className="lp-blob lp-blob-a" aria-hidden="true" />
    <div className={`lp-pagehero-inner ${visual ? 'has-visual' : ''}`}>
      <div className="lp-pagehero-copy">
        {crumbs && (
          <nav className="lp-crumbs" aria-label="Breadcrumb">
            {crumbs.map((c, i) => (
              <React.Fragment key={c.label}>
                {i > 0 && <ChevronRight size={12} />}
                {c.to ? <Link to={c.to}>{c.label}</Link> : <span>{c.label}</span>}
              </React.Fragment>
            ))}
          </nav>
        )}
        <div className="lp-eyebrow"><span className="lp-dot" /> {kicker}</div>
        <h1>{title}</h1>
        <p className="lp-lede">{text}</p>
        {actions}
      </div>
      {visual && <div className="lp-pagehero-visual">{visual}</div>}
    </div>
  </section>
);

export const isActivePath = (path: string, to: string) => normalizePath(path) === normalizePath(to);
