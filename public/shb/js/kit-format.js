// Cricket match metadata drives playing clothes, not the team-name or logo colors.
const WHITE = '#f8f7f3';
const LOGO = '/vendor/sh-jersey-logo.webp';
const color = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '';
export const safeKitCrest = v => typeof v === 'string' && /^\/(?:emblems|balls|logos)\/[a-z0-9_-]+\.(?:webp|png)$/i.test(v) ? v : '';
const norm = v => String(v ?? '').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const boardEmblems = [
  [/^india(?: (?:men|women|a|under 19s?|u19))*$/,'/emblems/country-india.webp'],
  [/^south africa(?: (?:men|women|a|under 19s?|u19))*$/,'/emblems/country-south-africa.webp'],
];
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
  const cred = boardEmblems.find(([pattern])=>pattern.test(name))?.[1] || safeKitCrest(approvedLocalEmblem);
  const date=String(match?.date||match?.dateTimeGMT||'').slice(0,10);
  const format=kitFormatOf(match?.type||match?.matchType||match?.format);
  const entry=catalog.find(x=> x.fixture===match?.id && !!format && x.format===format
    && /^\d{4}-\d{2}-\d{2}$/.test(date) && date>=x.from && date<=x.through
    && Object.hasOwn(x.teams,name) && (!x.teams[name].providerTeamId || String(team?.id||team?.teamId||'')===x.teams[name].providerTeamId));
  const spec=entry?.teams[name];
  return {crest:cred||'',accent:color(spec?.accent),primary:color(spec?.primary),pants:color(spec?.pants),fixtureMatched:!!spec,observed:spec?.observed||null,source:entry?.source||''};
}

const PLAYING_ROLES = new Set(['bat', 'bowl', 'wk', 'field']);

export function isTestFormat(value) {
  const label = String(value ?? '').trim().replace(/[’‘]/g, "'").replace(/[-\s]+/g, ' ');
  return /^(?:(?:only|one off|women(?:'s)?|men(?:'s)?) )?test(?: match)?$/i.test(label);
}

function kitFormatOf(value){
  if(isTestFormat(value))return 'test';
  const label=String(value??'').trim();
  if(/^t20i?$/i.test(label))return 't20';
  if(/^odi$|^one.day(?: international)?$/i.test(label))return 'odi';
  if(/^t10$/i.test(label))return 't10';
  return '';
}

export function applyFieldKits(teams, update) {
  for (const key of ['A','B']) {
    const team = update[key];
    if (!team) continue;
    if (typeof team.name === 'string' && team.name.trim()) teams[key].name = team.name.trim().slice(0, 18);
    if (color(team.col)) teams[key].col = team.col;
    delete teams[key].crest;delete teams[key].accent;delete teams[key].pants;
    const crest=safeKitCrest(team.crest),accent=color(team.accent);
    if(crest)teams[key].crest=crest;
    if(accent)teams[key].accent=accent;
    if(color(team.pants))teams[key].pants=team.pants;
  }
  return isTestFormat(update.format) ? 'test' : '';
}

export function cricketClothing(teamColor, role, test, team) {
  const playsCricket = PLAYING_ROLES.has(role);
  return {
    shirt: test && playsCricket ? WHITE : teamColor,
    pants: test && playsCricket ? WHITE : (playsCricket && color(team?.pants)) || null,
    logo: playsCricket ? LOGO : null,
    ...(playsCricket&&safeKitCrest(team?.crest)?{crest:team.crest}:{}),
    ...(playsCricket&&color(team?.accent)?{accent:team.accent}:{}),
  };
}
