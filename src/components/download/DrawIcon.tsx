import { motion, useReducedMotion } from 'framer-motion';

/** Line icon that draws itself once when it scrolls into view, and again on hover. */
export function DrawIcon({ path }: { path: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.svg viewBox="0 0 48 48" aria-hidden="true" className="h-12 w-12 text-accent" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" whileHover={reduce ? undefined : { rotate: [0, -10, 10, 0] }}>
      <motion.path d={path} initial={reduce ? false : { pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 1.4 }} />
    </motion.svg>
  );
}
