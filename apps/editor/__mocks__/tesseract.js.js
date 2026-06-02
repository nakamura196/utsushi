// Manual mock for tesseract.js. Avoids spinning up a real worker / wasm.
// Mirrors tesseract.js v7: text lines live under blocks[].paragraphs[].lines[].
let nextData = {
  text: 'hello world\nsecond line',
  blocks: [
    {
      paragraphs: [
        {
          lines: [
            { text: 'hello world', bbox: { x0: 1, y0: 2, x1: 95, y1: 22 }, confidence: 88 },
            { text: 'second line', bbox: { x0: 1, y0: 30, x1: 90, y1: 50 }, confidence: 76 },
          ],
        },
      ],
    },
  ],
}

const terminate = jest.fn(async () => {})
const recognize = jest.fn(async () => ({ data: nextData }))

async function createWorker() {
  return { recognize, terminate }
}

function __setRecognizeData(data) {
  nextData = data
}

module.exports = { createWorker, __setRecognizeData, __mocks: { terminate, recognize } }
