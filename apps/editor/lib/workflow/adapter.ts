// The workflow (status, assignee, history, bookmark) knows books and canvases only; how they are stored is the
// business of one small adapter per layout (docs/plans/workflow-status.md, "Stage 5").
//
//   OCR      one TEI file per book; a book is a file. Its workflow is read from the index (assignee) and the
//            book file, and written to the book file plus the index. A canvas is a surface; its own status and
//            assignee are `change/@target` records in the book's revisionDesc (Stage 5b).
//   genetic  a folder per book with book.json; a canvas is a page file. The workflow is read from, and written to,
//            each page file's `revisionDesc`.

import type { Assignee, AssignmentChange } from '@/lib/assignment-change'

/** A book: the file (OCR) or the folder (genetic). */
export interface WorkflowBook {
  /** The book's id: the file path (OCR) or the folder (genetic). */
  id: string
  title?: string
}

/** A canvas: a page of a book. */
export interface WorkflowCanvas {
  /** The canvas's id: the `surface/@xml:id` (OCR; empty when the surface has none) or the page name (genetic). */
  id: string
  /** Repository path of the file that holds its workflow records. */
  path: string
}

/** What the workflow layer has read about one unit (a book or a canvas). */
export interface WorkflowState {
  /** The current assignee (login or free text); undefined = nobody. */
  assignee?: string
}

export interface AssignOptions {
  login: string
  branch?: string
  now?: Date
}

/** A status and/or an assignee for some canvases: `undefined` leaves a value alone, `null` clears it. */
export interface CanvasEditValues {
  status?: string | null
  assignee?: Assignee | null
}

export interface WorkflowAdapter {
  layout: 'ocr' | 'genetic'
  /** The books of the repository (or folder). */
  listBooks(): Promise<WorkflowBook[]>
  /** The canvases of a book, in order; null when this layout cannot list them yet. */
  listCanvases(book: string): Promise<WorkflowCanvas[] | null>
  /** The workflow state of each unit, keyed by `WorkflowCanvas.path` (genetic) or the book's file path (OCR). */
  readWorkflow(units: readonly { path: string }[]): Promise<Record<string, WorkflowState>>
  /** Write an assignment to the units in ONE commit; returns the change written per path (unchanged ones are absent). */
  assign(paths: readonly string[], assignee: Assignee | null, options: AssignOptions): Promise<Record<string, AssignmentChange>>
  /**
   * Give canvases of one book a status and/or an assignee in ONE commit. `ids` are the surface ids in the OCR
   * layout and the page file paths (`WorkflowCanvas.path`) in the genetic layout. Returns the ids
   * whose value really changed (empty = nothing was committed).
   */
  editCanvases(book: string, ids: readonly string[], values: CanvasEditValues, options: AssignOptions): Promise<string[]>
}
