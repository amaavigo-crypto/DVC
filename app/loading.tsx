import { Files } from 'lucide-react';
import styles from './loading.module.css';

/** Next.js route loading boundary; no fixed delay or client-side timer. */
export default function Loading() {
  return (
    <div className={styles.screen} role="status" aria-live="polite">
      <div className={styles.mark} aria-hidden="true"><Files size={28} strokeWidth={1.8}/></div>
      <span className={styles.brand}>DVC</span>
      <div className={styles.track} aria-hidden="true"><span/></div>
      <span className={styles.label}>Loading…</span>
    </div>
  );
}
