// Cloudflare Worker: receives Health Auto Export "REST API" posts and forwards the runs to GitHub.
//
// URL the app posts to:  https://<your-worker>.workers.dev/<athlete>/<key>      e.g. /murray/abc123...
// Worker variables (Settings > Variables and Secrets):
//   GITHUB_TOKEN  (secret)  fine-grained token, Contents: Read and write on murray888/ultra-x-50k-training
//   KEY_MURRAY    (secret)  long random string, the <key> in Murray's URL
//   KEY_RICH      (secret)  long random string, the <key> in Rich's URL
// Only run workouts are forwarded: start, distance, duration, elevation and average/max heart rate. No routes.

const REPO = "murray888/ultra-x-50k-training";

const num = (v) => (v && typeof v === "object" ? Number(v.qty ?? v.value) : Number(v));
const units = (v) => (v && typeof v === "object" ? String(v.units || v.unit || "") : "");

export function toRuns(body) {
  const data = (body && body.data) || body || {};
  const workouts = Array.isArray(data.workouts) ? data.workouts : [];
  const runs = [];
  for (const w of workouts) {
    if (!/run/i.test(String(w.name || w.workoutActivityType || ""))) continue;
    let km = num(w.distance ?? w.totalDistance);
    const u = units(w.distance ?? w.totalDistance).toLowerCase();
    if (u.startsWith("mi")) km *= 1.609344;
    else if (u === "m") km /= 1000;
    let secs = Number(w.duration);
    if (secs > 0 && km > 0 && secs / 60 / km < 2) secs *= 60; // looks like minutes, not seconds
    const start = String(w.start || w.startDate || "").slice(0, 19).replace(" ", "T");
    if (!(km > 0.5) || !(secs > 60) || start.length < 19) continue;
    const e = num(w.elevationUp ?? w.elevationAscended);
    runs.push({
      start, distance_km: +km.toFixed(2), moving_s: Math.round(secs),
      avg_hr: num(w.avgHeartRate) || null, max_hr: num(w.maxHeartRate) || null,
      elev_m: e > 0 ? Math.round(units(w.elevationUp).startsWith("f") ? e * 0.3048 : e) : 0,
    });
  }
  return { runs, workouts };
}

// A scalar-only view of the first workout, so a real payload can be checked without routes or heart-rate arrays.
function peek(workouts) {
  const w = workouts[0];
  if (!w) return null;
  const o = {};
  for (const [k, v] of Object.entries(w)) o[k] = typeof v === "object" && v !== null && !Array.isArray(v) ? v : Array.isArray(v) ? `[${v.length}]` : v;
  return o;
}

export default {
  async fetch(request, env) {
    const [athlete, key] = new URL(request.url).pathname.split("/").filter(Boolean);
    const expected = athlete === "murray" ? env.KEY_MURRAY : athlete === "rich" ? env.KEY_RICH : null;
    if (request.method !== "POST" || !expected || key !== expected) return new Response("not found", { status: 404 });
    let body;
    try { body = await request.json(); } catch { return new Response("bad json", { status: 400 }); }
    const { runs, workouts } = toRuns(body);
    const r = await fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.GITHUB_TOKEN, Accept: "application/vnd.github+json",
        "User-Agent": "training-relay", "Content-Type": "application/json",
      },
      body: JSON.stringify({ event_type: "runs-upload", client_payload: { athlete, runs, debug: { workouts: workouts.length, first: peek(workouts) } } }),
    });
    return new Response(JSON.stringify({ forwarded: runs.length, github: r.status }), { status: r.ok ? 200 : 502 });
  },
};
