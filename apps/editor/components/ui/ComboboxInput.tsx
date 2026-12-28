'use client'

import { useState, useRef, useEffect } from 'react'

interface ComboboxInputProps {
  id?: string
  value: string
  onChange: (value: string) => void
  options: string[]
  placeholder?: string
  className?: string
  onClick?: (e: React.MouseEvent) => void
  /** A short explanation shown beside an option. */
  describe?: (option: string) => string | undefined
}

export function ComboboxInput({
  id,
  value,
  onChange,
  options,
  placeholder,
  className,
  onClick,
  describe,
}: ComboboxInputProps) {
  const [isOpen, setIsOpen] = useState(false)
  // All options show until something is typed: the present value must not hide the others.
  const [typed, setTyped] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const filteredOptions = typed
    ? options.filter(option => option.toLowerCase().includes(value.toLowerCase()))
    : options

  // Handle click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value
    onChange(newValue)
    setTyped(true)
    setIsOpen(true)
  }

  const handleOptionSelect = (option: string) => {
    onChange(option)
    inputRef.current?.focus()
    setIsOpen(false)
  }

  return (
    <div ref={wrapperRef} className="relative">
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={value}
        onChange={handleInputChange}
        onFocus={(e) => {
          e.target.select()
          setTyped(false)
          setIsOpen(true)
        }}
        onBlur={() => setIsOpen(false)}
        onClick={(e) => {
          onClick?.(e)
          setIsOpen(true)
        }}
        placeholder={placeholder}
        className={className}
      />
      {isOpen && filteredOptions.length > 0 && (
        <div className="absolute z-20 w-max min-w-full max-w-72 mt-1 bg-white dark:bg-[var(--ds-surface-2)] border border-[var(--ds-border)] rounded-md shadow-lg max-h-40 overflow-auto">
          {filteredOptions.map((option, index) => (
            <div
              key={index}
              // Keeps the focus in the field, so a form that closes on blur stays.
              onMouseDown={(e) => e.preventDefault()}
              className="px-2 py-1 hover:bg-[var(--ds-surface-2)] dark:hover:bg-[var(--ds-surface-2)] cursor-pointer text-sm dark:text-[var(--ds-fg)]"
              onClick={(e) => {
                e.stopPropagation()
                handleOptionSelect(option)
              }}
            >
              {option}
              {describe?.(option) && <span className="ml-2 text-xs text-[var(--ds-fg-muted)]">{describe(option)}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}