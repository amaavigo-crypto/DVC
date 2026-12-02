import React from 'react';
import { Footer, Header } from './Layout';
import { FeaturesPage, HomePage, HowItWorksPage, SecurityPage } from './pages';
import { PricingPage } from './PricingPage';

/**
 * The marketing pages with their header and footer, for a given path. It has no effects and reads nothing from the
 * browser, so the server can render it to plain HTML for search engines (see api/_lib/landingSeo.ts) and the
 * browser can show the very same thing (MarketingSite.tsx).
 */
export const MarketingShell: React.FC<{ path: string }> = ({ path }) => {
  let page: React.ReactNode;
  if (path === '/features') page = <FeaturesPage />;
  else if (path === '/security') page = <SecurityPage />;
  else if (path === '/how-it-works') page = <HowItWorksPage />;
  else if (path === '/pricing') page = <PricingPage />;
  else page = <HomePage />;

  return (
    <div className="lp-root">
      <Header path={path} />
      <main key={path} className="lp-page">{page}</main>
      <Footer />
    </div>
  );
};

export default MarketingShell;
