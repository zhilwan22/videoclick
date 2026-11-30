// Downloads (or updates) the standalone yt-dlp binary into ./bin  ->  node setup.js
const fs = require('fs'), path = require('path');
const win = process.platform === 'win32';
const names = { win32: 'yt-dlp.exe', darwin: 'yt-dlp_macos', linux: process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux' };
const asset = names[process.platform];
if (!asset) { console.error('Unsupported platform. Install yt-dlp manually: https://github.com/yt-dlp/yt-dlp'); process.exit(1); }
const out = path.join(__dirname, 'bin', win ? 'yt-dlp.exe' : 'yt-dlp');
(async () => {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  console.log('Downloading ' + asset + ' ...');
  const r = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/' + asset, { redirect: 'follow' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  if (!win) fs.chmodSync(out, 0o755);
  console.log('Done: ' + out);
})().catch(e => { console.error('Failed: ' + e.message + '\nDownload it manually from https://github.com/yt-dlp/yt-dlp/releases and put it in the bin folder.'); process.exit(1); });
