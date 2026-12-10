"""
Player similarity scores and progression for Maryland players.

Consumed by build_indexes.py, which writes data/player_similarity.json.

Method
------
Each player-season with at least MIN_MINUTES minutes gets a profile of
rate and style features (per-40 rates, shooting mix, role). Each feature is
turned into a z-score against every qualifying player-season in the dataset,
so profiles compare players across all seasons. Similarity is a weighted
Euclidean distance on those z-scores, mapped to 0-100. Below-average
z-scores are shrunk (BELOW_AVG_WEIGHT) before comparing, so shared strengths
drive the match more than shared weaknesses, and shared strengths are
credited directly (STRENGTH_BONUS), raising the score for players who
excel at the same things.

Limits: there is no class year, height or reliable position in the feed, so
"year" means year at Maryland as seen in this dataset. Players already on the
roster in the first season of data (2014-15) have an unknown starting year and
are left out of the program baseline. Pooling z-scores across seasons ignores
era and pace differences.
"""

import csv
import math
from collections import defaultdict
from pathlib import Path

MIN_MINUTES = 150
TOP_N = 5

# (key, label, weight). Weights are equal except the noisy on/off measure.
FEATURES = [
    ('pts40', 'Points/40', 1.0),
    ('ts_pct', 'True shooting %', 1.0),
    ('three_rate', '3PA rate', 1.0),
    ('ft_rate', 'FT rate', 1.0),
    ('usage40', 'Usage/40', 1.0),
    ('ast40', 'Assists/40', 1.0),
    ('ast_tov', 'Assist/TO', 1.0),
    ('oreb40', 'Off. rebounds/40', 1.0),
    ('dreb40', 'Def. rebounds/40', 1.0),
    ('stl40', 'Steals/40', 1.0),
    ('blk40', 'Blocks/40', 1.0),
    ('pf40', 'Fouls/40', 1.0),
    ('min_share', 'Minutes share', 1.0),
    ('start_rate', 'Start rate', 1.0),
    ('on_off', 'On/off net', 0.5),
]
FEATURE_KEYS = [f[0] for f in FEATURES]

# Below-average z-scores are multiplied by this before comparing, so two
# players who are both strong at something look more alike than two who are
# both weak at it. 1.0 = symmetric; lower = more emphasis on strengths.
BELOW_AVG_WEIGHT = 0.5
# How much shared strengths pull two players together: the squared distance
# is divided by 1 + STRENGTH_BONUS * sum(min(z_a, z_b)^2) over stats where
# both are above average. 0 = no credit.
STRENGTH_BONUS = 0.25
# z-score above which a stat counts as a strength in the "alike" tags.
SHARED_STRENGTH = 0.25
WEIGHTS = {f[0]: f[2] for f in FEATURES}

# Stats tracked for progression (key, label, kind).
PROGRESSION_STATS = [
    ('ppg', 'PPG'), ('rpg', 'RPG'), ('apg', 'APG'), ('mpg', 'MPG'),
    ('pts40', 'Points/40'), ('ts_pct', 'TS%'), ('ast40', 'Assists/40'),
    ('reb40', 'Rebounds/40'), ('min_share', 'Minutes share'),
]



def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def _div(a, b):
    return a / b if b else 0.0


def load_onoff(seasons, slugify):
    """{(player_id, season): on_off_diff} from each season's player_onoff.csv."""
    out = {}
    for season in seasons:
        path = Path(season) / 'player_onoff.csv'
        if not path.exists():
            continue
        with open(path, newline='') as f:
            for row in csv.DictReader(f):
                if not row.get('on_off_diff'):
                    continue
                out[(slugify(row['player_name']), season)] = _num(row['on_off_diff'])
    return out


