// VideoClick server — no npm packages needed. Requires Node 18+ and yt-dlp (run: node setup.js)
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname, PUBLIC = path.join(ROOT, 'public');
const isWin = process.platform === 'win32';
const MAX_ACTIVE = 3, JOB_TTL = 10 * 60 * 1000, RUN_TIMEOUT = 5 * 60 * 1000;
const HOSTS = [/(^|\.)tiktok\.com$/, /(^|\.)instagram\.com$/, /(^|\.)(youtube\.com|youtu\.be)$/, /(^|\.)(facebook\.com|fb\.watch|fb\.com)$/];

function probe(cmd, args) {
  try { const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 15000 }); return r.status === 0 ? r.stdout.trim() : null; }
  catch { return null; }
}
function findYtdlp() {
  const c = [process.env.YTDLP, path.join(ROOT, 'bin', isWin ? 'yt-dlp.exe' : 'yt-dlp'), 'yt-dlp', 'yt-dlp.exe'].filter(Boolean);
  for (const cmd of c) { const v = probe(cmd, ['--version']); if (v) return { cmd, version: v }; }
  return null;
}
let YT = findYtdlp();
const FFMPEG = !!probe('ffmpeg', ['-version']);
const cookiesFile = process.env.COOKIES || path.join(ROOT, 'cookies.txt');
const BASE = ['--no-playlist', '--no-warnings', '--socket-timeout', '15', '--max-filesize', '500M',
  ...(fs.existsSync(cookiesFile) ? ['--cookies', cookiesFile] : [])];

function okUrl(u) {
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) && HOSTS.some(r => r.test(x.hostname)); }
  catch { return false; }
}
function friendly(err) {
  const e = (err || '').toLowerCase();
  if (/sign in|log ?in|cookies|age|confirm you/.test(e)) return 'ئەم ڤیدیۆیە پێویستی بە چوونەژوورەوە هەیە (تایبەتە یان تەمەن-سنووردارە). cookies.txt بخە ناو فۆلدەری پڕۆژەکە.';
  if (/private|unavailable|not available|removed|deleted/.test(e)) return 'ئەم ڤیدیۆیە تایبەتە یان سڕاوەتەوە.';
  if (/larger than|max-filesize/.test(e)) return 'ڤیدیۆکە لە ٥٠٠ مێگابایت گەورەترە.';
  if (/unsupported url/.test(e)) return 'ئەم لینکە پشتگیری ناکرێت.';
  if (/429|too many/.test(e)) return 'پلاتفۆرمەکە کاتی داواکارییەکانت سنووردار کرد. کەمێکی تر هەوڵ بدەرەوە.';
  return 'نەتوانرا ڤیدیۆکە بهێنرێت. دڵنیابە لینکەکە ڕاستە، یان yt-dlp نوێ بکەرەوە (node setup.js).';
}
function run(args, timeout) {
  return new Promise(resolve => {
    if (!YT) return resolve({ code: -1, out: '', err: 'no yt-dlp', missing: true });
    let out = '', err = '', done = false;
    const p = spawn(YT.cmd, args);
    const t = setTimeout(() => p.kill('SIGKILL'), timeout);
    p.stdout.on('data', d => { out += d; if (out.length > 20e6) p.kill(); });
    p.stderr.on('data', d => { err += d; if (err.length > 1e6) err = err.slice(-5e5); });
    const fin = r => { if (!done) { done = true; clearTimeout(t); resolve(r); } };
    p.on('error', () => fin({ code: -1, out, err: 'spawn failed', missing: true }));
    p.on('close', code => fin({ code, out, err }));
  });
}

const hits = new Map();
function limited(req) {
  const ip = (process.env.TRUST_PROXY && req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now(), a = (hits.get(ip) || []).filter(t => now - t < 60000);
  a.push(now); hits.set(ip, a); return a.length > 20;
}
setInterval(() => { const n = Date.now(); for (const [k, v] of hits) if (!v.some(t => n - t < 60000)) hits.delete(k); }, 60000).unref();

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const JOBS = new Map(); let active = 0;
function rmdir(d) { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} }
function drop(id) { const j = JOBS.get(id); if (!j) return; clearTimeout(j.timer); JOBS.delete(id); rmdir(j.dir); }
process.on('exit', () => { for (const j of JOBS.values()) rmdir(j.dir); });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));

function formatArgs(q) {
  if (q === 'MP3') return FFMPEG ? ['-f', 'bestaudio/best', '-x', '--audio-format', 'mp3'] : ['-f', 'bestaudio[ext=m4a]/bestaudio'];
  if (q === 'SD') return FFMPEG ? ['-f', 'bv*[height<=480]+ba/b[height<=480]/b', '--merge-output-format', 'mp4']
                                : ['-f', 'b[height<=480][ext=mp4]/b[height<=480]/b[ext=mp4]/b'];
  return FFMPEG ? ['-f', 'bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b', '--merge-output-format', 'mp4'] : ['-f', 'b[ext=mp4]/b'];
}
const TYPES = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4' };

