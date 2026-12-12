const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = 40000 + Math.floor(Math.random() * 1000);
const base = 'http://127.0.0.1:' + PORT;
let child, dir;

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bt-gsc-'));
  child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DB_PATH: path.join(dir, 'app.db'), DATA_DIR: dir }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(base + '/api/street'); if (r.ok) return; } catch (e) {}
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('Google Search Console verification file is served verbatim', async () => {
  const r = await fetch(base + '/google7b9c13c99a060c88.html');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.equal(await r.text(), 'google-site-verification: google7b9c13c99a060c88.html');
});

test('home page still returns 200', async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
});
