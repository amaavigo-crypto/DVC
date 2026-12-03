import { Files } from 'lucide-react';
import styles from './loading.module.css';

export function DvcLoader({ label = 'Loading…' }: { label?: string }) {
  return <div className={styles.screen} role="status">
    <div className={styles.mark} aria-hidden="true"><Files size={28} strokeWidth={1.8}/></div>
    <span className={styles.brand}>DVC</span>
    <div className={styles.track} aria-hidden="true"><span/></div>
    <span className={styles.label}>{label}</span>
  </div>;
}
