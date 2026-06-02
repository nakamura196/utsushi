export function ActiveDropIndicator() {
  return (
    <div className="relative w-full h-1 my-1">
      <div className="absolute inset-0 bg-[var(--ds-surface)]0 rounded-full animate-pulse" />
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="bg-[var(--ds-surface)]0 text-white text-xs px-2 py-0.5 rounded-full shadow-lg">
          Drop here
        </div>
      </div>
    </div>
  )
}