import { LOGO } from '@boleteria/shared';

/** The route shield. Takes the text color; always next to the name, so it is decorative. */
export function Logo({ className = 'size-9' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${LOGO.size} ${LOGO.size}`} fill="none" className={className}>
      <path d={LOGO.shield} stroke="currentColor" strokeWidth={LOGO.shieldStroke} />
      <path d={LOGO.letters} fill="currentColor" fillRule="evenodd" />
      <path d={LOGO.line} className="fill-signal" />
    </svg>
  );
}
