// Browser stand-in for Node's `stream`. sax (under xml2js) reads `stream.Stream`
// only to offer a streaming API the app does not use.
export function Stream() {}
const stream = { Stream }
export default stream
