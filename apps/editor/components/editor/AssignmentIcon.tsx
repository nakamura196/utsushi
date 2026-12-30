/** A clipboard with a person on it: how far a book is and who works on it. */
export function AssignmentIcon({ className, ...rest }: { className?: string; 'aria-hidden'?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...rest}
    >
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <circle cx="12" cy="11.6" r="2.3" />
      <path d="M7.8 18.6a4.2 4.2 0 0 1 8.4 0" />
    </svg>
  )
}
