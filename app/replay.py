"""GOBULL historical candle replay. Independent wallet/orders; rolling 7 IST calendar days.

Candle data is for education and is NOT tick-by-tick. A submitted market order
fills at the *next* completed bar's open; limit/stop fills use conservative OHLC
assumptions. No future bars are exposed to clients. Replay-only data is pruned.
"""
from __future__ import annotations
import json, math, os, sqlite3, time
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from . import storage, market, yahoo_data

IST = ZoneInfo('Asia/Kolkata')
RETENTION_DAYS = 7  # Today plus the previous six IST calendar days.
STARTING_BALANCE = 1_000_000.0
MAX_BARS = 550
ALLOWED_TIMEFRAMES = {'1m':60, '5m':300, '15m':900}


def today_ist(now=None):
    return (now or datetime.now(IST)).astimezone(IST).date()


def oldest_day(now=None):
    return today_ist(now) - timedelta(days=RETENTION_DAYS - 1)


def validate_day(value, now=None):
    try: d = date.fromisoformat(value)
    except (TypeError, ValueError): raise ValueError('Select a valid date in YYYY-MM-DD format')
    if d < oldest_day(now) or d > today_ist(now):
        raise ValueError(f'Replay dates must be within the last {RETENTION_DAYS} calendar days (IST)')
    return d


def schema():
    with storage.conn() as c:
        c.executescript('''
        CREATE TABLE IF NOT EXISTS replay_candles (
          symbol TEXT NOT NULL, session_day TEXT NOT NULL, timeframe TEXT NOT NULL,
          bar_time INTEGER NOT NULL, open REAL NOT NULL, high REAL NOT NULL,
          low REAL NOT NULL, close REAL NOT NULL, volume INTEGER NOT NULL,
          source TEXT NOT NULL, stored_at INTEGER NOT NULL,
          PRIMARY KEY(symbol,timeframe,bar_time));
        CREATE INDEX IF NOT EXISTS idx_replay_candles_day ON replay_candles(session_day);
        CREATE TABLE IF NOT EXISTS replay_sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          symbol TEXT NOT NULL, replay_day TEXT NOT NULL, timeframe TEXT NOT NULL,
          source TEXT NOT NULL, cursor INTEGER NOT NULL DEFAULT 0,
          capital REAL NOT NULL DEFAULT 1000000, cash REAL NOT NULL DEFAULT 1000000,
          qty INTEGER NOT NULL DEFAULT 0, avg_price REAL NOT NULL DEFAULT 0,
          realized REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'PAUSED',
          created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS idx_replay_sessions_user ON replay_sessions(user_id,created_at);
        CREATE INDEX IF NOT EXISTS idx_replay_sessions_day ON replay_sessions(replay_day);
        CREATE TABLE IF NOT EXISTS replay_orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id INTEGER NOT NULL REFERENCES replay_sessions(id) ON DELETE CASCADE,
          side TEXT NOT NULL, qty INTEGER NOT NULL, kind TEXT NOT NULL,
          limit_price REAL, trigger_price REAL, status TEXT NOT NULL DEFAULT 'PENDING',
          submitted_cursor INTEGER NOT NULL, fill_price REAL, filled_bar_time INTEGER,
          created_at INTEGER NOT NULL);
        ''')


def prune(now=None):
    """Remove ONLY replay candles/sessions/orders, never live accounts or backups.

    7 days means current IST date plus 6 preceding dates. On midnight rollover,
    oldest day is evicted. Cascading deletes clear associated replay orders.
    """
    cutoff = oldest_day(now).isoformat()
    with storage.transaction() as c:
        sessions = c.execute('DELETE FROM replay_sessions WHERE replay_day < ?', (cutoff,)).rowcount
        candles = c.execute('DELETE FROM replay_candles WHERE session_day < ?', (cutoff,)).rowcount
    return {'oldest_kept_day': cutoff, 'removed_sessions':sessions, 'removed_candles':candles, 'retention_calendar_days':RETENTION_DAYS}


