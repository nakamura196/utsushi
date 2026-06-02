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
}

export function ComboboxInput({
  id,
  value,
  onChange,
  options,
  placeholder,
  className,
  onClick
}: ComboboxInputProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [inputValue, setInputValue] = useState(value)
  const [filteredOptions, setFilteredOptions] = useState(options)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Update input value when prop changes
  useEffect(() => {
    setInputValue(value)
  }, [value])

  // Filter options based on input
  useEffect(() => {
    const filtered = options.filter(option =>
      option.toLowerCase().includes(inputValue.toLowerCase())
    )
    setFilteredOptions(filtered)
  }, [inputValue, options])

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
    setInputValue(newValue)
    onChange(newValue)
    setIsOpen(true)
  }

  const handleOptionSelect = (option: string) => {
    setInputValue(option)
    onChange(option)
    setIsOpen(false)
    inputRef.current?.focus()
  }

  return (
    <div ref={wrapperRef} className="relative">
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={inputValue}
        onChange={handleInputChange}
        onFocus={() => setIsOpen(true)}
        onClick={(e) => {
          onClick?.(e)
          setIsOpen(true)
        }}
        placeholder={placeholder}
        className={className}
      />
      {isOpen && filteredOptions.length > 0 && (
        <div className="absolute z-10 w-full mt-1 bg-white dark:bg-[var(--ds-surface-2)] border border-[var(--ds-border)] rounded-md shadow-lg max-h-40 overflow-auto">
          {filteredOptions.map((option, index) => (
            <div
              key={index}
              className="px-2 py-1 hover:bg-[var(--ds-surface-2)] dark:hover:bg-[var(--ds-surface-2)] cursor-pointer text-sm dark:text-[var(--ds-fg)]"
              onClick={(e) => {
                e.stopPropagation()
                handleOptionSelect(option)
              }}
            >
              {option}
            </div>
          ))}
          {!filteredOptions.includes(inputValue) && inputValue && (
            <div className="px-2 py-1 text-xs text-[var(--ds-fg-muted)] italic border-t dark:border-[var(--ds-border)]">
              Press Enter to add &quot;{inputValue}&quot;
            </div>
          )}
        </div>
      )}
    </div>
  )
}