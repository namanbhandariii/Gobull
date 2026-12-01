"""NSE equity instrument directory, sourced from the exchange's published EQUITY_L.csv.

A directory entry establishes a listing, NOT a quote or a tradable Yahoo feed.
Only explicit sync/import changes the cached master. Failed imports preserve the old list.
"""
from __future__ import annotations

import csv
import io
import os
import re
import time
from pathlib import Path

SOURCE_URL = 'https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv'
SYMBOL_PATTERN = re.compile(r'^[A-Z0-9][A-Z0-9&_.-]{0,29}$')
MIN_ROWS = 1000  # protect against HTML challenge pages, partial downloads and wrong CSVs


def _connection():
    from . import storage
    return storage.conn()


def initialize():
    with _connection() as db:
        db.executescript('''
          CREATE TABLE IF NOT EXISTS nse_equity_master (
            symbol TEXT NOT NULL,
            series TEXT NOT NULL,
            company TEXT NOT NULL,
            isin TEXT,
            listing_date TEXT,
            market_lot INTEGER NOT NULL DEFAULT 1,
            imported_at INTEGER NOT NULL,
            PRIMARY KEY (symbol, series)
          );
          CREATE INDEX IF NOT EXISTS idx_nse_equity_symbol ON nse_equity_master(symbol);
          CREATE TABLE IF NOT EXISTS nse_equity_imports (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            imported_at INTEGER NOT NULL,
            count INTEGER NOT NULL,
            source TEXT NOT NULL
          );
        ''')


def parse_csv(payload: bytes | str, *, allow_small=False):
    if isinstance(payload, bytes):
        if len(payload) > 8_000_000:
            raise ValueError('The NSE CSV is unexpectedly large')
        text = payload.decode('utf-8-sig', errors='replace')
    else:
        text = payload.lstrip('\ufeff')
    if len(text) > 8_000_000:
        raise ValueError('The NSE CSV is unexpectedly large')
    reader = csv.DictReader(io.StringIO(text))
    columns = {str(c).strip().upper(): c for c in (reader.fieldnames or [])}
    if not {'SYMBOL', 'NAME OF COMPANY', 'SERIES', 'ISIN NUMBER'}.issubset(columns):
        raise ValueError('Not a valid official NSE EQUITY_L.csv: missing required columns')
    def val(row, key):
        return str(row.get(columns.get(key, ''), '') or '').strip()
    parsed = {}
    for row in reader:
        sym = val(row, 'SYMBOL').upper()
        series = val(row, 'SERIES').upper()
        company = val(row, 'NAME OF COMPANY')
        isin = val(row, 'ISIN NUMBER').upper()
        if not SYMBOL_PATTERN.fullmatch(sym) or not re.fullmatch(r'[A-Z0-9]{2,4}', series):
            continue
        if not company or len(company) > 250 or not re.fullmatch(r'IN[A-Z0-9]{10}', isin):
            continue
        try: lot = max(1, int(float(val(row, 'MARKET LOT') or '1')))
        except (ValueError, TypeError): lot = 1
        parsed[(sym, series)] = (sym, series, company, isin, val(row, 'DATE OF LISTING'), lot)
    if len(parsed) < (1 if allow_small else MIN_ROWS):
        raise ValueError(f'NSE master validation rejected {len(parsed)} rows; expected at least {MIN_ROWS}. Previous directory preserved.')
    return list(parsed.values())


_SYMBOL_CACHE: dict[str, dict | None] = {}
_CACHE_MAX = 1000


def import_csv(payload: bytes | str, source='official NSE EQUITY_L.csv', *, allow_small=False):
    entries = parse_csv(payload, allow_small=allow_small)
    initialize()
    stamp = int(time.time())
    with _connection() as db:
        try:
            db.execute('BEGIN IMMEDIATE')
            db.execute('DELETE FROM nse_equity_master')
            db.executemany('''INSERT INTO nse_equity_master
              (symbol,series,company,isin,listing_date,market_lot,imported_at)
              VALUES (?,?,?,?,?,?,?)''', [(*r, stamp) for r in entries])
            db.execute('''INSERT INTO nse_equity_imports(id,imported_at,count,source)
              VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET
              imported_at=excluded.imported_at,count=excluded.count,source=excluded.source''',
              (stamp, len(entries), source))
            db.execute('COMMIT')
        except Exception:
            db.execute('ROLLBACK')
            raise
    _SYMBOL_CACHE.clear()
    return status()


