export interface TEIZone {
  id: string
  ulx: number
  uly: number
  lrx: number
  lry: number
  text?: string
}

export interface TEILine {
  corresp: string
  n: string
  type: string
  subtype?: string
  text: string
}

export interface TEIPage {
  id: string
  n: string
  graphic?: {
    url: string
    width?: number
    height?: number
  }
  zones: TEIZone[]
  lines: TEILine[]
  // Facsimile surface attributes
  sameAs?: string
  ulx?: number
  uly?: number
  lrx?: number
  lry?: number
}

export interface TEIDocument {
  pages: TEIPage[]
  metadata?: {
    title?: string
    author?: string
    date?: string
  }
  rawText?: string
  // Facsimile attributes
  facsimileSameAs?: string
}