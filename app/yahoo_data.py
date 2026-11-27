"""Personal-research Yahoo Finance adapter. No commercial distribution license is provided.

Provider is opt-in. Quotes are never silently substituted with synthetic prices.
The stream may be unavailable/delayed; historical fetches are cached and timestamped.
"""
from __future__ import annotations
import asyncio
import logging
import math
import os
import time
from datetime import datetime, timezone
from threading import RLock
from collections import OrderedDict

log = logging.getLogger(__name__)
SYMBOL_MAP = {
    'NIFTY50': '^NSEI', 'BANKNIFTY': '^NSEBANK', 'SENSEX': '^BSESN',
    'RELIANCE': 'RELIANCE.NS', 'TCS': 'TCS.NS', 'INFY': 'INFY.NS',
    'HDFCBANK': 'HDFCBANK.NS', 'ICICIBANK': 'ICICIBANK.NS',
    'SBIN': 'SBIN.NS', 'BHARTIARTL': 'BHARTIARTL.NS', 'ITC': 'ITC.NS',
    'WIPRO': 'WIPRO.NS', 'TATAMOTORS': 'TATAMOTORS.NS',
    'LT': 'LT.NS', 'AXISBANK': 'AXISBANK.NS',
}
REVERSE = {v: k for k, v in SYMBOL_MAP.items()}
# Subscribe only requested symbols; never flood Yahoo with thousands of subscriptions.
_tracked = OrderedDict()
TRACK_LIMIT = 35

def track(symbol):
    from . import market
    key = str(symbol).upper().strip()
    if market.instrument(key) is None:
        raise PriceUnavailable('Instrument is not in the loaded NSE directory')
    with _lock:
        if key not in SYMBOL_MAP:
            _tracked.pop(key, None)
            _tracked[key] = time.time()
            while len(_tracked) > TRACK_LIMIT:
                _tracked.popitem(last=False)
    return key

def subscribed_symbols():
    with _lock:
        return list(dict.fromkeys([*SYMBOL_MAP, *_tracked]))

def yahoo_key(symbol):
    key = str(symbol).upper().strip()
    if key in SYMBOL_MAP: return SYMBOL_MAP[key]
    from . import instrument_catalog
    if instrument_catalog.get(key): return key + '.NS'
    raise PriceUnavailable('Unknown NSE equity symbol. Refresh the official directory first.')

INTERVALS = {'1m': '1m', '5m': '5m', '15m': '15m', '1h': '60m', '1d': '1d'}
PERIODS = {'1m': '5d', '5m': '1mo', '15m': '1mo', '1h': '3mo', '1d': '2y'}
STALE_SECONDS = max(15, int(os.getenv('YF_STALE_SECONDS', '180')))
_lock = RLock()
_quotes = {}
_candles = {}
_status = {'connected': False, 'last_message': None, 'error': None, 'provider': 'yfinance research', 'stream': 'not started'}

class PriceUnavailable(ValueError):
    pass

def _get_yf():
    try:
        import yfinance as yf
        return yf
    except ImportError as exc:
        raise PriceUnavailable('yfinance is not installed. Run pip install -r requirements.txt') from exc

def symbol_to_yahoo(symbol):
    key = symbol.upper().strip()
    return yahoo_key(key)

def status():
    with _lock:
        return {**_status, 'available_quotes': len(_quotes), 'stale_seconds': STALE_SECONDS, 'mode': 'yfinance', 'personal_research_only': True}

