// Cricket match metadata drives playing clothes, not the team-name or logo colors.
const WHITE = '#f8f7f3';
const LOGO = '/vendor/sh-jersey-logo.webp';
const color = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '';
export const safeKitCrest = v => typeof v === 'string' && /^\/(?:emblems|balls|logos)\/[a-z0-9_-]+\.(?:webp|png)$/i.test(v) ? v : '';
const norm = v => String(v ?? '').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
// SH design references supplied by the owner, not assertions about an actual match shirt.
const national = {
  india:          ['country-india',         ['#1b50a3','#f58332','#204b90'], ['#d95e1a','#172439','#222937']],
  australia:      ['country-australia',     ['#e4b92c','#176448','#d2a923'], ['#b31258','#202e28','#941649']],
  england:        ['country-england',       ['#235baa','#bd303a','#1f478b'], ['#39205f','#b41f5e','#271c45']],
  'south africa': ['country-south-africa',  ['#176347','#e6ac2c','#164439'], ['#d4a81c','#13664e','#1a5844']],
  pakistan:       ['country-pakistan',      ['#12633f','#bf9b47','#164f38'], ['#c12929','#dcae29','#9b2525']],
  'new zealand':  ['country-new-zealand',   ['#25282a','#b9c6ce','#212426'], ['#1c438b','#ddbb37','#1e3770']],
  'west indies':  ['country-west-indies',   ['#79283d','#c29641','#632235'], ['#2784ae','#efbc39','#235e86']],
  'sri lanka':    ['country-sri-lanka',     ['#214e9b','#e1a725','#234584'], ['#81212a','#20262b','#252329']],
  bangladesh:     ['country-bangladesh',    ['#166a4f','#c13032','#16543f'], ['#15809a','#d9b04d','#16576d']],
  afghanistan:   ['ball_intl_afghanistan', ['#1e64ab','#ca273b','#24569c'], ['#432275','#d0a733','#35245e']],
};
const suffix = /(?: (?:men|women|a|under 19s?|u19))+$/;
const boardCrest = name => {
  const key = national[name.replace(suffix,'')]?.[0];
  return key ? (key.startsWith('ball_')?'/balls/':'/emblems/')+key+'.webp' : '';
};
const catalog = [
  {
    fixture:'ykmdb6b6964a3', format:'test', from:'2026-12-09', through:'2026-12-12',
    squad:'senior women', season:'2026',
    source:'https://www.bcci.tv/photos/south-africa-women-vs-india-women-2026-only-test',
    rights:'match photography is view-only; team badge from existing SH assets',
    teams:{
      'india women':{observed:{shirt:'white',trousers:'white',shirtTrim:'navy',trouserTrim:'navy',status:'official on-field reference'}},
      'south africa women':{observed:{shirt:'white',trousers:'white',status:'official reference'}},
    },
  },
];

export function resolveFixtureKit(team,match,approvedLocalEmblem='') {
  const name=norm(team?.name);
  const cred = boardCrest(name) || safeKitCrest(approvedLocalEmblem);
  const date=String(match?.date||match?.dateTimeGMT||match?.time||'').slice(0,10);
  const format=matchKitFormat(match);
  const entry=catalog.find(x=> x.fixture===match?.id && !!format && x.format===format
    && /^\d{4}-\d{2}-\d{2}$/.test(date) && date>=x.from && date<=x.through
    && Object.hasOwn(x.teams,name) && (!x.teams[name].providerTeamId || String(team?.id||team?.teamId||'')===x.teams[name].providerTeamId));
  const spec=entry?.teams[name];
  // Keep national reference costumes separate from Women's, A and under-age squads.
  // A reviewed fixture entry supersedes any reference design for the exact event.
  const base=national[name.replace(/ men$/,'')];
  const preset=!spec && base && (format==='odi'?base[1]:format==='t20'?base[2]:null);
  return {
    crest:cred||'', primary:color(spec?.primary||preset?.[0]),
    accent:color(spec?.accent||preset?.[1]), pants:color(spec?.pants||preset?.[2]),
    fixtureMatched:!!spec, observed:spec?.observed||null, source:entry?.source||'',
    kitSource:spec?'fixture':preset?'sh-format-reference':'fallback',
  };
}

const PLAYING_ROLES = new Set(['bat', 'bowl', 'wk', 'field']);

export function isTestFormat(value) {return kitFormatOf(value)==='test';}

export function kitFormatOf(value){
  const label=String(value??'').toLowerCase().replace(/[’‘]/g,"'").replace(/[-\s]+/g,' ').trim()
    .replace(/^(?:women'?s?|men'?s?|only|one off) /,'').replace(/ (?:women'?s?|men'?s?)$/,'');
  if(/^(?:[mw]?test(?: match)?)$/.test(label))return 'test';
  if(/^(?:[mw]?t20i?|t20 international|twenty20(?: international)?)$/.test(label))return 't20';
  if(/^(?:[mw]?odi|one day(?: international)?)$/.test(label))return 'odi';
  if(/^t10$/.test(label))return 't10';
  return '';
}
export function matchKitFormat(match){
  return [match?.type,match?.matchType,match?.format].map(kitFormatOf).find(Boolean)||'';
}

// If colours clash, only an unverified fallback may change, consistently for the same team.
export function keepKitContrast(sides){
  const [a,b]=sides;
  if(!a||!b)return sides;
  const clash=(x,y)=>Math.hypot(...[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)-parseInt(y.slice(i,i+2),16)))<90;
  if(!clash(a.col,b.col))return sides;
  const fallback=t=>!t.kitSource||t.kitSource==='fallback';
  if(!fallback(a)&&!fallback(b))return sides;
  const ix=!fallback(a)?1:!fallback(b)?0:(norm(a.name)>norm(b.name)?0:1), other=sides[1-ix];
  return sides.map((t,i)=>i===ix?{...t,col:['#d2a42a','#b91c30','#2b714f','#542b8c','#253650'].find(c=>!clash(c,other.col))||t.col}:t);
}

export function applyFieldKits(teams, update) {
  for (const key of ['A','B']) {
    const team = update[key];
    if (!team) continue;
    if (typeof team.name === 'string' && team.name.trim()) teams[key].name = team.name.trim().slice(0, 18);
    if (color(team.col)) teams[key].col = team.col;
    delete teams[key].crest;delete teams[key].accent;delete teams[key].pants;delete teams[key].kitSource;
    const crest=safeKitCrest(team.crest),accent=color(team.accent);
    if(crest)teams[key].crest=crest;
    if(accent)teams[key].accent=accent;
    if(color(team.pants))teams[key].pants=team.pants;
    if(['fixture','sh-format-reference','fallback'].includes(team.kitSource))teams[key].kitSource=team.kitSource;
  }
  return kitFormatOf(update.format);
}

export function cricketClothing(teamColor, role, test, team) {
  const playsCricket = PLAYING_ROLES.has(role);
  return {
    shirt: test && playsCricket ? WHITE : teamColor,
    pants: test && playsCricket ? WHITE : (playsCricket && color(team?.pants)) || null,
    logo: playsCricket ? LOGO : null,
    ...(playsCricket&&safeKitCrest(team?.crest)?{crest:team.crest}:{}),
    ...(playsCricket&&!test&&color(team?.accent)?{accent:team.accent}:{}),
    ...(playsCricket&&team?.kitSource&&color(teamColor)?{gear:teamColor}:{}),
  };
}
