// Integrate the external viewer with the existing Scoring Heroes match UI.
(()=>{
 const link=key=>'<a class="btn sm" href="/watch'+(key?'?matchId='+encodeURIComponent(key):'')+'" style="margin-top:10px">'+({te:'మ్యాచ్ వీడియో చూడండి',hi:'मैच वीडियो देखें'}[typeof S!=='undefined'&&S.settings?.lang]||'Watch match video')+'</a>';
 if(window.XV?.streamhub){const original=window.XV.streamhub;window.XV.streamhub=function(){return link('')+original.apply(this,arguments)}}
 if(typeof window.streamCard==='function'){const original=window.streamCard;window.streamCard=function(key){const h=original.apply(this,arguments);return String(key).startsWith('w')?h:h+link(String(key||''))}}
})();

// Match Center graphs share the provider innings and delivery model.
(() => {
  'use strict';
  const sections = [['balls','Ball Map'], ['pairs','Partnerships'], ['overs','Overs'], ['rate','Run Rate'], ['worm','Worm']];
  const originalGraphs = cbpGraphs;
  const originalNav = bnav;
  bnav = function () {
    return originalNav.apply(this, arguments).replace(
      /(<nav class="bnav mc"[^>]*>)([\s\S]*?)(<\/nav>)/,
      (_, opening, buttons, closing) => opening + buttons.replace(/<button data-a="go" data-v="score">[\s\S]*?<\/button>/, '') + closing
    );
  };
  const refresh = field => value => {
    const state = UI.matchGraphs;
    if (!state) return;
    state[field] = value;
    if (field === 'innings') state.batter = state.bowler = '';
    render();
  };
  C.matchGraphInnings = refresh('innings');
  C.matchGraphBatter = refresh('batter');
  C.matchGraphBowler = refresh('bowler');
  A.matchGraphTab = ({v}) => refresh('section')(v);
  const empty = text => '<p class="note2">' + text + '</p>';
  const select = (label, action, items, selected) =>
    '<label>' + label + '<select data-c="' + action + '">' + items.map(([value,name]) =>
      '<option value="' + esc(value) + '"' + (value === selected ? ' selected' : '') + '>' + esc(name) + '</option>'
    ).join('') + '</select></label>';
  const options = names => [['','All'], ...[...new Set(names.filter(Boolean))].sort().map(name => [name,name])];
  const aggregate = balls => {
    const overs = new Map();
    let runs = 0, legal = 0;
    for (const ball of balls) {
      const row = overs.get(ball.over) || {over:ball.over + 1, balls:[], runs:0, wickets:0};
      row.balls.push(ball);
      row.runs += ball.runs;
      row.wickets += Number(ball.w);
      runs += ball.runs;
      if (!ball.wd && !ball.nb) legal++;
      row.total = runs;
      row.rate = legal ? runs * 6 / legal : null;
      overs.set(ball.over, row);
    }
    return [...overs.values()].sort((a,b) => a.over - b.over);
  };
  const graph = (rows, section) => {
    const field = {overs:'runs', rate:'rate', worm:'total'}[section];
    const points = rows.filter(row => row[field] != null);
    if (!points.length) return empty('No deliveries match this selection.');
    const maximum = Math.max(1, ...points.map(row => row[field]));
    const step = 552 / (1 + points.at(-1).over);
    const x = row => 40 + row.over * step;
    const y = value => 175 - 145 * value / maximum;
    const bars = section === 'overs';
    const line = bars ? '' : '<polyline fill="none" stroke="#63b5ff" stroke-width="2.5" points="' + points.map(row => x(row)+','+y(row[field])).join(' ') + '"/>';
    return '<svg viewBox="0 0 610 205" role="img" aria-label="' + ({overs:'Runs per over',rate:'Runs per six legal deliveries',worm:'Cumulative runs'}[section]) + '"><path d="M40 25V175H600" stroke="#829bc455" fill="none"/>' +
      [0,.5,1].map(f => '<text x="34" y="' + (y(maximum*f)+4) + '" text-anchor="end" fill="currentColor" font-size="10">' + Number((maximum*f).toFixed(1)) + '</text>').join('') + line + points.map(row => {
        const v = row[field], title = '<title>Over ' + row.over + ': ' + Number(v.toFixed(2)) + ' · ' + row.wickets + ' wickets</title>';
        const mark = bars ? '<rect x="' + (x(row)-step*.32) + '" y="' + y(v) + '" width="' + step*.64 + '" height="' + Math.max(1,175-y(v)) + '" fill="#63b5ff">' + title + '</rect>' :
          '<circle cx="' + x(row) + '" cy="' + y(v) + '" r="3" fill="#63b5ff">' + title + '</circle>';
        return mark + (row.wickets ? '<circle cx="' + x(row) + '" cy="' + (y(v)-7) + '" r="3" fill="#ff626f">' + title + '</circle>' : '') +
          (row.over === 1 || row.over % 5 === 0 ? '<text x="' + x(row) + '" y="193" text-anchor="middle" fill="currentColor" font-size="10">' + row.over + '</text>' : '');
      }).join('') + '</svg>';
  };
  cbpGraphs = function (W) {
    if (window.__legacyLive || !W?.m || typeof ar11Model !== 'function') return originalGraphs.apply(this, arguments);
    const innings = ar11Model(W);
    if (!innings.length) return originalGraphs.apply(this, arguments);
    if (UI.matchGraphs?.id !== W.m.id) UI.matchGraphs = {id:W.m.id, innings:'0', section:'balls', batter:'', bowler:''};
    const state = UI.matchGraphs;
    const index = innings[Number(state.innings)] ? Number(state.innings) : 0;
    const inn = innings[index];
    const batters = options([...inn.bat.filter(p => !p.did).map(p => p.name), ...inn.balls.map(b => b.bt)]);
    const bowlers = options([...inn.bowl.map(p => p.name), ...inn.balls.map(b => b.bw)]);
    const batter = batters.some(([key]) => key === state.batter) ? state.batter : '';
    const bowler = bowlers.some(([key]) => key === state.bowler) ? state.bowler : '';
    const pairs = state.section === 'pairs';
    const controls = select('Team / innings','matchGraphInnings',innings.map((i,k) => [String(k),i.name+' · innings '+(k+1)]),String(index)) +
      select('Batter','matchGraphBatter',batters,batter) + (pairs ? '' : select('Bowler','matchGraphBowler',bowlers,bowler));
    const balls = [...inn.balls].filter(b => (!batter || b.bt === batter) && (pairs || !bowler || b.bw === bowler))
      .sort((a,b) => a.over-b.over || a.ball-b.ball);
    const rows = aggregate(balls);
    let body;
    if (pairs) {
      const source = W.sc.scorecard[index];
      const list = source.partnerships ?? source.partnership;
      const filtered = Array.isArray(list) ? list.filter(pair => {
        if (!batter) return true;
        const players = pair.batsmen ?? pair.players ?? pair.pair;
        const names = Array.isArray(players) ? players.map(p => p?.name ?? p) : typeof players === 'string' ? players.split(/\s+(?:&|and)\s+/i) : [];
        return names.includes(batter);
      }) : [];
      body = filtered.length ? shWorldPartnerships({sc:{scorecard:[{...source, partnerships:filtered}]}}) : empty('No published partnership records for this selection.');
    } else if (state.section === 'balls') {
      body = rows.length ? rows.map(row => '<div class="gov"><span>' + row.over + '</span><div class="gch" style="flex-wrap:wrap">' +
        row.balls.map(ball => '<span title="' + esc(ball.over + '.' + ball.ball + ' · ' + ball.bw + ' to ' + ball.bt) + '">' + ar11Chip(ball) + '</span>').join('') +
        '</div><em>' + row.runs + ' R</em></div>').join('') : empty('No deliveries match this selection.');
    } else {
      body = graph(rows,state.section) + (rows.length ? empty('Red markers show wickets. Run Rate uses six legal deliveries in the selection.') : '');
    }
    return '<div class="rp"><div class="gx"><div class="gt" aria-label="Graph sections">' + sections.map(([key,label]) =>
      '<button type="button" class="' + (state.section===key?'on':'') + '" aria-pressed="' + (state.section===key) + '" data-a="matchGraphTab" data-v="' + key + '">' + label + '</button>'
    ).join('') + '</div><div class="cd" style="display:flex;flex-wrap:wrap;gap:8px">' + controls +
      '</div><div class="cd"><h3>' + esc(inn.name) + ' · ' + esc(sections.find(([key]) => key===state.section)?.[1] ?? 'Graphs') +
      '</h3>' + body + '</div></div></div>';
  };
})();


