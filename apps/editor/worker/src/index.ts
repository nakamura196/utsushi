// Worker entry. Only the default export may live here: workerd treats every
// named export of the entry module as a handler and refuses to start
// otherwise. Constants and helpers are in app.ts.
import { app } from './app'

export default app
