/**
 * Colours of the statuses between the first and the last, in order (then round again): amber, sky, violet.
 * The default list has one such status, so it stays amber; with four stages "in progress" and "done" differ.
 */
const MIDDLE_TONES = [
  {
    pill: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    dot: 'bg-amber-500',
    bar: 'bg-amber-400',
  },
  {
    pill: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    dot: 'bg-sky-500',
    bar: 'bg-sky-400',
  },
  {
    pill: 'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
    dot: 'bg-violet-500',
    bar: 'bg-violet-400',
  },
] as const

export function middleTone(rank: number) {
  return MIDDLE_TONES[Math.max(0, rank) % MIDDLE_TONES.length]
}