def _bar_valid(bar, d):
    try:
        ts=int(bar['time']); o=float(bar['open']); h=float(bar['high']); l=float(bar['low']); close=float(bar['close'])
        return (datetime.fromtimestamp(ts,IST).date()==d and all(math.isfinite(v) and v>0 for v in (o,h,l,close))
                and h>=max(o,close) and l<=min(o,close))
    except (ValueError,TypeError,KeyError,OverflowError): return False


def _get_day_bars(c, symbol, day, timeframe):
    return storage.rows(c.execute('SELECT bar_time AS time,open,high,low,close,volume FROM replay_candles WHERE symbol=? AND session_day=? AND timeframe=? ORDER BY bar_time LIMIT ?', (symbol,day,timeframe,MAX_BARS)))


def load_bars(symbol, day, timeframe):
    """Load requested day and cache only seven-day eligible candles. Source is explicit."""
    d=validate_day(day)
    if timeframe not in ALLOWED_TIMEFRAMES: raise ValueError('Choose 1m, 5m or 15m for replay')
    sym=symbol.upper().strip()
    inst=market.instrument(sym)
    if not inst or inst['type'] not in ('EQUITY','INDEX'):
        raise ValueError('Replay supports recognised NSE equities and indices, not synthetic options')
    source='yfinance research' if market.provider_mode()=='yfinance' else 'SYNTHETIC DEMO'
    with storage.conn() as c:
        bars=_get_day_bars(c,sym,day,timeframe)
        source_record=storage.row(c.execute('SELECT source FROM replay_candles WHERE symbol=? AND session_day=? AND timeframe=? LIMIT 1',(sym,day,timeframe)))
        if bars and source_record and source_record['source']==source: return bars,source
    if market.provider_mode()=='yfinance':
        yf=yahoo_data._get_yf()
        # Use period='7d'/'1mo' (Yahoo 1m rejects IST midnight start/end near the 7-day boundary),
        # then filter strictly to the requested 7-day-eligible IST calendar date `d`.
        period='7d' if timeframe=='1m' else '1mo'
        try:
            df=yf.Ticker(yahoo_data.yahoo_key(sym)).history(period=period,interval=timeframe,auto_adjust=False,prepost=False,timeout=15)
        except Exception as exc:
            raise ValueError(f'Historical replay data unavailable for {sym} ({type(exc).__name__}). Try another date.') from exc
        incoming=[]
        if df is not None and not df.empty:
            for ts,r in df.iterrows():
                incoming.append({'time':int(ts.timestamp()),'open':r['Open'],'high':r['High'],'low':r['Low'],'close':r['Close'],'volume':r.get('Volume',0)})
    else:
        # Offline demo candles are explicitly synthetic and session-bound.
        start=datetime.combine(d,datetime.min.time(),IST).replace(hour=9,minute=15)
        # Generate deterministic past bars using existing demo generator with session anchor.
        stop=int(start.timestamp())+(375//(ALLOWED_TIMEFRAMES[timeframe]//60)-1)*ALLOWED_TIMEFRAMES[timeframe]
        incoming=market._demo_candles(sym,timeframe,375//(ALLOWED_TIMEFRAMES[timeframe]//60),end=stop)
    bars=[]
    for b in incoming:
        if not _bar_valid(b,d): continue
        # Standard regular equity session, excluding earlier pre-market/out-of-session bars.
        local=datetime.fromtimestamp(int(b['time']),IST)
        minutes=local.hour*60+local.minute
        if not 555 <= minutes < 930: continue
        bars.append({'time':int(b['time']),'open':round(float(b['open']),4),'high':round(float(b['high']),4),
                     'low':round(float(b['low']),4),'close':round(float(b['close']),4),
                     'volume':max(0,int(b['volume'])) if math.isfinite(float(b.get('volume',0))) else 0})
    bars=sorted({b['time']:b for b in bars}.values(),key=lambda x:x['time'])[:MAX_BARS]
    if not bars: raise ValueError('No historical bars available for the selected date and instrument (weekend/holiday or provider unavailable).')
    # If today, exclude unfinished current candle. Never leak future time-series data.
    now=int(time.time())
    bars=[b for b in bars if b['time']+ALLOWED_TIMEFRAMES[timeframe] <= now]
    if not bars: raise ValueError('No completed bars available for this date yet.')
    with storage.transaction() as c:
        c.execute('DELETE FROM replay_candles WHERE symbol=? AND session_day=? AND timeframe=?',(sym,day,timeframe))
        c.executemany('''INSERT INTO replay_candles(symbol,session_day,timeframe,bar_time,open,high,low,close,volume,source,stored_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?)''',[(sym,day,timeframe,b['time'],b['open'],b['high'],b['low'],b['close'],b['volume'],source,now) for b in bars])
    return bars,source


def _session(c, uid, sid):
    s=storage.row(c.execute('SELECT * FROM replay_sessions WHERE id=? AND user_id=?',(sid,uid)))
    if not s: raise LookupError('Replay session not found')
    validate_day(s['replay_day'])
    return s


def _snapshot(c,s,include_orders=True):
    bars=_get_day_bars(c,s['symbol'],s['replay_day'],s['timeframe'])
    if not bars: raise ValueError('Replay candles have expired or are unavailable')
    cursor=min(s['cursor'],len(bars)-1)
    visible=bars[:cursor+1]
    last=visible[-1]['close']
    equity=round(s['cash']+s['qty']*last,2)
    out={'id':s['id'],'symbol':s['symbol'],'replay_day':s['replay_day'],'timeframe':s['timeframe'],
         'source':s['source'],'status':s['status'],'cursor':cursor,'total_bars':len(bars),
         'time':visible[-1]['time']+ALLOWED_TIMEFRAMES[s['timeframe']],'visible_candles':visible,'cash':round(s['cash'],2),
         'qty':s['qty'],'avg_price':s['avg_price'],'realized_pnl':round(s['realized'],2),
         'unrealized_pnl':round(s['qty']*(last-s['avg_price']),2) if s['qty'] else 0,
         'equity':equity,'starting_balance':s['capital'],'pnl':round(equity-s['capital'],2),
         'is_complete':cursor>=len(bars)-1,'retention_days':RETENTION_DAYS,'data_is_intrabar':False}
    if include_orders:
        out['orders']=storage.rows(c.execute('SELECT * FROM replay_orders WHERE session_id=? ORDER BY id DESC LIMIT 100',(s['id'],)))
    return out


def create(uid, symbol, day, timeframe='1m'):
    prune()
    bars,source=load_bars(symbol,day,timeframe)
    now=int(time.time())
    with storage.transaction() as c:
        cur=c.execute('''INSERT INTO replay_sessions(user_id,symbol,replay_day,timeframe,source,created_at,updated_at)
                  VALUES(?,?,?,?,?,?,?)''',(uid,symbol.upper().strip(),day,timeframe,source,now,now))
        return _snapshot(c,_session(c,uid,cur.lastrowid))


def list_sessions(uid):
    with storage.conn() as c:
        return storage.rows(c.execute('''SELECT id,symbol,replay_day,timeframe,source,status,cursor,created_at,updated_at
                              FROM replay_sessions WHERE user_id=? ORDER BY updated_at DESC LIMIT 30''',(uid,)))


def detail(uid,sid):
    with storage.conn() as c: return _snapshot(c,_session(c,uid,sid))


def submit(uid,sid,side,qty,kind='MARKET',limit_price=None,trigger_price=None):
    if side not in ('BUY','SELL') or kind not in ('MARKET','LIMIT','STOP') or not isinstance(qty,int) or not (1<=qty<=100000):
        raise ValueError('Invalid virtual order')
    if kind=='LIMIT' and (limit_price is None or not math.isfinite(float(limit_price)) or float(limit_price)<=0):
        raise ValueError('A positive limit price is required')
    if kind=='STOP' and (trigger_price is None or not math.isfinite(float(trigger_price)) or float(trigger_price)<=0):
        raise ValueError('A positive stop trigger is required')
    with storage.transaction() as c:
        s=_session(c,uid,sid)
        bars=_get_day_bars(c,s['symbol'],s['replay_day'],s['timeframe'])
        if s['cursor']>=len(bars)-1: raise ValueError('Replay has finished; no more bars to execute orders')
        if side=='SELL' and qty>s['qty']: raise ValueError('Cannot sell more shares than held in replay')
        now=int(time.time())
        c.execute('''INSERT INTO replay_orders(session_id,side,qty,kind,limit_price,trigger_price,submitted_cursor,created_at)
                     VALUES(?,?,?,?,?,?,?,?)''',(sid,side,qty,kind,limit_price,trigger_price,s['cursor'],now))
        return _snapshot(c,s)


def cancel(uid,sid,oid):
    with storage.transaction() as c:
        s=_session(c,uid,sid)
        changed=c.execute("UPDATE replay_orders SET status='CANCELLED' WHERE id=? AND session_id=? AND status='PENDING'",(oid,sid)).rowcount
        if not changed: raise ValueError('Only pending replay orders can be cancelled')
        return _snapshot(c,s)


def _fill_price(order,bar):
    op,hi,lo=bar['open'],bar['high'],bar['low']
    side=order['side']; kind=order['kind']
    if kind=='MARKET': return op
    if kind=='LIMIT':
        p=order['limit_price']
        if side=='BUY' and lo<=p: return min(op,p)
        if side=='SELL' and hi>=p: return max(op,p)
        return None
    p=order['trigger_price']
    if side=='BUY' and hi>=p: return max(op,p)
    if side=='SELL' and lo<=p: return min(op,p)
    return None


def advance(uid,sid,steps=1):
    if not isinstance(steps,int) or not 1<=steps<=30: raise ValueError('Advance between 1 and 30 bars')
    with storage.transaction() as c:
        s=_session(c,uid,sid)
        bars=_get_day_bars(c,s['symbol'],s['replay_day'],s['timeframe'])
        cash=float(s['cash']); holding=int(s['qty']); avg=float(s['avg_price']); realized=float(s['realized'])
        cursor=s['cursor']; now=int(time.time())
        for i in range(cursor+1,min(cursor+steps,len(bars)-1)+1):
            bar=bars[i]
            orders=storage.rows(c.execute('SELECT * FROM replay_orders WHERE session_id=? AND status=? AND submitted_cursor<? ORDER BY id',(sid,'PENDING',i)))
            for order in orders:
                fill=_fill_price(order,bar)
                if fill is None: continue
                # Bar-only execution deliberately has no fabricated depth/partial fills.
                qty=order['qty']; notional=qty*fill
                if order['side']=='BUY':
                    if notional>cash+0.000001:
                        c.execute("UPDATE replay_orders SET status='REJECTED' WHERE id=?",(order['id'],))
                        continue
                    avg=(holding*avg+notional)/(holding+qty)
                    holding+=qty; cash-=notional
                else:
                    if qty>holding:
                        c.execute("UPDATE replay_orders SET status='REJECTED' WHERE id=?",(order['id'],))
                        continue
                    holding-=qty; cash+=notional; realized+=(fill-avg)*qty
                    if not holding: avg=0
                c.execute("UPDATE replay_orders SET status='FILLED',fill_price=?,filled_bar_time=? WHERE id=?",(fill,bar['time'],order['id']))
            cursor=i
        status='FINISHED' if cursor>=len(bars)-1 else 'PAUSED'
        c.execute('''UPDATE replay_sessions SET cash=?,qty=?,avg_price=?,realized=?,cursor=?,status=?,updated_at=? WHERE id=?''',
                  (cash,holding,avg,realized,cursor,status,now,sid))
        return _snapshot(c,_session(c,uid,sid))
