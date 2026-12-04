// Handicaps: a list with the number on the right. Find a player by name; tap a player to see their last rounds.
import { core, myPlayer, render as rerender } from '../core.js';
import { teamPlayers } from '../rules.js';
import { esc, attr, sg, plural, title, seg } from '../ui.js';

export function render() {
  const L = core.L, c = core.c, me = myPlayer();
  let h = title('Handicaps', '9-hole handicaps, updated after every complete round');
  if (!L.players.length) return h + '<div class="card empty">No players yet.</div>';
  const sort = core.ui.hcpSort;
  h += `<div class="card tight"><div class="row center" style="margin:0"><input type="search" id="hcpFind" class="w" style="flex:1 1 200px" placeholder="Find a player" aria-label="Find a player" data-input="hcpFind" autocomplete="off"><div style="flex:0 1 260px">${seg('Order', [{ value: 'team', label: 'By team' }, { value: 'name', label: 'A to Z' }], sort, 'hcpSort')}</div></div></div>`;
  const row = p => {
    const d = c.hist[p.id] || [], open = core.ui.hcpOpen.has(p.id), mine = me && me.id === p.id;
    return `<li data-name="${attr(p.name.toLowerCase())}"><button class="li ${mine ? 'me' : ''}" data-act="hcpToggle" data-player="${attr(p.id)}" aria-expanded="${open}"><span class="g"><b>${esc(p.name)}${mine ? '<span class="tag">You</span>' : ''}</b><small>${open ? (d.length ? `Last rounds vs par: ${d.slice(-5).map(sg).join(', ')}` : `No rounds yet. Starting handicap ${p.hcp0}.`) : d.length ? `${plural(d.length, 'round')}${sort === 'name' ? ' · ' + esc((L.teams.find(t => t.id === p.team) || { name: 'No team' }).name) : ''}` : 'No rounds yet'}</small></span><span class="num-r">${c.cur[p.id] ?? '–'}</span></button></li>`;
  };
  const byHcp = (a, b) => (c.cur[a.id] ?? 99) - (c.cur[b.id] ?? 99) || a.name.localeCompare(b.name);
  if (sort === 'name') h += `<div class="card"><ul class="list">${[...L.players].sort((a, b) => a.name.localeCompare(b.name)).map(row).join('')}</ul></div>`;
  else {
    const grp = t => { const ps = teamPlayers(L, t.id).sort(byHcp); if (!ps.length) return ''; return `<div class="card" data-team><h2>${esc(t.name)}</h2><ul class="list">${ps.map(row).join('')}</ul></div>`; };
    h += [...L.teams].sort((a, b) => a.name.localeCompare(b.name)).map(grp).join('') + grp({ id: '', name: 'No team' });
  }
  h += `<p id="hcpNone" class="card empty hide">Nobody by that name.</p>`;
  h += `<div class="card"><details><summary>How handicaps work</summary><div class="small muted"><p>Your handicap is on the 9-hole scale: 90% of your average score against par over your last 5 rounds, rounded to a whole number, from 0 to 18.</p><p>Until you have played a round, your handicap is your starting handicap, set by the Commissioner. Scramble and Alternate Shot weeks do not count towards handicaps. Playoff matches do not either.</p></div></details></div>`;
  return h;
}

export const actions = {
  hcpToggle(d) { const s = core.ui.hcpOpen; s.has(d.player) ? s.delete(d.player) : s.add(d.player); rerender(true); },
  hcpSort(d) { core.ui.hcpSort = d.value; rerender(true); },
};
export const inputs = {
  /** Filter in place so the search box keeps its focus. */
  hcpFind(d, el) {
    const q = el.value.trim().toLowerCase(); let any = false;
    document.querySelectorAll('#view li[data-name]').forEach(li => { const show = !q || li.dataset.name.includes(q); li.classList.toggle('hide', !show); if (show) any = true; });
    document.querySelectorAll('#view [data-team]').forEach(cd => cd.classList.toggle('hide', !cd.querySelector('li[data-name]:not(.hide)')));
    document.getElementById('hcpNone').classList.toggle('hide', any);
  },
};
