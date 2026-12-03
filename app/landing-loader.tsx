'use client';

import { useEffect, useState } from 'react';
import { DvcLoader } from './dvc-loader';
import styles from './loading.module.css';

/** A brief branded entrance on the initial home mount, including cached/static routes. */
export function LandingLoader() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    let active = true;
    let dismiss: number | undefined;
    const start = performance.now();
    const finish = () => {
      if (!active || dismiss !== undefined) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      dismiss = window.setTimeout(() => {
        if (active) setVisible(false);
      }, Math.max(0, (reduced ? 0 : 500) - (performance.now() - start)));
    };
    if (document.readyState === 'complete') finish();
    else window.addEventListener('load', finish, { once: true });
    const fallback = window.setTimeout(finish, 4000);
    return () => {
      active = false;
      window.removeEventListener('load', finish);
      window.clearTimeout(fallback);
      if (dismiss !== undefined) window.clearTimeout(dismiss);
    };
  }, []);
  if (!visible) return null;
  return <div className={styles.entrance}><DvcLoader/></div>;
}