def season_features(row, team_minutes, onoff):
    m = _num(row['minutes'])
    per40 = lambda k: _div(_num(row[k]) * 40, m)
    fga, fta, tpa = _num(row['fga']), _num(row['fta']), _num(row['tpa'])
    pts, tov = _num(row['points']), _num(row['turnovers'])
    g = _num(row['games'])
    return {
        'pts40': per40('points'),
        'ts_pct': _div(pts, 2 * (fga + 0.44 * fta)) * 100,
        'three_rate': _div(tpa, fga) * 100,
        'ft_rate': _div(fta, fga) * 100,
        'usage40': _div((fga + 0.44 * fta + tov) * 40, m),
        'ast40': per40('assists'),
        'ast_tov': _div(_num(row['assists']), max(tov, 1)),
        'oreb40': per40('offensive_rebounds'),
        'dreb40': per40('defensive_rebounds'),
        'stl40': per40('steals'),
        'blk40': per40('blocks'),
        'pf40': per40('personal_fouls'),
        'min_share': _div(m, team_minutes) * 100,
        'start_rate': _div(_num(row['starts']), g) * 100,
        'on_off': onoff,
        # Not part of the similarity profile; used for progression.
        'reb40': per40('rebounds'),
        'ppg': _div(pts, g),
        'rpg': _div(_num(row['rebounds']), g),
        'apg': _div(_num(row['assists']), g),
        'mpg': _div(m, g),
    }


def _mean_sd(values):
    n = len(values)
    mean = sum(values) / n
    sd = math.sqrt(sum((v - mean) ** 2 for v in values) / n) or 1.0
    return mean, sd


def _emphasize(v):
    """Shrink the below-average side of a z-score so that matching strengths
    (stats above the Maryland average) count more than matching weaknesses."""
    return v if v > 0 else v * BELOW_AVG_WEIGHT


def _gap(za, zb, k):
    return abs(_emphasize(za[k]) - _emphasize(zb[k]))


def _shared_strength(za, zb):
    """Weighted overlap of stats where both players are above average:
    for each, the smaller of the two z-scores, squared."""
    return sum(WEIGHTS[k] * max(0.0, min(za[k], zb[k])) ** 2 for k in FEATURE_KEYS)


def _distance(za, zb):
    """Distance after crediting shared strengths. Two players who are both
    well above average at the same things come out closer than their raw
    gaps alone would put them."""
    d2 = sum(WEIGHTS[k] * _gap(za, zb, k) ** 2 for k in FEATURE_KEYS)
    return math.sqrt(d2 / (1 + STRENGTH_BONUS * _shared_strength(za, zb)))


def _explain(za, zb):
    """Features most alike (shared strengths first) and most different."""
    by_gap = sorted(FEATURE_KEYS, key=lambda k: _gap(za, zb, k))
    shared = [k for k in by_gap
              if za[k] > SHARED_STRENGTH and zb[k] > SHARED_STRENGTH and _gap(za, zb, k) < 0.75]
    alike = (shared + [k for k in by_gap if k not in shared])[:3]
    differ = [k for k in by_gap[::-1][:2] if _gap(za, zb, k) >= 1.0]
    return alike, differ


def _score(d, k):
    return round(100 * math.exp(-(d * d) / k), 1)


def _comps(target_id, target_z, pool, k, exclude_player):
    """pool: list of (key_dict, z). Returns top-N comp dicts."""
    ranked = []
    for meta, z in pool:
        if meta['id'] == exclude_player:
            continue
        ranked.append((_distance(target_z, z), meta, z))
    ranked.sort(key=lambda t: t[0])
    out = []
    for d, meta, z in ranked[:TOP_N]:
        alike, differ = _explain(target_z, z)
        out.append({**meta, 'score': _score(d, k), 'alike': alike, 'differ': differ})
    return out


