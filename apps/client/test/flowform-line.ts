// Import this first in a test of the Beta line (src/backend/line.ts): the modules under test read the
// line once, as they load.
process.env.VITE_BACKEND = "flowform";
