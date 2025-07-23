'use client'

import { useEffect, useRef } from 'react'
import { TEIZone, TEILine } from '@/types/tei'

interface ZonesSectionProps {
  zones: TEIZone[]
  lines: TEILine[]
  selectedZoneId: string | null
  onZoneSelect: (zoneId: string) => void
}

export function ZonesSection({
  zones,
  lines,
  selectedZoneId,
  onZoneSelect
}: ZonesSectionProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  
  // Auto-scroll to selected zone
  useEffect(() => {
    if (selectedZoneId && scrollContainerRef.current) {
      const selectedElement = scrollContainerRef.current.querySelector(`[data-zone-id="${selectedZoneId}"]`)
      if (selectedElement) {
        selectedElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }
    }
  }, [selectedZoneId])
  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="bg-white dark:bg-gray-800 m-2 lg:m-4 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 flex flex-col overflow-hidden flex-1">
        <div className="p-3 lg:p-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center space-x-2">
            <svg className="w-5 h-5 text-gray-600 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
            </svg>
            <h2 className="text-lg font-medium text-gray-900 dark:text-white">Zones</h2>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-3 lg:p-4" ref={scrollContainerRef}>
          {zones.length > 0 ? (
            <div className="space-y-2">
            {zones.map((zone, index) => (
              <div 
                key={zone.id}
                data-zone-id={zone.id}
                className={`p-3 lg:p-3 rounded-md cursor-pointer transition-all touch-manipulation ${
                  selectedZoneId === zone.id 
                    ? 'bg-blue-50 dark:bg-blue-900/30 border-2 border-blue-400 shadow-sm' 
                    : 'bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 hover:border-gray-300 dark:hover:border-gray-500 hover:shadow-sm'
                }`}
                onClick={() => onZoneSelect(zone.id)}
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium text-sm text-gray-700 dark:text-gray-300">#{index + 1}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {(() => {
                      const count = lines.filter(line => line.corresp === `#${zone.id}`).length
                      return count > 0 ? `${count} line${count > 1 ? 's' : ''}` : 'No lines'
                    })()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-6 lg:py-8">
            <svg className="w-10 h-10 lg:w-12 lg:h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
            </svg>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">No zones yet</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">Draw on the image to create zones</p>
          </div>
        )}
        </div>
      </div>
    </div>
  )
}