// Players page: roster directory (no ?id=) or a single career page (?id=slug).
// Data: data/players_index.json + data/career_stats.csv

async function initPlayersPage() {
    const container = document.getElementById('player-page');
    const params = new URLSearchParams(window.location.search);
    const playerId = params.get('id');

    const [index, careerRows, similarity] = await Promise.all([
        loadPlayersIndex(),
        loadCSV('data', 'career_stats.csv'),
        loadJSON('data/player_similarity.json').catch(() => null)
    ]);

    if (playerId) {
        renderCareerPage(container, index, careerRows, playerId);
        if (similarity) renderSimilarity(container, similarity, playerId);
    } else {
        renderDirectory(container, index, careerRows);
        if (similarity) renderLeaps(container, similarity);
    }
}

function renderDirectory(container, index, careerRows) {
    const totalsById = new Map();
    careerRows.forEach(row => {
        const t = totalsById.get(row.player_id) || { points: 0, games: 0, seasons: [] };
        t.points += parseInt(row.points) || 0;
        t.games += parseInt(row.games) || 0;
        t.seasons.push(row.season);
        totalsById.set(row.player_id, t);
    });

    const players = [...index.byId.values()]
        .map(p => ({ ...p, totals: totalsById.get(p.id) || { points: 0, games: 0, seasons: [] } }))
        .sort((a, b) => b.totals.points - a.totals.points);

    container.innerHTML = `
        <h2>All Maryland Players (2014-15 → 2026-27)</h2>
        <p class="section-note">Every player to appear in a box score in the dataset, ranked by career points. Click through for full career pages.</p>
        <div style="overflow-x:auto;">
        <table>
            <thead><tr><th>#</th><th>Player</th><th>Seasons</th><th>Games</th><th>Career Points</th></tr></thead>
            <tbody>${players.map((p, i) => `
                <tr>
                    <td>${i + 1}</td>
                    <td><a class="player-link" href="players.html?id=${p.id}"><strong>${escapeHtml(p.name)}</strong></a></td>
                    <td>${p.totals.seasons.length ? `${p.totals.seasons[0]} – ${p.totals.seasons[p.totals.seasons.length - 1]}` : '—'}</td>
                    <td>${p.totals.games}</td>
                    <td><strong>${p.totals.points}</strong></td>
                </tr>`).join('')}
            </tbody>
        </table>
        </div>
    `;

    enhanceTables(container);
}

