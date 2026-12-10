# UMDWBB-DATA

This repository includes data from Maryland Women's Basketball games from the 2014-15 season through the 2026-27 season. The data comes from the official university site (see [an example game](https://umterps.com/sports/womens-basketball/stats/2019-20/iowa/boxscore/11719)) and is not changed. A Python scraper for the data is included.

## Game Data Browser

A web interface is included to browse and analyze game data.

### View Online

The browser is available at:
`https://thescoop.org/umdwbb-data/` (GitHub Pages, deployed from the repo root)

### Setup GitHub Pages

To enable GitHub Pages for this repository:

1. Go to repository Settings
2. Navigate to "Pages" in the left sidebar
3. Under "Build and deployment":
   - Source: Deploy from a branch
   - Branch: Select your branch (e.g., `main` or the current branch)
   - Folder: / (root)
4. Click Save
5. Wait a few minutes for deployment
6. Visit the provided URL

### Local Usage

To use locally:

1. Open `index.html` in a web browser
2. Select a season from the grid
3. Choose a game to view detailed statistics
4. Use filters to explore plays and player statistics
5. Click on player names to see individual performance details

### Features

- Current-season dashboard on the home page: record, scoring averages, team
  leaders, latest and biggest result, active streaks, and best/most-used lineup
- Browse games by season (2014-15 through 2026-27)
- Every table is sortable (click a column header) and larger tables include an
  instant text-search box
- Filter plays by team, play type, action, and player
- Filter player statistics by points, rebounds, and assists
- Detailed player drill-down views with play-by-play
- Responsive design styled with Maryland state colors (red, gold, black)

**Game analysis** (every game, all seasons):

- **Play Totals** — made and missed layups and logged substitution plays for
  each team and the whole game (each substitution play counts once, including
  plays with multiple player changes)
- **Game Flow** — scoring-margin "worm" chart with lead changes, ties, time
  with lead, points in paint / fast break / bench comparisons, and scoring runs
- **Rotation** — per-player floor-time chart reconstructed from substitution
  events, with stint plus-minus, starters, foul markers, and five-player
  lineup plus-minus tables (each game badged verified/estimated against the
  box score)
- **Fouls** — foul timeline with bonus (penalty) shading, team fouls by
  period, and foul-trouble callouts
- **Four Factors** — Dean Oliver's eFG% / turnover% / offensive rebound% /
  FT rate plus per-100-possession efficiency for both teams (in Team Stats),
  and a Maryland-margin row in the period scoring table

**Season analysis tabs**:

- **Team Totals** — full team stats plus a four factors &amp; pace table
  (Maryland vs all opponents, possessions estimated from shot/turnover data)
- **Periods** — average scoring and margin by quarter/half (are the Terps a
  3rd-quarter team?), period win/loss records, and how winning each period
  translates to game wins
- **Free Throws** — trip conversion, front-end makes, clutch FT%, FT% by period
- **Fouls** — foul timing distribution, per-player foul load, penalty pressure
- **Streaks & Runs** — longest make/miss streaks (cross-game), hot-hand study,
  biggest runs, comeback wins
- **Lineups** — most-used five-player units and player on/off impact

**Cross-season pages**:

- `players.html` — career pages for every Maryland player in the dataset, with:
  - **Most Similar Terps** — the five closest statistical comps for a whole
    career or a single season (optionally only players in the same year at
    Maryland), with the stats that match and differ, and a profile chart
  - **Progression** — small multiples by year at Maryland against the typical
    Maryland range for that year, plus year-over-year changes compared with
    the program's average change at that step
  - **Biggest Single-Season Leaps** on the directory page
- `opponents.html` — all-time head-to-head records with full series logs
- `records.html` — single-game, career, and team records & milestones
- `officials.html` — officiating crew tendencies (descriptive only)

## Data Pipeline

`pipeline.py` runs the whole pipeline for a season (the daily GitHub Actions
workflow runs it for the current season after scraping):

```bash
python pipeline.py                          # current season
python pipeline.py --season 2024-25         # specific season
python pipeline.py --all-seasons --rebuild  # full backfill (after schema changes)
```

