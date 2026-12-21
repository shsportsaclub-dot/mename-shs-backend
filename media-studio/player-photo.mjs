// Licensed player photos from Wikimedia Commons, via the Wikipedia page of the player.
// A photo is used only when ALL hold: exactly one Wikipedia page matches the exact name, its description says "cricketer",
// the page image is on Commons with a free licence (CC BY, CC BY-SA, CC0, public domain or GODL-India), and attribution is available.
// Otherwise there is no photo. Nothing here ever generates or guesses a face.
const API = 'https://en.wikipedia.org/w/api.php', COMMONS = 'https://commons.wikimedia.org/w/api.php', WIKIDATA = 'https://www.wikidata.org/w/api.php';
// Wikimedia asks every tool to name itself with a way to reach it; requests without one can be refused.
const UA = 'ScoringHeroes/1.1 (https://scoring-heroes-api.onrender.com; sports media app)';
const FREE = /^(CC BY(?:-SA)?(?: \d(?:\.\d)?)?|CC0(?: 1\.0)?|Public domain|PD|GODL-India)/i;   // GODL-India: Government Open Data Licence India, free reuse with attribution
const strip = h => String(h || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const norm = n => String(n || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim();
async function getJson(url, f, ms) { const r = await f(url, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': UA, 'api-user-agent': UA } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
export async function findPlayerPhoto(name, {fetchImpl = fetch, timeoutMs = 12000, width = 320} = {}) {
  const want = norm(name); if (want.split(' ').length < 2) return {ok: false, reason: 'name too short to verify'};
  try {
    const q = new URLSearchParams({action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: name + ' cricketer', gsrlimit: '6', prop: 'pageimages|description', piprop: 'name', redirects: '1'});
    const j = await getJson(API + '?' + q, fetchImpl, timeoutMs), pages = Object.values(j?.query?.pages || {});
    let hits = pages.filter(p => norm(p.title) === want && /cricket/i.test(p.description || ''));
    // "Rohit Sharma" and "Rohit Sharma (Haryana cricketer)": the page titled with the bare name is the well-known player
    if (hits.length > 1) { const bare = hits.filter(p => !/\(/.test(p.title)); if (bare.length === 1) hits = bare; }
    if (hits.length !== 1) return {ok: false, reason: hits.length ? 'ambiguous name' : 'no matching cricketer page'};
    // the page's own picture first; then the picture Wikidata lists for the same person
    const files = []; if (hits[0].pageimage) files.push(hits[0].pageimage);
    try {
      const pj = await getJson(API + '?' + new URLSearchParams({action: 'query', format: 'json', origin: '*', titles: hits[0].title, prop: 'pageprops', ppprop: 'wikibase_item'}), fetchImpl, timeoutMs);
      const qid = Object.values(pj?.query?.pages || {})[0]?.pageprops?.wikibase_item;
      if (qid) { const wj = await getJson(WIKIDATA + '?' + new URLSearchParams({action: 'wbgetclaims', format: 'json', origin: '*', entity: qid, property: 'P18'}), fetchImpl, timeoutMs);
        for (const c of wj?.claims?.P18 || []) { const v = c?.mainsnak?.datavalue?.value; if (v && !files.some(f => f.replace(/_/g, ' ') === String(v).replace(/_/g, ' '))) files.push(v); } }
    } catch (e) {}
    if (!files.length) return {ok: false, reason: 'page has no image'};
    let ii = null, lic = '', artist = '', why = '', fname = '', licUrl = '';
    for (const file of files.slice(0, 3)) {
      const c = new URLSearchParams({action: 'query', format: 'json', origin: '*', titles: 'File:' + file, prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: String(width)});
      const cj = await getJson(COMMONS + '?' + c, fetchImpl, timeoutMs), x = Object.values(cj?.query?.pages || {})[0]?.imageinfo?.[0];
      if (!x) { why = 'image details missing'; continue; }
      const md = x.extmetadata || {}, l = strip(md.LicenseShortName?.value);
      if (!FREE.test(l) || /\b(NC|ND)\b/i.test(l)) { why = 'licence not free: ' + (l || 'unknown'); continue; }
      if (!/^image\/(jpeg|png|webp)$/.test(x.mime || '')) { why = 'unsupported image type'; continue; }
      ii = x; lic = l; artist = strip(md.Artist?.value); fname = file; licUrl = /^https:\/\//.test(md.LicenseUrl?.value || '') ? md.LicenseUrl.value : ''; break;
    }
    if (!ii) return {ok: false, reason: why || 'no usable image'};
    const r = await fetchImpl(ii.thumburl || ii.url, {signal: AbortSignal.timeout(timeoutMs), headers: {'user-agent': UA}});
    if (!r.ok) return {ok: false, transient: true, reason: 'image download HTTP ' + r.status};
    const bytes = Buffer.from(await r.arrayBuffer()); if (bytes.length < 2000 || bytes.length > 600000) return {ok: false, reason: 'image size out of range'};
    return {ok: true, bytes, mime: ii.mime, license: lic, licenseUrl: licUrl, file: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(String(fname).replace(/ /g, '_')), artist: artist.slice(0, 60) || 'Unknown author', credit: ((artist.slice(0, 40) || 'Unknown author') + ', ' + lic), page: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(hits[0].title.replace(/ /g, '_'))};
  } catch (e) { return {ok: false, transient: true, reason: String(e.message || e).slice(0, 80)}; }   // network trouble: worth another try soon
}
