// خدمة التوقيع WarshaCert — Node 18+ بدون مكتبات خارجية
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');   // https://sign.example.com
const ZSIGN = process.env.ZSIGN || '/usr/local/bin/zsign';
const PORT = +process.env.PORT || 3000;
const TTL = 10 * 60 * 1000;                 // مدة بقاء الملف الموقّع
const MAX = 150 * 1024 * 1024;              // أقصى حجم رفع
if (!PUBLIC.startsWith('https://')) throw new Error('اضبط PUBLIC_URL');

const OUT = await mkdtemp(join(tmpdir(), 'wc-out-'));
const APPS = join(HERE, 'apps');
await mkdir(APPS, { recursive: true }).catch(() => {});
const done = new Map();                     // token -> {file, info}
const hits = new Map();
let busy = 0;

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const send = (res, status, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};
const fail = (res, status, error) => send(res, status, { error });
const appList = async () => (await readdir(APPS).catch(() => [])).filter(f => f.endsWith('.ipa')).sort();

function limited(ip) {                      // 8 محاولات كل 10 دقائق لكل عنوان
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < TTL);
  list.push(now); hits.set(ip, list);
  return list.length > 8;
}

const INFO = `import sys,zipfile,plistlib,re,json
z=zipfile.ZipFile(sys.argv[1])
n=next(n for n in z.namelist() if re.fullmatch(r'Payload/[^/]+\\.app/Info\\.plist',n))
p=plistlib.loads(z.read(n))
print(json.dumps({'id':p['CFBundleIdentifier'],'version':str(p.get('CFBundleShortVersionString','1.0')),'title':p.get('CFBundleDisplayName') or p.get('CFBundleName') or 'App'}))`;

async function sign(req, res) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',').pop().trim();
  if (limited(ip)) return fail(res, 429, 'محاولات كثيرة، استنى 10 دقائق');
  const size = +req.headers['content-length'];
  if (!size || size > MAX) return fail(res, 413, 'حجم الملفات كبير');
  if (busy >= 2) return fail(res, 503, 'الخادم مشغول، حاول بعد دقيقة');
  busy++;
  let work;
  try {
    const form = await new Request('http://local/sign', { method: 'POST', headers: req.headers, body: Readable.toWeb(req), duplex: 'half' }).formData();
    const p12 = form.get('p12'), prov = form.get('prov'), ipa = form.get('ipa'), app = form.get('app');
    if (!p12?.size || !prov?.size) return fail(res, 400, 'أضف ملف p12 وملف mobileprovision');
    work = await mkdtemp(join(tmpdir(), 'wc-in-'));
    let input;
    if (app && (await appList()).includes(app)) input = join(APPS, app);
    else if (ipa?.size) { input = join(work, 'in.ipa'); await writeFile(input, Buffer.from(await ipa.arrayBuffer())); }
    else return fail(res, 400, 'اختر تطبيقاً أو ارفع ملف IPA');
    await writeFile(join(work, 'c.p12'), Buffer.from(await p12.arrayBuffer()), { mode: 0o600 });
    await writeFile(join(work, 'p.mobileprovision'), Buffer.from(await prov.arrayBuffer()), { mode: 0o600 });

    const token = randomBytes(24).toString('hex'), out = join(OUT, token + '.ipa');
    try {
      // لا نطبع مخرجات الأداة أو كلمة السر في السجلات
      // إذا كان ملف التعريف لمعرّف محدد (ليس *) نضبط معرّف التطبيق ليطابقه
      const appId = /<key>application-identifier<\/key>\s*<string>[A-Z0-9]+\.([^<]+)<\/string>/.exec(await readFile(join(work, 'p.mobileprovision'), 'latin1'))?.[1];
      const bundle = appId && !appId.includes('*') ? ['-b', appId] : [];
      await run(ZSIGN, [...bundle, '-q', '-k', join(work, 'c.p12'), '-p', String(form.get('password') || ''), '-m', join(work, 'p.mobileprovision'), '-o', out, input], { timeout: 180000, cwd: work });
      const info = JSON.parse((await run('python3', ['-I', '-c', INFO, out], { timeout: 30000 })).stdout);
      done.set(token, { file: out, info });
    } catch {
      await rm(out, { force: true });
      return fail(res, 422, 'فشل التوقيع. تأكد من كلمة السر وأن الملفين لنفس الشهادة');
    }
    setTimeout(() => { done.delete(token); rm(out, { force: true }); }, TTL).unref();
    send(res, 200, { install: 'itms-services://?action=download-manifest&url=' + encodeURIComponent(`${PUBLIC}/m/${token}.plist`) });
  } finally {
    busy--;
    if (work) await rm(work, { recursive: true, force: true });   // حذف الشهادة فوراً
  }
}

http.createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://local').pathname;
    if (req.method === 'POST' && path === '/sign') return await sign(req, res);
    if (path === '/') return send(res, 200, await readFile(join(HERE, 'page.html'), 'utf8'), 'text/html; charset=utf-8');
    if (path === '/apps') return send(res, 200, await appList());
    const m = path.match(/^\/(m|f)\/([a-f0-9]{48})\.(plist|ipa)$/);
    const item = m && done.get(m[2]);
    if (!item) return fail(res, 404, 'غير موجود أو انتهت المدة');
    if (m[1] === 'f') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': (await stat(item.file)).size });
      return createReadStream(item.file).pipe(res);
    }
    const { id, version, title } = item.info;
    send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>items</key><array><dict>
<key>assets</key><array><dict><key>kind</key><string>software-package</string><key>url</key><string>${PUBLIC}/f/${m[2]}.ipa</string></dict></array>
<key>metadata</key><dict><key>bundle-identifier</key><string>${esc(id)}</string><key>bundle-version</key><string>${esc(version)}</string><key>kind</key><string>software</string><key>title</key><string>${esc(title)}</string></dict>
</dict></array></dict></plist>`, 'text/xml');
  } catch {
    if (!res.headersSent) fail(res, 500, 'خطأ في الخادم');
  }
}).listen(PORT, '127.0.0.1');