Steps: `game_parser.py` (core CSVs, enriched with running scores, rebound
splits, fouls, efficiency/usage, starter flags) → `context_parser.py` (team
game/period context) → `enrich_pbp.py` (fouls, free throw trips, runs,
streaks, heat checks) → `lineup_engine.py` (stints, lineups, on/off,
validation) → assist chain → season totals → `build_indexes.py` (cross-season
files in `data/`).

Player similarity (`player_similarity.py`, run by `build_indexes.py` and
written to `data/player_similarity.json`): every player-season with 150+
minutes gets 15 rate and style features (per-40 scoring, rebounding,
assists, steals, blocks and fouls; true shooting; 3PA and FT rates; usage;
assist/turnover; share of team minutes; start rate; on/off net at half
weight). Each is a z-score against all qualifying Maryland player-seasons;
similarity is weighted Euclidean distance mapped to 0-100, scaled so the
median nearest match scores 80. Shared strengths count for more: gaps on the
below-average side are halved (`BELOW_AVG_WEIGHT`), and the distance is
divided by 1 + 0.25 × the sum of squared shared above-average z-scores
(`STRENGTH_BONUS`). Weights are in `FEATURES`. Limits: no
height, class year or reliable position in the feed, so "year" is the
player's season count in this dataset; players already on the 2014-15
roster have an unknown start year and are left out of the typical-range
baselines; z-scores pool all seasons and ignore era and pace.

Known data limits: the feed has no shot coordinates (no shot charts), no
shooting/offensive foul typing, and no 1-and-1 marker (free throw trips are
grouped heuristically). Lineup reconstruction is validated against box-score
minutes per game; seasons with sparse substitution logging (notably 2018-19)
are flagged as estimated in the UI.

## Team Season Totals Generator

A Python script that generates comprehensive team season statistics by aggregating data from all games in a given season.

### Usage

```bash
# Display season totals in console
python generate_team_season_totals.py SEASON

# Save to CSV file
python generate_team_season_totals.py SEASON --output FILENAME.csv

# Skip console display and only save to CSV
python generate_team_season_totals.py SEASON --output FILENAME.csv --no-display
```

### Examples

```bash
# View 2024-25 season stats in console
python generate_team_season_totals.py 2024-25

# Generate CSV for 2024-25 season
python generate_team_season_totals.py 2024-25 --output team_stats.csv

# Generate CSV for 2023-24 season in the season directory
python generate_team_season_totals.py 2023-24 --output 2023-24/team_season_totals.csv
```

### Statistics Included

**Basic Team Stats:**
- Games played, wins, losses, win percentage
- Total and per-game averages: points, rebounds, assists, steals, blocks, turnovers, fouls
- Shooting totals and percentages: FG%, 3P%, FT%

**Advanced Team Stats:**
- Effective Field Goal % (eFG%)
- True Shooting % (TS%)
- Free Throw Rate (FTR)
- Assist-to-Turnover Ratio
- Offensive Rating (points scored per game)
- Defensive Rating (points allowed per game)
- Net Rating (offensive - defensive rating)

### Output Format

The script provides two output formats:

1. **Console Display**: Formatted tables showing team stats sorted by wins
2. **CSV File**: Detailed statistics in spreadsheet format for further analysis

The CSV includes all statistics with the following columns:
- `team`, `games`, `wins`, `losses`, `win_pct`
- `total_points`, `ppg`, `points_allowed`, `off_rating`, `def_rating`, `net_rating`
- `fg_made`, `fg_attempted`, `fg_pct`, `three_made`, `three_attempted`, `three_pt_pct`
- `ft_made`, `ft_attempted`, `ft_pct`, `efg_pct`, `ts_pct`, `ft_rate`
- `total_rebounds`, `rpg`, `total_assists`, `apg`, `ast_to_ratio`
- `total_steals`, `spg`, `total_blocks`, `bpg`, `total_turnovers`, `tpg`, `total_fouls`, `fpg`
