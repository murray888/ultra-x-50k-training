# Relay: Health Auto Export to GitHub

`worker.js` is a free Cloudflare Worker. The Health Auto Export app (iOS) posts your Fitness workouts to it; it keeps only runs
(start, distance, duration, elevation, average and maximum heart rate) and forwards them to GitHub as a `runs-upload` event,
which `scripts/ingest.py` merges into `runs/<athlete>.json`. See the top of `worker.js` for its variables.
