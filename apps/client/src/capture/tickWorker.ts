/** thirty ticks a second for a recording whose page is hidden (take.ts): a worker's timers are not held back */
setInterval(() => postMessage(0), 1000 / 30);