// Keep the latest delivery visible without scrolling the score ribbon.
(() => {
  'use strict';
  window.shRibbon = function (W, raw, current, innings) {
    let label, result, position;
    if (current?.length) {
      const last = current.reduce((latest, ball) => {
        const order = item => Number(item.over) * 100 + Number(item.ball ?? 0);
        return order(ball) >= order(latest) ? ball : latest;
      });
      result = ar9Ball(last);
      if (last.over != null && last.ball != null) position = last.over + '.' + last.ball;
    } else if (typeof window.shTrackBalls === 'function' && Array.isArray(W?.bb?.notes)) {
      const last = window.shTrackBalls(W.bb.notes).at(-1);
      if (last && (!innings || Number(last.inn) === Number(innings))) {
        result = {t:last.t,c:last.c};
        position = last.over + '.' + last.ball;
        label = last.title;
      }
    }
    const description = 'Last ball' + (position ? ' · ' + position : '');
    const chip = result ? '<span class="b ' + esc(result.c) + '"' + (label ? ' title="' + esc(label) + '"' : '') + '>' + esc(result.t) + '</span>' : '';
    return '<div class="ribn"><div class="rs" style="overflow:hidden;gap:8px"><span class="ro">' +
      esc(result ? description : 'Last ball · Awaiting delivery') + '</span>' + chip +
      '</div><button type="button" data-a="cmv" data-v="ovs">Overs ›</button></div>';
  };
})();