BUNDLED_CSV = Path(__file__).resolve().parent / 'data' / 'EQUITY_L.csv'


def sync_from_nse(timeout=15):
    import httpx
    try:
        with httpx.Client(timeout=timeout, follow_redirects=True,
                          headers={'User-Agent':'Mozilla/5.0 (compatible; GOBULL research directory/1.0)',
                                   'Accept':'text/csv,text/plain,*/*',
                                   'Referer':'https://www.nseindia.com/'}) as client:
            response = client.get(SOURCE_URL)
            response.raise_for_status()
            data = response.content
        return import_csv(data, source=SOURCE_URL)
    except Exception:
        if BUNDLED_CSV.exists():
            bundled_bytes = BUNDLED_CSV.read_bytes()
            cur = status()
            try:
                bundled_count = len(parse_csv(bundled_bytes))
            except Exception:
                bundled_count = 0
            if not cur['ready'] or bundled_count > int(cur.get('entries') or 0):
                return import_csv(bundled_bytes, source=f'{SOURCE_URL} (bundled snapshot)')
        raise


def status():
    initialize()
    with _connection() as db:
        r = db.execute('SELECT imported_at,count,source FROM nse_equity_imports WHERE id=1').fetchone()
    return {'ready': bool(r), 'entries': r['count'] if r else 0,
            'last_sync': r['imported_at'] if r else None,
            'source': r['source'] if r else SOURCE_URL,
            'scope': 'NSE EQUITY_L main-board securities; not F&O, ETFs or a guaranteed price feed',
            'official_url': SOURCE_URL}


def get(symbol):
    symbol = str(symbol).upper().strip()
    if not SYMBOL_PATTERN.fullmatch(symbol): return None
    if symbol in _SYMBOL_CACHE:
        return _SYMBOL_CACHE[symbol]
    with _connection() as db:
        r = db.execute('''SELECT * FROM nse_equity_master WHERE symbol=? ORDER BY
          CASE series WHEN 'EQ' THEN 0 WHEN 'BE' THEN 1 WHEN 'BZ' THEN 2 ELSE 3 END LIMIT 1''',
          (symbol,)).fetchone()
    res = dict(r) if r else None
    if len(_SYMBOL_CACHE) >= _CACHE_MAX:
        _SYMBOL_CACHE.clear()
    _SYMBOL_CACHE[symbol] = res
    return res


def search(q='', limit=30, offset=0):
    q = str(q).strip()
    limit = max(1, min(int(limit), 100))
    offset = max(0, min(int(offset), 5000))
    q_low = q.lower()
    q_up = q.upper()
    with _connection() as db:
        # Use LOWER() so search is case-insensitive on both SQLite and PostgreSQL.
        esc_low = q_low[:90].replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
        term = '%' + esc_low + '%'
        prefix = q_up.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_') + '%'
        found = db.execute('''SELECT symbol,company,series,isin,market_lot FROM nse_equity_master
          WHERE LOWER(symbol) LIKE ? ESCAPE '\\' OR LOWER(company) LIKE ? ESCAPE '\\'
          ORDER BY CASE WHEN symbol=? THEN 0 WHEN symbol LIKE ? ESCAPE '\\' THEN 1 ELSE 2 END,
                   CASE WHEN series='EQ' THEN 0 ELSE 1 END, symbol
          LIMIT ? OFFSET ?''', (term, term, q_up, prefix, limit, offset)).fetchall()
    results = []
    visited = set()
    for r in found:
        if r['symbol'] in visited: continue
        visited.add(r['symbol'])
        results.append({'symbol':r['symbol'],'name':r['company'],'exchange':'NSE',
                        'type':'EQUITY','series':r['series'],'isin':r['isin'],
                        'lot_size':r['market_lot'],'yahoo_symbol':r['symbol']+'.NS',
                        'ltp':None,'change':None,'change_pct':None,
                        'stale':True,'unavailable':True,'price_status':'Not loaded; search catalogue only'})
    return results