def build(career_rows, seasons, slugify, current_season=None):
    # Team minutes per season ~= total player minutes / 5.
    team_minutes = defaultdict(float)
    for r in career_rows:
        team_minutes[r['season']] += _num(r['minutes']) / 5

    onoff = load_onoff(seasons, slugify)
    first_season = seasons[0] if seasons else None

    # Year at Maryland (all seasons in data, qualifying or not).
    by_player = defaultdict(list)
    for r in career_rows:
        by_player[r['player_id']].append(r)
    names = {}
    year_of = {}
    year_known = {}
    for pid, rows in by_player.items():
        rows.sort(key=lambda r: r['season'])
        names[pid] = rows[0]['player_name']
        year_known[pid] = rows[0]['season'] != first_season
        for i, r in enumerate(rows, 1):
            year_of[(pid, r['season'])] = i

    # Raw features for qualifying seasons.
    raw = {}
    for r in career_rows:
        if _num(r['minutes']) < MIN_MINUTES:
            continue
        key = (r['player_id'], r['season'])
        raw[key] = season_features(r, team_minutes[r['season']], onoff.get(key, 0.0))
        raw[key]['minutes'] = _num(r['minutes'])

    # The on/off measure is missing for some seasons; treat missing as average.
    stats = {}
    for k in FEATURE_KEYS:
        vals = [f[k] for f in raw.values()]
        stats[k] = _mean_sd(vals)
    z = {key: {k: round((f[k] - stats[k][0]) / stats[k][1], 3) for k in FEATURE_KEYS}
         for key, f in raw.items()}

    # Score scale: median nearest-neighbor distance maps to ~80.
    nn = []
    for key, zk in z.items():
        ds = [_distance(zk, zo) for ok, zo in z.items() if ok[0] != key[0]]
        if ds:
            nn.append(min(ds))
    nn.sort()
    median_nn = nn[len(nn) // 2] if nn else 1.0
    k = median_nn ** 2 / -math.log(0.8)

    # ---- Season comps ----
    season_pool = [({'id': pid, 'name': names[pid], 'season': s, 'year': year_of[(pid, s)]}, zk)
                   for (pid, s), zk in z.items()]
    seasons_out = {}
    for (pid, s), zk in z.items():
        seasons_out[f'{pid}|{s}'] = {
            'year': year_of[(pid, s)],
            'minutes': raw[(pid, s)]['minutes'],
            'z': zk,
            'comps': _comps(pid, zk, season_pool, k, pid),
        }

    # ---- Career comps (minutes-weighted average z) ----
    career_z = {}
    for pid in by_player:
        keys = [(pid, r['season']) for r in by_player[pid] if (pid, r['season']) in z]
        if not keys:
            continue
        tot = sum(raw[key]['minutes'] for key in keys)
        career_z[pid] = {f: round(sum(z[key][f] * raw[key]['minutes'] for key in keys) / tot, 3)
                         for f in FEATURE_KEYS}
    career_pool = [({'id': pid, 'name': names[pid]}, zc) for pid, zc in career_z.items()]

    # ---- Progression ----
    prog_raw = {}  # pid -> list of season dicts with stats
    for pid, rows in by_player.items():
        entries = []
        for r in rows:
            key = (pid, r['season'])
            if key not in raw:
                continue
            f = raw[key]
            entries.append({
                'season': r['season'],
                'year': year_of[key],
                'in_progress': r['season'] == current_season,
                **{st: round(f[st], 2) for st, _ in PROGRESSION_STATS},
            })
        prog_raw[pid] = entries

    # Program baseline: average change from year N to N+1, among players with
    # a known starting year and consecutive qualifying seasons.
    deltas_by_step = defaultdict(lambda: defaultdict(list))
    values_by_year = defaultdict(lambda: defaultdict(list))
    for pid, entries in prog_raw.items():
        if not year_known[pid]:
            continue
        for e in entries:
            if not e['in_progress']:
                for st, _ in PROGRESSION_STATS:
                    values_by_year[e['year']][st].append(e[st])
        for a, b in zip(entries, entries[1:]):
            if b['year'] != a['year'] + 1 or b['in_progress']:
                continue
            for st, _ in PROGRESSION_STATS:
                deltas_by_step[f"{a['year']}->{b['year']}"][st].append(b[st] - a[st])

    baseline = {}
    for step, d in sorted(deltas_by_step.items()):
        n = len(next(iter(d.values())))
        if n < 3:
            continue
        baseline[step] = {'n': n, **{st: round(sum(v) / len(v), 2) for st, v in d.items()}}

    # Typical range (25th-75th percentile) by year, for chart bands.
    def pct(vals, p):
        vals = sorted(vals)
        i = (len(vals) - 1) * p
        lo, hi = math.floor(i), math.ceil(i)
        return vals[lo] + (vals[hi] - vals[lo]) * (i - lo)
    year_bands = {}
    for year, d in sorted(values_by_year.items()):
        n = len(d['ppg'])
        if n < 4:
            continue
        year_bands[year] = {'n': n, **{st: [round(pct(v, .25), 2), round(pct(v, .5), 2),
                                            round(pct(v, .75), 2)] for st, v in d.items()}}

    # Leaps: change in composite z (sum of minutes-weighted improvements in
    # the progression stats), consecutive seasons only.
    prog_stats = {st: _mean_sd([e[st] for es in prog_raw.values() for e in es])
                  for st, _ in PROGRESSION_STATS}
    leap_stats = ['ppg', 'rpg', 'apg', 'mpg', 'ts_pct', 'min_share']
    leaps = []
    careers_out = {}
    for pid, entries in prog_raw.items():
        progression = []
        for i, e in enumerate(entries):
            item = {'season': e['season'], 'year': e['year'], 'in_progress': e['in_progress'],
                    'stats': {st: e[st] for st, _ in PROGRESSION_STATS}}
            if i > 0 and entries[i - 1]['year'] == e['year'] - 1:
                prev = entries[i - 1]
                item['deltas'] = {st: round(e[st] - prev[st], 2) for st, _ in PROGRESSION_STATS}
                step = f"{prev['year']}->{e['year']}"
                if year_known[pid] and step in baseline:
                    item['vs_baseline'] = {st: round(item['deltas'][st] - baseline[step][st], 2)
                                           for st, _ in PROGRESSION_STATS}
                if not e['in_progress']:
                    gain = sum((e[st] - prev[st]) / prog_stats[st][1] for st in leap_stats)
                    leaps.append({'id': pid, 'name': names[pid], 'from': prev['season'],
                                  'to': e['season'], 'year': e['year'],
                                  'year_known': year_known[pid], 'gain': round(gain, 2),
                                  'ppg': [prev['ppg'], e['ppg']],
                                  'rpg': [prev['rpg'], e['rpg']],
                                  'apg': [prev['apg'], e['apg']],
                                  'mpg': [prev['mpg'], e['mpg']]})
            progression.append(item)

        same_year = {}
        for e in entries:
            y = e['year']
            pool = [(m, zk) for m, zk in season_pool if m['year'] == y and year_known[m['id']]]
            if year_known[pid] and len(pool) > TOP_N:
                same_year[e['season']] = _comps(pid, z[(pid, e['season'])], pool, k, pid)

        careers_out[pid] = {
            'name': names[pid],
            'year_known': year_known[pid],
            'z': career_z.get(pid),
            'comps': _comps(pid, career_z[pid], career_pool, k, pid) if pid in career_z else [],
            'same_year_comps': same_year,
            'progression': progression,
        }

    leaps.sort(key=lambda l: -l['gain'])

    return {
        'method': {
            'min_minutes': MIN_MINUTES,
            'score': '100 * exp(-d^2 / k); median nearest-neighbor distance scores 80',
            'k': round(k, 3),
            'qualifying_seasons': len(z),
        },
        'features': [{'key': key, 'label': label, 'weight': w} for key, label, w in FEATURES],
        'progression_stats': [{'key': key, 'label': label} for key, label in PROGRESSION_STATS],
        'seasons': seasons_out,
        'careers': careers_out,
        'baseline': baseline,
        'year_bands': year_bands,
        'biggest_leaps': leaps[:15],
    }