function renderCareerPage(container, index, careerRows, playerId) {
    const player = index.byId.get(playerId);
    const seasons = careerRows.filter(r => r.player_id === playerId);
    if (!player || seasons.length === 0) {
        container.innerHTML = `<h2>Player not found</h2><p><a href="players.html">← All players</a></p>`;
        return;
    }

    const num = v => parseInt(v) || 0;
    const totals = {};
    ['games', 'starts', 'minutes', 'points', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta',
     'rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'personal_fouls',
     'double_doubles', 'triple_doubles'].forEach(k => {
        totals[k] = seasons.reduce((sum, r) => sum + num(r[k]), 0);
    });
    const careerHigh = Math.max(...seasons.map(r => num(r.high_points)));
    const ppgBySeason = seasons.map(r => num(r.games) ? num(r.points) / num(r.games) : 0);

    const pctOf = (made, att) => att > 0 ? (made / att * 100).toFixed(1) + '%' : '—';
    const perGame = (total, games) => games > 0 ? (total / games).toFixed(1) : '—';

    const seasonRow = (r, isTotal = false) => {
        const g = num(r.games);
        return `
            <tr class="${isTotal ? 'career-total-row' : ''}">
                <td><strong>${isTotal ? 'Career' : r.season}</strong></td>
                <td>${g}</td>
                <td>${num(r.starts)}</td>
                <td>${perGame(num(r.minutes), g)}</td>
                <td><strong>${perGame(num(r.points), g)}</strong></td>
                <td>${perGame(num(r.rebounds), g)}</td>
                <td>${perGame(num(r.assists), g)}</td>
                <td>${perGame(num(r.steals), g)}</td>
                <td>${perGame(num(r.blocks), g)}</td>
                <td>${pctOf(num(r.fgm), num(r.fga))}</td>
                <td>${pctOf(num(r.tpm), num(r.tpa))}</td>
                <td>${pctOf(num(r.ftm), num(r.fta))}</td>
                <td>${num(r.points)}</td>
            </tr>`;
    };

    const numbers = [...new Set(player.seasons.map(s => `#${s.number}`))].join(', ');
    const positions = [...new Set(player.seasons.map(s => s.position).filter(Boolean))].join('/');

    container.innerHTML = `
        <p><a href="players.html">← All players</a></p>
        <h2>${escapeHtml(player.name)}</h2>
        <p class="section-note">${numbers}${positions ? ' · ' + positions : ''} ·
        ${seasons[0].season} – ${seasons[seasons.length - 1].season}</p>

        <div class="stat-strip">
            <div class="stat-chip"><span class="stat-chip-value">${totals.points}</span> career points</div>
            <div class="stat-chip"><span class="stat-chip-value">${totals.rebounds}</span> rebounds</div>
            <div class="stat-chip"><span class="stat-chip-value">${totals.assists}</span> assists</div>
            <div class="stat-chip"><span class="stat-chip-value">${careerHigh}</span> career high</div>
            <div class="stat-chip"><span class="stat-chip-value">${totals.double_doubles}</span> double-doubles</div>
            ${totals.triple_doubles > 0 ? `<div class="stat-chip"><span class="stat-chip-value">${totals.triple_doubles}</span> triple-doubles</div>` : ''}
            <div class="stat-chip"><span class="stat-chip-value">${Charts.sparkline(ppgBySeason)}</span> PPG trend</div>
        </div>

        <h3>Season by Season</h3>
        <div style="overflow-x:auto;">
        <table>
            <thead><tr>
                <th>Season</th><th>GP</th><th>GS</th><th>MPG</th><th>PPG</th><th>RPG</th><th>APG</th>
                <th>SPG</th><th>BPG</th><th>FG%</th><th>3P%</th><th>FT%</th><th>Pts</th>
            </tr></thead>
            <tbody>
                ${seasons.map(r => seasonRow(r)).join('')}
                ${seasons.length > 1 ? seasonRow(totals, true) : ''}
            </tbody>
        </table>
        </div>

        <div id="similarity-section"></div>
        <div id="progression-section"></div>

        <h3 style="margin-top:1.5rem;">Explore</h3>
        <p>See per-game stats and play-by-play in the
        <a href="index.html">season browser</a> for any of ${escapeHtml(player.name)}'s seasons:
        ${seasons.map(r => `<strong>${r.season}</strong>`).join(', ')}.</p>
    `;

    enhanceTables(container);
}

// --- Similarity & progression (data/player_similarity.json) ---------------

const SIM_CLOSE = 60;  // below this, a comp is a loose match

function featureLabels(sim) {
    return Object.fromEntries(sim.features.map(f => [f.key, f.label]));
}

