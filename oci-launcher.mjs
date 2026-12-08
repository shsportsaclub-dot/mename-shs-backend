// Oracle Cloud "Always Free" streamer server, created by the app itself.
// Mumbai often answers "Out of host capacity" for the free Ampere A1 shape; this keeps asking every few minutes
// (like pressing Apply again and again) and stops as soon as the server exists.
// Needs only two ids in the Render environment: OCI_TENANCY (tenancy OCID) and OCI_USER (user OCID).
// The API key pair is made here: the private key never leaves the app (kept in the app database), the owner pastes
// only the PUBLIC key into Oracle (Profile -> API keys -> Add API key -> Paste a public key).
import crypto from 'node:crypto';
import https from 'node:https';

export function createOciLauncher({ db, save, env }) {
  const region = env.OCI_REGION || 'ap-mumbai-1';
  const subnet = env.OCI_SUBNET || 'ocid1.subnet.oc1.ap-mumbai-1.aaaaaaaav4mn34fch6p7bkcl62p5yqyhua5sfadfpv25ly26olr56j2347jq';
  const NAME = 'sh-autolive';
  const st = { attempts: 0, last: null, lastError: '', running: false, done: false };
  const box = () => { const d = db(); d.__oci = d.__oci || {}; return d.__oci; };

  function keys() {
    const b = box();
    if (!b.key) {
      const k = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
      b.key = k.privateKey.export({ type: 'pkcs8', format: 'pem' });
      save();
    }
    const priv = crypto.createPrivateKey(b.key);
    const pub = crypto.createPublicKey(priv);
    const pem = pub.export({ type: 'spki', format: 'pem' });
    const fp = crypto.createHash('md5').update(pub.export({ type: 'spki', format: 'der' })).digest('hex').match(/../g).join(':');
    return { priv, pem, fp };
  }

  function call(method, host, path, body) {
    const { priv, fp } = keys();
    const date = new Date().toUTCString();
    const h = { date, host };
    const names = ['(request-target)', 'date', 'host'];
    let data = null;
    if (body !== undefined) {
      data = Buffer.from(JSON.stringify(body));
      h['content-type'] = 'application/json';
      h['content-length'] = String(data.length);
      h['x-content-sha256'] = crypto.createHash('sha256').update(data).digest('base64');
      names.push('content-length', 'content-type', 'x-content-sha256');
    }
    const signing = names.map(n => n === '(request-target)' ? `(request-target): ${method.toLowerCase()} ${path}` : `${n}: ${h[n]}`).join('\n');
    const sig = crypto.sign('sha256', Buffer.from(signing), priv).toString('base64');
    h.authorization = `Signature version="1",keyId="${env.OCI_TENANCY}/${env.OCI_USER}/${fp}",algorithm="rsa-sha256",headers="${names.join(' ')}",signature="${sig}"`;
    return new Promise((res, rej) => {
      const r = https.request({ method, host, path, headers: h, timeout: 30000 }, x => {
        let t = ''; x.on('data', c => t += c); x.on('end', () => { let j = null; try { j = JSON.parse(t); } catch {} res({ code: x.statusCode, j, t }); });
      });
      r.on('error', rej); r.on('timeout', () => r.destroy(new Error('timeout')));
      if (data) r.write(data); r.end();
    });
  }
  const iaas = `iaas.${region}.oraclecloud.com`, idn = `identity.${region}.oraclecloud.com`;
  const q = o => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  const configured = () => !!(env.OCI_TENANCY && env.OCI_USER);

  // one small box per language, so all three (Hindi, English, Telugu) stream at once within the free limit (3 x 1 OCPU = 3 of 4 free OCPU).
  // Hindi first (the user's main language). A box's name says its language; the first box ever made (plain "sh-autolive") counts as English.
  const LANGS = (env.OCI_LANGS || 'hi,en,te').split(',').map(s => s.trim()).filter(Boolean);
  const nameFor = l => `${NAME}-${l}`;
  const langOfName = n => n === NAME ? 'en' : (n.startsWith(NAME + '-') ? n.slice(NAME.length + 1) : null);

  async function listBoxes() {
    const r = await call('GET', iaas, `/20160918/instances?${q({ compartmentId: env.OCI_TENANCY })}`);
    if (r.code !== 200) throw new Error(`list ${r.code} ${(r.j && r.j.message) || r.t.slice(0, 120)}`);
    return (r.j || []).filter(i => !/TERMINAT/.test(i.lifecycleState) && String(i.displayName || '').startsWith(NAME));
  }

  async function attempt() {
    if (!configured() || st.running) return;
    st.running = true; st.attempts++; st.last = new Date().toISOString();
    try {
      let boxes = await listBoxes();
      // one-shot rebuild: terminate the exact instance ids in OCI_TERMINATE (they never come back, so new boxes with fresh ids are safe)
      const kill = (env.OCI_TERMINATE || '').split(',').map(s => s.trim()).filter(Boolean);
      if (kill.length) { const gone = []; for (const b of boxes) if (kill.includes(b.id)) { try { await call('DELETE', iaas, `/20160918/instances/${b.id}?preserveBootVolume=false`); console.log('terminated for rebuild', b.displayName); gone.push(b.id); } catch (e) { st.lastError = 'terminate: ' + e.message; } } if (gone.length) boxes = boxes.filter(b => !gone.includes(b.id)); }
      box().instances = boxes.map(b => ({ id: b.id, name: b.displayName, lang: langOfName(b.displayName), ocpus: (b.shapeConfig && b.shapeConfig.ocpus) || 1, state: b.lifecycleState, shape: b.shape }));
      st.done = boxes.length > 0; st.instance = box().instances[0] || null; save();
      // the main box (name "sh-autolive") covers the first N languages, N = its cores; extra single-language boxes cover the rest
      const main = boxes.find(b => b.displayName === NAME);
      const mainCores = main ? ((main.shapeConfig && main.shapeConfig.ocpus) || 1) : 0;
      const covered = new Set();
      LANGS.slice(0, Math.min(mainCores, LANGS.length)).forEach(l => covered.add(l));   // main box serves this many languages
      boxes.filter(b => b.displayName.startsWith(NAME + '-')).forEach(b => covered.add(b.displayName.slice(NAME.length + 1)));
      const totalOcpu = boxes.reduce((s, b) => s + ((b.shapeConfig && b.shapeConfig.ocpus) || 1), 0);

      const need = LANGS.find(l => !covered.has(l));
      if (!need) { st.lastError = ''; return; }                  // every language is covered
      const secret = env.YT_STREAMER_SECRET || '';
      if (!secret) throw new Error('YT_STREAMER_SECRET missing');
      // first box = the main box: try a bigger shape now and then (a 2-4 core box serves several languages and 720p); mostly 1-core, which Mumbai frees most often
      const firstBox = !main;
      const ROT = [1, 1, 2, 1, 4, 1, 2];
      const ocpus = firstBox ? ROT[st.attempts % ROT.length] : 1;
      const mem = ocpus * 6;
      if (totalOcpu + ocpus > 4) { st.lastError = `free limit reached (${totalOcpu} OCPU used)`; return; }
      const ads = await call('GET', idn, `/20160918/availabilityDomains?${q({ compartmentId: env.OCI_TENANCY })}`);
      if (ads.code !== 200) throw new Error(`ADs ${ads.code} ${(ads.j && ads.j.message) || ''}`);
      const img = await call('GET', iaas, `/20160918/images?${q({ compartmentId: env.OCI_TENANCY, operatingSystem: 'Canonical Ubuntu', operatingSystemVersion: '22.04', shape: 'VM.Standard.A1.Flex', sortBy: 'TIMECREATED', sortOrder: 'DESC', limit: 1 })}`);
      const imageId = img.j && img.j[0] && img.j[0].id;
      if (!imageId) throw new Error(`image ${img.code} ${(img.j && img.j.message) || ''}`);
      // main box: no PRIMARY_LANG (covers hi, en, te by priority up to its cores). extra box: dedicated to one language.
      const name = firstBox ? NAME : nameFor(need);
      const primary = firstBox ? '' : need;
      const maxStreams = firstBox ? ocpus : 1;
      const userData = Buffer.from(`#!/bin/bash\ncurl -fsSL https://raw.githubusercontent.com/shsportsaclub-dot/mename-shs-backend/main/tools/yt-autolive/install.sh | bash -s -- ${secret} ${maxStreams} ${primary} > /var/log/sh-autolive-install.log 2>&1\n`).toString('base64');
      let lastMsg = '';
      outer: for (const ad of ads.j.map(a => a.name)) {
        const r = await call('POST', iaas, '/20160918/instances', {
          availabilityDomain: ad, compartmentId: env.OCI_TENANCY, displayName: name,
          shape: 'VM.Standard.A1.Flex', shapeConfig: { ocpus, memoryInGBs: mem },
          sourceDetails: { sourceType: 'image', imageId, bootVolumeSizeInGBs: 50 },
          createVnicDetails: { subnetId: subnet, assignPublicIp: false },
          metadata: { user_data: userData },
        });
        if (r.code === 200) { console.log(`OCI streamer box ${name} (${ocpus} OCPU${primary ? ', ' + primary : ''}) created`, r.j.id); st.lastError = ''; box().instances.push({ id: r.j.id, name, ocpus, state: r.j.lifecycleState }); save(); return; }
        lastMsg = `${name} ${ocpus}c: ${r.code} ${(r.j && (r.j.code + ': ' + r.j.message)) || r.t.slice(0, 160)}`;
        if (!/capacity|LimitExceeded|TooManyRequests/i.test(lastMsg)) throw new Error(lastMsg);
        if (/TooManyRequests/i.test(lastMsg)) break outer;   // Oracle asks to slow down: next round
        await new Promise(r => setTimeout(r, 6000));
      }
      st.lastError = lastMsg;
    } catch (e) { st.lastError = String(e.message || e); }
    finally { st.running = false; }
  }

  function start() {
    setTimeout(attempt, 20000);
    setInterval(attempt, Number(env.OCI_RETRY_MS || 120000));
  }

  function status() {
    const k = keys();
    return { configured: configured(), region, publicKey: k.pem, fingerprint: k.fp, attempts: st.attempts, lastTry: st.last, lastError: st.lastError, created: st.done, want: LANGS, instances: box().instances || [], instance: st.instance || box().instance || null };
  }
  return { start, status, attempt };
}
