// EXAMPLE NUMBERS, for the Overview's calls that the API may not have yet. Each one is asked for first: only when the API answers that
// there is no such thing (404 or 501) does the page get an example, with `sample` on it, and it then says "Example" beside the heading.
// So real numbers take over by themselves. Once they all do, delete this file and its line in index.html.
(() => {
  const MIN = 6e4, HOUR = 60 * MIN, DAY = 24 * HOUR, iso = (t) => new Date(t).toISOString(), t0 = Date.now();
  const or = (k, fn) => { const ask = AdminData[k]; AdminData[k] = (...a) => ask(...a).catch((e) => { if (e && (e.status === 404 || e.status === 501)) return fn(...a); throw e; }); };
  or('services', () => ({ sample: true, services: [
    { id: 'vast', name: 'Vast.ai', about: 'Servers', balance_cents: 4028, day_cents: 610, low: false, url: 'https://cloud.vast.ai/billing/' },
    { id: 'proxies', name: 'Proxies', about: 'Home connections', balance_cents: 11240, day_cents: 820, low: false, url: null },
    { id: 'anthropic', name: 'Anthropic', about: 'Blog covers', balance_cents: 1865, day_cents: 32, low: false, url: null },
    { id: 'hosting', name: 'Hosting', about: 'The site itself', balance_cents: 5200, day_cents: 240, low: false, url: null },
    { id: 'email', name: 'Email', about: 'Codes and receipts', balance_cents: 310, day_cents: 145, low: true, url: null }
  ] }));
  const one = (x) => Object.assign({ gpus: 1, gpu_use: 0, workers: 0, workers_wanted: 0, status: 'running', stopped_at: null, cost_cents: null, file: null }, x), list = [
    one({ id: '33817204', label: 'roblox-1', platform: 'roblox', gpu: 'RTX 4090', gpus: 2, place: 'Texas, US', started_at: iso(t0 - 3 * HOUR - 12 * MIN), hour_cents: 74, gpu_use: 91, workers: 4, workers_wanted: 4 }),
    one({ id: '33809961', label: 'discord-1', platform: 'discord', gpu: 'RTX 3090', place: 'Quebec, CA', started_at: iso(t0 - 28 * HOUR - 40 * MIN), hour_cents: 21, gpu_use: 64, workers: 2, workers_wanted: 2 }),
    one({ id: '33820457', label: 'pod-33820457', platform: null, gpu: 'RTX 4090', place: 'Poland', started_at: iso(t0 - 26 * MIN), hour_cents: 37 })
  ];
  const find = (id) => list.find((x) => x.id === id), later = (ms, fn) => new Promise((ok) => setTimeout(() => ok(fn()), ms)), no = (status, message) => { throw { status, code: 'refused', message }; };
  or('instances', () => ({ sample: true, instances: list.map((x) => ({ ...x })) }));
  or('instanceStart', ({ platform }) => later(700, () => {
    const x = one({ id: String(33820500 + list.length), label: platform + '-' + (list.filter((y) => y.platform === platform).length + 1), platform, gpu: 'RTX 4090', place: 'Oregon, US', status: 'starting', started_at: null, hour_cents: 37 });
    list.unshift(x); setTimeout(() => { x.status = 'running'; x.started_at = iso(Date.now()); x.workers = x.workers_wanted = 1; }, 6000); return { ...x };
  }));
  // one more, or one less, every couple of seconds until there are as many as were asked for
  or('instanceWorkers', (id, n) => later(900, () => {
    const x = find(id), step = () => { if (x.status !== 'running' || x.workers === x.workers_wanted) { x.tick = 0; return; } x.workers += x.workers < x.workers_wanted ? 1 : -1; setTimeout(step, 2000); };
    x.workers_wanted = n; if (!x.tick) { x.tick = 1; setTimeout(step, 2000); } return { ...x };
  }));
  or('instancePlatform', (id, platform) => { const x = find(id); if (x.platform) no(409, 'This server already has a platform.'); x.platform = platform; return { ...x }; });
  or('instanceStop', (id) => { const x = find(id); x.status = 'stopping'; return later(1400, () => { const at = Date.now(); Object.assign(x, { status: 'stopped', stopped_at: iso(at), cost_cents: Math.round(x.hour_cents * (at - Date.parse(x.started_at)) / HOUR), file: { name: x.label + '-' + iso(at).slice(0, 10) + '.json' } }); return { ...x }; }); });
  or('instanceFile', (id) => { const x = find(id); return new Blob([JSON.stringify({ example: true, instance: x.id, platform: x.platform, label: x.label, started_at: x.started_at, stopped_at: x.stopped_at, results: [] }, null, 2)], { type: 'application/json' }); });
  // a line every few seconds since it started, the last couple of hundred of them
  or('instanceLogs', (id) => {
    const x = find(id), from = Date.parse(x.started_at), to = x.stopped_at ? Date.parse(x.stopped_at) : Date.now(), GAP = 7000, n = Math.floor((to - from) / GAP), a = Math.max(0, n - 220), lines = [], say = (k) => ['Batch ' + Math.floor(k / 6) + ' started', 'Loaded 32 items', 'GPU 0 at ' + (71 + k % 9) + '%, ' + (61 + k % 5) + ' C', 'Batch ' + Math.floor(k / 6) + ' done, 32 of 32', 'Saved to /workspace/out.json', 'Waiting for the next batch'][k % 6];
    for (let k = a; k <= n; k++) lines.push({ at: iso(from + k * GAP), text: k === 0 ? 'Container started' : say(k) }); if (x.stopped_at) lines.push({ at: x.stopped_at, text: 'Stopped' });
    return { sample: true, lines };
  });
  or('moneyIn', ({ days, from, to }) => {
    const pad = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), noon = (d) => new Date(d + 'T12:00').getTime(), today = noon(pad(new Date()));
    const rnd = (k) => { const v = Math.sin(k * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); }, bars = [];
    // the same day is always worth the same, whichever way it is looked at
    const worth = (t) => { const k = Math.round(t / DAY), n = 1 + Math.floor(rnd(k) * 6); return { cents: n * 1000 + Math.floor(rnd(k + 0.5) * 9) * 500, payments: n }; };
    if (String(days) === '1') { const h = Math.floor(Date.now() / HOUR) * HOUR; for (let i = 23; i >= 0; i--) { const on = rnd(h / HOUR - i) > 0.72; bars.push({ at: iso(h - i * HOUR), cents: on ? 1000 + Math.floor(rnd(i) * 5) * 500 : 0, payments: on ? 1 : 0 }); } }
    else { const b = to ? noon(to) : today, a = from ? noon(from) : b - (days - 1) * DAY, n = Math.round((b - a) / DAY) + 1, wk = n > 92 ? 7 : 1; for (let i = 0; i < n; i += wk) { const x = { at: pad(new Date(a + i * DAY)), cents: 0, payments: 0 }; for (let j = i; j < Math.min(n, i + wk); j++) { const w = worth(a + j * DAY); x.cents += w.cents; x.payments += w.payments; } bars.push(x); } }
    const sum = (k) => bars.reduce((t, x) => t + x[k], 0), total = sum('cents'), n = sum('payments'), part = (p) => Math.round(total * p / 100) * 100, card = part(0.18), crypto = total - card, m = (p) => Math.round(crypto * p / 100) * 100, k = Math.round(n * 0.18);
    return { sample: true, by: String(days) === '1' ? 'hour' : bars.length > 1 && noon(bars[1].at) - noon(bars[0].at) > 2 * DAY ? 'week' : 'day', total_cents: total, payments: n, before_cents: Math.round(total * 0.83 / 100) * 100, bars,
      providers: [{ id: 'btcpay', name: 'BTCPay Server', cents: crypto, payments: n - k, methods: [{ name: 'Bitcoin', cents: crypto - m(0.27) - m(0.14) }, { name: 'Litecoin', cents: m(0.27) }, { name: 'USDT', cents: m(0.14) }] }, { id: 'cards', name: 'Cards', cents: card, payments: k, methods: [] }] };
  });
})();