function renderSimilarity(container, sim, playerId) {
    const career = sim.careers[playerId];
    const simEl = container.querySelector('#similarity-section');
    const progEl = container.querySelector('#progression-section');
    if (!career || !simEl) return;

    if (!career.comps.length) {
        simEl.innerHTML = `
            <h3 style="margin-top:1.5rem;">Most Similar Terps</h3>
            <p class="section-note">No season with at least ${sim.method.min_minutes} minutes, so there's not enough data to compare this player.</p>`;
        return;
    }

    const labels = featureLabels(sim);
    const seasonKeys = career.progression.map(p => p.season);
    const options = [`<option value="career">Whole career (minutes-weighted)</option>`]
        .concat(seasonKeys.map(s => `<option value="${s}">${s} season</option>`));

    simEl.innerHTML = `
        <h3 style="margin-top:1.5rem;">Most Similar Terps</h3>
        <p class="section-note">Statistical profile compared with every Maryland player-season since 2014-15
        (${sim.method.qualifying_seasons} seasons with ${sim.method.min_minutes}+ minutes). Based on per-40 rates,
        shooting mix and role, not height or position. Shared strengths (stats where both players are above the
        Maryland average) count for more than shared weaknesses. 100 = identical profile; about 80 is a typical close match.</p>
        <div class="sim-controls">
            <label>Compare <select id="sim-scope">${options.join('')}</select></label>
            <label id="sim-sameyear-wrap" style="display:none;"><input type="checkbox" id="sim-sameyear">
                Only players in the same year at Maryland</label>
        </div>
        <div class="sim-layout">
            <div id="sim-list"></div>
            <div><div class="chart-frame" id="sim-profile"></div>
            <p class="section-note">Bars: how far this player is above or below the Maryland average on each stat,
            in standard deviations. Click a comp to overlay their profile.</p></div>
        </div>`;

    const scopeSel = simEl.querySelector('#sim-scope');
    const sameYear = simEl.querySelector('#sim-sameyear');
    const sameYearWrap = simEl.querySelector('#sim-sameyear-wrap');
    let selectedComp = 0;

    const zFor = comp => comp.season
        ? sim.seasons[`${comp.id}|${comp.season}`].z
        : sim.careers[comp.id].z;

    const draw = () => {
        const scope = scopeSel.value;
        const hasSameYear = scope !== 'career' && career.same_year_comps[scope];
        sameYearWrap.style.display = hasSameYear ? '' : 'none';
        let comps, z, yearNote = '';
        if (scope === 'career') {
            comps = career.comps; z = career.z;
        } else {
            const entry = sim.seasons[`${playerId}|${scope}`];
            z = entry.z;
            comps = hasSameYear && sameYear.checked ? career.same_year_comps[scope] : entry.comps;
            yearNote = `Year ${entry.year} at Maryland`;
        }
        selectedComp = Math.min(selectedComp, comps.length - 1);

        const tag = (k, cls) => `<span class="sim-tag ${cls}">${escapeHtml(labels[k])}</span>`;
        const loose = comps[0].score < SIM_CLOSE;
        simEl.querySelector('#sim-list').innerHTML = `
            ${yearNote ? `<p class="section-note" style="margin-bottom:0.5rem;">${yearNote}</p>` : ''}
            ${loose ? `<p class="sim-note">No close match: this profile is unusual for Maryland.</p>` : ''}
            <ol class="sim-list">${comps.map((c, i) => `
                <li class="sim-item${i === selectedComp ? ' selected' : ''}" data-i="${i}" tabindex="0">
                    <div class="sim-head">
                        <a class="player-link" href="players.html?id=${c.id}"><strong>${escapeHtml(c.name)}</strong></a>
                        ${c.season ? `<span class="sim-season">${c.season}${c.year ? ` · yr ${c.year}` : ''}</span>` : ''}
                        <span class="sim-score">${c.score.toFixed(0)}</span>
                    </div>
                    <div class="sim-bar"><div style="width:${c.score}%"></div></div>
                    <div class="sim-tags">${c.alike.map(k => tag(k, 'alike')).join('')}${c.differ.map(k => tag(k, 'differ')).join('')}</div>
                </li>`).join('')}
            </ol>
            <p class="section-note"><span class="sim-tag alike">alike</span> shared strengths first, then closest stats ·
            <span class="sim-tag differ">differs</span> biggest gaps</p>`;

        const comp = comps[selectedComp];
        const compZ = zFor(comp);
        const compName = comp.season ? `${comp.name} ${comp.season}` : comp.name;
        Charts.profileBars(simEl.querySelector('#sim-profile'),
            sim.features.map(f => ({ label: f.label, z: z[f.key], compZ: compZ[f.key] })), compName);

        simEl.querySelectorAll('.sim-item').forEach(li => {
            const pick = e => {
                if (e.target.closest('a')) return;
                selectedComp = parseInt(li.dataset.i);
                draw();
            };
            li.addEventListener('click', pick);
            li.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } });
        });
    };
    scopeSel.addEventListener('change', () => { selectedComp = 0; draw(); });
    sameYear.addEventListener('change', () => { selectedComp = 0; draw(); });
    draw();

    renderProgression(progEl, sim, career);
}