// Compact provider Overs tab with balanced player columns and an innings selector.
(() => {
  'use strict';
  const previous = cbpOverTab;
  C.compactOverInnings = value => {
    if (!UI.compactOvers) return;
    UI.compactOvers.innings = value;
    render();
  };
  cbpOverTab = function (W) {
    if (window.__legacyLive || UI.view !== 'wmatch' || !W?.m) return previous.apply(this, arguments);
    const model = ar12Model(W);
    const innings = Object.keys(model).filter(key => Object.keys(model[key]).length);
    if (!innings.length) return previous.apply(this, arguments);
    if (UI.compactOvers?.id !== W.m.id) UI.compactOvers = {id:W.m.id, innings:innings.at(-1)};
    const selected = innings.includes(UI.compactOvers.innings) ? UI.compactOvers.innings : innings.at(-1);
    const options = innings.map(key => {
      const recorded = W.sc?.scorecard?.[Number(key)-1]?.inning || W.m.score?.[Number(key)-1]?.inning;
      const name = recorded ? shInningName(recorded) + ' · Innings ' + key : 'Innings ' + key;
      return '<option value="' + esc(key) + '"' + (key === selected ? ' selected' : '') + '>' + esc(name) + '</option>';
    }).join('');
    const names = (cells, field) => [...new Set(cells.map(ball => ball[field]).filter(Boolean))].map(esc).join('<br>') || '—';
    const groups = Object.values(model[selected]).sort((a,b) => b.o-a.o);
    return '<div class="rp compact-overs"><label>Team / innings <select data-c="compactOverInnings">' + options + '</select></label>' +
      groups.map(group => {
        const chips = group.cells.map(ball => {
          const result = ar9Ball({wicket:ball.w,wide:ball.wd,noball:ball.nb,runs:ball.runs,batRuns:ball.b});
          return '<span class="b ' + esc(result.c) + '">' + esc(result.t) + '</span>';
        }).join('');
        return '<section class="compact-over"><div class="compact-over-meta"><strong>Over ' + (group.o+1) +
          '</strong><strong>' + group.runs + ' runs</strong></div><div class="compact-over-row">' +
          '<div><small>Batters</small><div>' + names(group.cells,'bt') + '</div></div>' +
          '<div class="compact-over-balls" aria-label="Delivery results">' + chips + '</div>' +
          '<div><small>Bowlers</small><div>' + names(group.cells,'bw') + '</div></div></div></section>';
      }).join('') + '</div>';
  };
  const style = document.createElement('style');
  style.textContent = '.compact-overs>label{display:flex;align-items:center;gap:8px;padding:6px 8px}.compact-overs select{width:auto;max-width:75%}.compact-over{margin:4px;padding:6px 8px;border:1px solid #2a4cb0;border-radius:7px;background:#081236}.compact-over-meta{display:flex;justify-content:space-between;gap:6px;margin-bottom:3px}.compact-over-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr) minmax(0,1fr);gap:6px;align-items:center;font-size:12px;overflow-wrap:anywhere}.compact-over-row>div:last-child{text-align:right}.compact-over-row small{color:#aebddc}.compact-over-balls{display:flex;flex-wrap:wrap;justify-content:center;gap:3px}.compact-over-balls .b{min-width:20px;width:auto;height:20px;padding:0 3px;font-size:10px}';
  document.head.appendChild(style);
})();