def ingest(symbol, price, event_ts=None, source='yahoo_websocket', prev_close=None):
    """Validate quote and keep exchange timestamp separate from local receipt time."""
    key = REVERSE.get(symbol, symbol)
    if key.endswith('.NS'):
        key = key[:-3]
    try: yahoo_key(key)
    except PriceUnavailable: return False
    try:
        price = float(price)
        event_ts = int(event_ts or time.time())
        if event_ts > 10**12: event_ts //= 1000
        if not math.isfinite(price) or price <= 0 or event_ts <= 0:
            return False
        if event_ts > time.time() + 300:
            return False
    except (ValueError, TypeError, OverflowError):
        return False
    with _lock:
        old = _quotes.get(key)
        if old and event_ts < old['as_of']:
            return False
        baseline = float(prev_close) if prev_close and float(prev_close) > 0 else (old or {}).get('prev_close')
        _quotes[key] = {'price': round(price, 4), 'as_of': event_ts, 'received_at': int(time.time()), 'source': source, 'prev_close': baseline}
        _status['last_message'] = int(time.time())
    return True

def quote(symbol):
    key = symbol.upper().strip()
    track(key)
    from .market import instrument
    with _lock:
        q = dict(_quotes.get(key) or {})
    if not q:
        raise PriceUnavailable(f'No Yahoo quote yet for {key}; check market feed or retry shortly. No demo fallback.')
    age = max(0, int(time.time()) - q['as_of'])
    stale = age > STALE_SECONDS
    prev = q.get('prev_close')
    change = round(q['price'] - prev, 2) if prev else None
    change_pct = round(100 * change / prev, 2) if prev else None
    return {**instrument(key), 'ltp': q['price'], 'change': change, 'change_pct': change_pct,
            'simulated': False, 'source': q['source'], 'stale': stale, 'age_seconds': age,
            'as_of': q['as_of'], 'received_at': q['received_at'], 'yahoo_symbol': yahoo_key(key),
            'personal_research_only': True}

def price(symbol):
    q = quote(symbol)
    if q['stale']:
        raise PriceUnavailable(f'{symbol}: Yahoo market quote is stale ({q["age_seconds"]} seconds). Order not filled.')
    return q['ltp']

def cached_quotes():
    items = []
    for key in subscribed_symbols():
        try: items.append(quote(key))
        except PriceUnavailable: continue
    return items

def fetch_history(symbol, timeframe='5m', count=220):
    track(symbol)
    sym = symbol_to_yahoo(symbol)
    if timeframe not in INTERVALS:
        raise PriceUnavailable('Unsupported timeframe')
    count = max(2, min(int(count), 900))
    key = (symbol.upper(), timeframe)
    now = time.time()
    with _lock:
        hit = _candles.get(key)
        if hit and now-hit['fetched']<60 and len(hit['data'])>=min(count, len(hit['data'])):
            return hit['data'][-count:]
    yf = _get_yf()
    try:
        df = yf.Ticker(sym).history(period=PERIODS[timeframe], interval=INTERVALS[timeframe],
                                    auto_adjust=False, prepost=False, timeout=12)
    except Exception as exc:
        raise PriceUnavailable(f'Yahoo historical candles failed for {symbol}: {type(exc).__name__}') from exc
    if df is None or df.empty:
        raise PriceUnavailable(f'Yahoo has no {timeframe} history for {symbol}')
    rows = []
    for ts, row in df.iterrows():
        try:
            o, h, l, c = [float(row[col]) for col in ('Open','High','Low','Close')]
            if not all(math.isfinite(x) and x > 0 for x in (o,h,l,c)): continue
            rows.append({'time': int(ts.timestamp()), 'open': round(o, 4), 'high': round(h, 4),
                         'low': round(l, 4), 'close': round(c, 4), 'volume': int(row['Volume']) if math.isfinite(float(row['Volume'])) else 0})
        except (KeyError, TypeError, ValueError): continue
    if not rows:
        raise PriceUnavailable('Provider returned no valid candles')
    with _lock:
        _candles[key] = {'fetched': now, 'data': rows}
    # Chart history is NOT evidence of a fresh streaming quote. Keep it separate.
    return rows[-count:]