function renderProgression(el, sim, career) {
    const prog = career.progression;
    if (!el) return;
    if (prog.length < 2) {
        el.innerHTML = `<h3 style="margin-top:1.5rem;">Progression</h3>
            <p class="section-note">Progression needs two or more seasons with ${sim.method.min_minutes}+ minutes.</p>`;
        return;
    }
    const charts = [
        { key: 'ppg', label: 'Points per game' },
        { key: 'rpg', label: 'Rebounds per game' },
        { key: 'apg', label: 'Assists per game' },
        { key: 'mpg', label: 'Minutes per game' },
        { key: 'ts_pct', label: 'True shooting %' },
        { key: 'pts40', label: 'Points per 40 min' },
    ];
    const statLabel = Object.fromEntries(sim.progression_stats.map(s => [s.key, s.label]));
    const showBand = career.year_known;
    const fmt = v => (v >= 0 ? '+' : '') + v.toFixed(1);

    el.innerHTML = `
        <h3 style="margin-top:1.5rem;">Progression</h3>
        <p class="section-note">X-axis is year at Maryland in this dataset (transfers start at year 1).
        ${showBand
            ? 'Gray band: the middle half of Maryland players in that year (25th–75th percentile); dashed line is the median.'
            : 'This player was already on the roster in 2014-15, the first season of data, so their true year is unknown and the typical-range band is hidden.'}
        An open dot is a season in progress.</p>
        <div class="prog-grid">${charts.map(c => `<div class="chart-frame prog-cell" data-key="${c.key}"></div>`).join('')}</div>
        <h4 style="margin-top:1.25rem;">Year-over-year change</h4>
        <div style="overflow-x:auto;">
        <table>
            <thead><tr><th>Season</th><th>Year</th>
                ${['ppg', 'rpg', 'apg', 'mpg', 'ts_pct'].map(k => `<th>${statLabel[k]}</th>`).join('')}
            </tr></thead>
            <tbody>${prog.map(p => `
                <tr><td>${p.season}${p.in_progress ? ' *' : ''}</td><td>${p.year}</td>
                ${['ppg', 'rpg', 'apg', 'mpg', 'ts_pct'].map(k => {
                    if (!p.deltas) return `<td>${p.stats[k].toFixed(1)}</td>`;
                    const vb = p.vs_baseline ? p.vs_baseline[k] : null;
                    return `<td>${p.stats[k].toFixed(1)} <span class="delta">(${fmt(p.deltas[k])})</span>` +
                        (vb != null ? `<br><span class="delta vs">${fmt(vb)} vs typical</span>` : '') + `</td>`;
                }).join('')}</tr>`).join('')}
            </tbody>
        </table>
        </div>
        <p class="section-note">In parentheses: change from the previous season. "vs typical" compares that change with the
        average Maryland player's change at the same step (e.g. year 1→2). * season in progress.</p>`;

    el.querySelectorAll('.prog-cell').forEach(cell => {
        const key = cell.dataset.key;
        const band = showBand ? Object.fromEntries(
            Object.entries(sim.year_bands).map(([y, b]) => [y, b[key]])) : null;
        Charts.progressionChart(cell, {
            label: charts.find(c => c.key === key).label,
            points: prog.map(p => ({ year: p.year, season: p.season, value: p.stats[key], inProgress: p.in_progress })),
            band,
            format: v => v.toFixed(key === 'ts_pct' ? 0 : 1),
            zeroBase: key !== 'ts_pct',
        });
    });
}

function renderLeaps(container, sim) {
    const section = document.createElement('div');
    section.innerHTML = `
        <h2 style="margin-top:2rem;">Biggest Single-Season Leaps</h2>
        <p class="section-note">Largest year-over-year gains, combining points, rebounds, assists, minutes, true shooting
        and share of team minutes (each scaled so they count equally). Consecutive seasons with ${sim.method.min_minutes}+ minutes only.</p>
        <div style="overflow-x:auto;">
        <table>
            <thead><tr><th>#</th><th>Player</th><th>Seasons</th><th>PPG</th><th>RPG</th><th>APG</th><th>MPG</th><th>Leap score</th></tr></thead>
            <tbody>${sim.biggest_leaps.map((l, i) => `
                <tr><td>${i + 1}</td>
                <td><a class="player-link" href="players.html?id=${l.id}"><strong>${escapeHtml(l.name)}</strong></a></td>
                <td>${l.from} → ${l.to}</td>
                ${['ppg', 'rpg', 'apg', 'mpg'].map(k => `<td>${l[k][0].toFixed(1)} → <strong>${l[k][1].toFixed(1)}</strong></td>`).join('')}
                <td>${l.gain.toFixed(1)}</td></tr>`).join('')}
            </tbody>
        </table>
        </div>`;
    container.appendChild(section);
    enhanceTables(section);
}

document.addEventListener('DOMContentLoaded', initPlayersPage);
