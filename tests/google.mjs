// A pretend Google for local use and browser tests: node tests/google.mjs [port]
import { SECRET, script, serve } from './script.ts'
const s = script(); s.setup(); const { url } = await serve(s, +(process.argv[2] ?? 5299)); console.log(`GOOGLE_SCRIPT_URL=${url} GOOGLE_SCRIPT_SECRET=${SECRET}`)