async function handleInfo(url, res) {
  const r = await run(['-J', ...BASE, '--', url], 30000);
  if (r.missing) return json(res, 500, { error: 'yt-dlp دانەمەزراوە. node setup.js بکە.' });
  if (r.code !== 0) return json(res, 422, { error: friendly(r.err) });
  try { const d = JSON.parse(r.out); json(res, 200, { title: d.title || '', thumbnail: d.thumbnail || '', duration: d.duration || 0 }); }
  catch { json(res, 500, { error: 'وەڵامی نادروست لە yt-dlp.' }); }
}

async function handlePrepare(url, q, name, res) {
  if (active >= MAX_ACTIVE) return json(res, 503, { error: 'سێرڤەر خەریکە. کەمێکی تر هەوڵ بدەرەوە.' });
  active++;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-'));
  try {
    const r = await run([...BASE, ...formatArgs(q), '-o', path.join(dir, 'v.%(ext)s'), '--', url], RUN_TIMEOUT);
    if (r.missing) { rmdir(dir); return json(res, 500, { error: 'yt-dlp دانەمەزراوە. node setup.js بکە.' }); }
    const files = fs.readdirSync(dir).filter(f => !/\.(part|ytdl|temp)$/.test(f));
    if (r.code !== 0 || !files.length) { rmdir(dir); return json(res, 422, { error: friendly(r.err) }); }
    const file = path.join(dir, files[0]), ext = path.extname(files[0]).toLowerCase();
    const id = crypto.randomBytes(16).toString('hex');
    const safe = (name || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim().slice(0, 80) || 'videoclick';
    JOBS.set(id, { dir, file, ext, name: safe, timer: setTimeout(() => drop(id), JOB_TTL) });
    json(res, 200, { id, size: fs.statSync(file).size });
  } catch (e) { rmdir(dir); json(res, 500, { error: 'هەڵەی سێرڤەر.' }); }
  finally { active--; }
}

function handleFile(id, res) {
  const j = JOBS.get(id);
  if (!j || !fs.existsSync(j.file)) return json(res, 404, { error: 'فایلەکە بەسەرچووە. دووبارە هەوڵ بدەرەوە.' });
  res.writeHead(200, {
    'Content-Type': TYPES[j.ext] || 'application/octet-stream',
    'Content-Length': fs.statSync(j.file).size,
    'Content-Disposition': `attachment; filename="videoclick${j.ext}"; filename*=UTF-8''${encodeURIComponent(j.name + j.ext)}`,
    'Cache-Control': 'no-store'
  });
  const s = fs.createReadStream(j.file);
  s.pipe(res);
  s.on('error', () => res.destroy());
  res.on('close', () => drop(id));
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  let u; try { u = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
  const p = u.pathname;
  if (p === '/api/health') return json(res, 200, { ok: true, ytdlp: YT ? YT.version : null, ffmpeg: FFMPEG });
  if (p.startsWith('/api/file/')) return handleFile(p.slice(10).replace(/[^a-f0-9]/g, ''), res);
  if (p === '/api/info' || p === '/api/prepare') {
    if (limited(req)) return json(res, 429, { error: 'زۆر داواکاری. کەمێک چاوەڕێ بکە.' });
    const link = (u.searchParams.get('url') || '').trim();
    if (!okUrl(link)) return json(res, 400, { error: 'تەنها لینکی تیکتۆک، ئینستاگرام، یوتوب و فەیسبووک.' });
    if (p === '/api/info') return handleInfo(link, res);
    const q = ['HD', 'SD', 'MP3'].includes(u.searchParams.get('q')) ? u.searchParams.get('q') : 'HD';
    return handlePrepare(link, q, u.searchParams.get('name'), res);
  }
  if (p.startsWith('/api/')) return json(res, 404, { error: 'نەدۆزرایەوە' });
  let f; try { f = path.normalize(path.join(PUBLIC, decodeURIComponent(p === '/' ? '/index.html' : p))); } catch { res.writeHead(400); return res.end(); }
  if (!f.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, data) => {
    if (e) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log('VideoClick: http://localhost:' + PORT);
  console.log(YT ? `yt-dlp ${YT.version} OK | ffmpeg: ${FFMPEG ? 'OK' : 'نییە (MP3 وەک m4a، کوالیتی بەرز بێ دەنگ-یەکخستن)'}`
                 : '!! yt-dlp نەدۆزرایەوە. ئەمە بکە:  node setup.js');
});
