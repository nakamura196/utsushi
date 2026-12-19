import { useState, type ReactNode } from 'react'
import { buttonClass } from '@nakamura196/react-ui'

interface ConfirmButtonProps {
  /** What would happen, asked after the first press. */
  question: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  disabled?: boolean
  testId?: string
  children: ReactNode
}

/** A button for something slow to undo: the first press only asks. "Cancel" comes
 *  first, under the pointer, so that a double click does not go through. */
export function ConfirmButton({ question, confirmLabel, cancelLabel, onConfirm, disabled, testId, children }: ConfirmButtonProps) {
  const [asking, setAsking] = useState(false)
  if (!asking || disabled) {
    return (
      <button type="button" disabled={disabled} onClick={() => setAsking(true)} data-testid={testId} className={buttonClass('secondary', 'md', 'gap-2')}>
        {children}
      </button>
    )
  }
  return (
    <div role="group" aria-label={question} className="flex flex-wrap items-center gap-2">
      <button type="button" autoFocus onClick={() => setAsking(false)} className={buttonClass('secondary', 'md')}>
        {cancelLabel}
      </button>
      <button
        type="button"
        onClick={() => {
          setAsking(false)
          onConfirm()
        }}
        data-testid={testId && `${testId}-confirm`}
        className={buttonClass('primary', 'md')}
      >
        {confirmLabel}
      </button>
      <p className="w-full text-sm text-[var(--ds-fg)]">{question}</p>
    </div>
  )
}
