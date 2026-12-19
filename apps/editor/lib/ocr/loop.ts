/** Whether an engine went round in circles: one letter many times in a row is not text.
 *  TongGuOCR and PaddleOCR-VL both fill a page with 三 at times, and Local OCR passes
 *  that on as a success. Punctuation is left alone: a table of contents has leaders. */
export const isLoop = (text: string) => /(\p{L})\1{19}/u.test(text.replace(/\s/g, ''))
