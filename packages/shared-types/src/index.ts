// Storage Provider Types
export interface StorageFile {
  id: string
  name: string
  path: string
  size?: number
  lastModified?: Date
  content?: string
}

export interface StorageFolder {
  id: string
  name: string
  path: string
  children?: (StorageFile | StorageFolder)[]
}

export interface StorageProvider {
  // Authentication
  isAuthenticated(): Promise<boolean>
  authenticate(): Promise<void>
  logout(): Promise<void>

  // File operations
  listFiles(path?: string): Promise<(StorageFile | StorageFolder)[]>
  getFile(path: string): Promise<StorageFile>
  saveFile(path: string, content: string): Promise<StorageFile>
  deleteFile(path: string): Promise<void>
  
  // Optional operations
  createFolder?(path: string): Promise<StorageFolder>
  moveFile?(oldPath: string, newPath: string): Promise<StorageFile>
  copyFile?(sourcePath: string, targetPath: string): Promise<StorageFile>
}

// Auth Types
export interface User {
  id: string
  name: string
  email?: string
  avatar?: string
}

export interface AuthProvider {
  getCurrentUser(): Promise<User | null>
  login(): Promise<User>
  logout(): Promise<void>
  getAccessToken(): Promise<string | null>
}

// TEI Types (moved from main app)
export interface TEIDocument {
  metadata?: {
    title?: string
    author?: string
    date?: string
  }
  facsimileSameAs?: string
  pages: TEIPage[]
  originalHeader?: any // Store the original TEI header for preservation
  processingInstructions?: string[] // Store XML processing instructions (<?xml-model ?>)
}

export interface TEIPage {
  id: string
  n: string
  ulx: number
  uly: number
  lrx: number
  lry: number
  sameAs?: string
  graphic?: {
    url: string
    width?: string // Keep original value with px
    height?: string // Keep original value with px
  }
  zones: TEIZone[]
  lines: TEILine[]
}

export interface TEIZone {
  id: string
  ulx: number
  uly: number
  lrx: number
  lry: number
  text?: string
}

export interface TEILine {
  /** Stable per-line handle for the editor (UI keys / drag-and-drop).
   *  Not serialised to TEI/XML. */
  id: string
  corresp: string
  n: string
  type: string
  subtype?: string
  text: string
}