def _handle_message(msg):
    if not isinstance(msg, dict): return
    symbol = msg.get('id') or msg.get('symbol')
    price = msg.get('price')
    if price is None: price = msg.get('lastPrice')
    if symbol is None or price is None: return
    timestamp = msg.get('time') or msg.get('timestamp') or time.time()
    prev_close = msg.get('previousClose') or msg.get('chartPreviousClose')
    if prev_close is None and msg.get('change') is not None:
        try:
            candidate = float(price) - float(msg['change'])
            if math.isfinite(candidate) and candidate > 0:
                prev_close = candidate
        except (ValueError, TypeError):
            prev_close = None
    ingest(symbol, price, timestamp, 'yahoo_websocket', prev_close=prev_close)

async def stream_forever(stop_event: asyncio.Event):
    """Subscribe once per backend process. Auto-retry without affecting demo mode."""
    backoff = 3
    while not stop_event.is_set():
        try:
            yf = _get_yf()
            with _lock: _status.update(stream='connecting', connected=False, error=None)
            async with yf.AsyncWebSocket() as ws:
                await ws.subscribe([yahoo_key(s) for s in subscribed_symbols()])
                with _lock: _status.update(stream='connected', connected=True, error=None)
                backoff = 3
                # The library processes updates and calls _handle_message.
                async def update_subscriptions():
                    known = set(subscribed_symbols())
                    while not stop_event.is_set():
                        await asyncio.sleep(0.5)
                        current = set(subscribed_symbols())
                        added = current - known
                        if added:
                            await ws.subscribe([yahoo_key(s) for s in added])
                        known |= added
                subscriber = asyncio.create_task(update_subscriptions())
                try:
                    await ws.listen(_handle_message)
                finally:
                    subscriber.cancel()
                    try: await subscriber
                    except asyncio.CancelledError: pass
                if not stop_event.is_set():
                    raise ConnectionError('Yahoo stream stopped')
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.warning('Yahoo research WebSocket unavailable: %s', exc)
            with _lock: _status.update(stream='reconnecting', connected=False, error=str(exc)[:250])
            try: await asyncio.wait_for(stop_event.wait(), timeout=backoff)
            except asyncio.TimeoutError: pass
            backoff = min(backoff * 2, 90)
    with _lock: _status.update(stream='stopped', connected=False)


def refresh_latest_history(symbol):
    """Best-effort REST backup. A historical bar close is NEVER labelled a streaming tick."""
    daily = []
    try:
        daily = fetch_history(symbol, '1d', 5)
    except Exception:
        daily = []
    prev_close = daily[-2]['close'] if len(daily) >= 2 else None
    try:
        data = fetch_history(symbol, '1m', 3)
        latest = data[-1]
    except Exception:
        if not daily:
            raise
        latest = daily[-1]
    return ingest(symbol, latest['close'], latest['time'], 'yahoo_historical_close', prev_close=prev_close)


def ensure_quote(symbol):
    """Fetch an on-demand historical close if no quote has been cached yet."""
    key = symbol.upper().strip()
    track(key)
    with _lock:
        has = key in _quotes
    if not has:
        try:
            refresh_latest_history(key)
        except Exception:
            pass
    return quote(key)


async def history_backup(stop_event: asyncio.Event):
    """Throttled REST backup for instruments without recent WebSocket ticks."""
    while not stop_event.is_set():
        for symbol in subscribed_symbols():
            if stop_event.is_set(): break
            with _lock:
                existing = _quotes.get(symbol)
                has_fresh_ws = existing and existing.get('source') == 'yahoo_websocket' and (time.time() - existing['as_of']) < max(15, STALE_SECONDS // 2)
            if not has_fresh_ws:
                try:
                    await asyncio.to_thread(refresh_latest_history, symbol)
                except asyncio.CancelledError:
                    raise
                except Exception as exc:
                    log.info('Yahoo fallback history not available for %s: %s', symbol, exc)
            try: await asyncio.wait_for(stop_event.wait(), timeout=0.5)
            except asyncio.TimeoutError: pass
        try: await asyncio.wait_for(stop_event.wait(), timeout=60)
        except asyncio.TimeoutError: pass
