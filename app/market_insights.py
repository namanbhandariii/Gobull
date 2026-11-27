"""Research-only market snapshot cards based on actual available Yahoo daily closes.

Not an official NSE-wide leaderboard; counts cover only the sampled equity basket.
No simulated prices are mixed into the research cards.
"""
from __future__ import annotations
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from concurrent.futures import ThreadPoolExecutor, as_completed
from threading import RLock
import math, time, logging, os

log=logging.getLogger(__name__)
IST=ZoneInfo('Asia/Kolkata')
# An explicit watch basket, NOT all exchange-listed securities.
WATCH_BASKET=('RELIANCE','TCS','INFY','HDFCBANK','ICICIBANK','SBIN','BHARTIARTL','ITC','WIPRO',
 'LT','AXISBANK','KOTAKBANK','HINDUNILVR','BAJFINANCE','MARUTI','TITAN','SUNPHARMA','TATASTEEL',
 'NTPC','POWERGRID','HCLTECH','TECHM','ADANIPORTS','ONGC','COALINDIA','ULTRACEMCO',
 'BEL','HAL','PNB','BANKBARODA','CANBK','INDUSINDBK','HDFCLIFE','SBILIFE','JSWSTEEL')
SECTORS=(('Nifty Bank','^NSEBANK'),('Nifty IT','^CNXIT'),('Nifty Auto','^CNXAUTO'),
 ('Nifty Pharma','^CNXPHARMA'),('Nifty FMCG','^CNXFMCG'),('Nifty Metal','^CNXMETAL'),
 ('Nifty Realty','^CNXREALTY'),('Nifty PSU Bank','^CNXPSUBANK'))
SECTOR_MEMBERS={
 'Nifty Bank':('HDFCBANK','ICICIBANK','SBIN','AXISBANK','KOTAKBANK','PNB','BANKBARODA','CANBK','INDUSINDBK'),
 'Nifty PSU Bank':('SBIN','PNB','BANKBARODA','CANBK'),
 'Nifty IT':('TCS','INFY','WIPRO','HCLTECH','TECHM'),
 'Nifty Auto':('MARUTI',),
 'Nifty Pharma':('SUNPHARMA',),
 'Nifty FMCG':('HINDUNILVR','ITC'),
 'Nifty Metal':('TATASTEEL','JSWSTEEL','COALINDIA'),
 'Nifty Realty':(),
}
LOCK=RLock(); CACHE={'created':0,'payload':None, 'refreshing':False, 'error':None}
TTL=60*60

def _history(symbol, days=390):
    import yfinance as yf
    # Daily candles are enough for the three cards; don't infer intraday events.
    frame=yf.Ticker(symbol).history(period='2y' if days>100 else '3mo', interval='1d',
                                     auto_adjust=False, timeout=12)
    if frame is None or frame.empty: return []
    rows=[]
    for stamp,row in frame.iterrows():
        try:
            close=float(row['Close']); high=float(row['High']); low=float(row['Low'])
            if not all(math.isfinite(x) and x>0 for x in (close,high,low)): continue
            rows.append((stamp.date(),close,high,low))
        except (ValueError,TypeError,KeyError): continue
    return rows

def _pct(a,b):
    return round((a/b-1)*100,2) if b and b>0 else None

def summarize_equity(symbol, rows, reference_day=None):
    """Compare last two closes and rolling 52-week daily highs/lows without future data."""
    if reference_day is None: reference_day=datetime.now(IST).date()
    valid=sorted((r for r in rows if r[0]<=reference_day),key=lambda r:r[0])
    if len(valid)<2: return None
    day,close,_,_=valid[-1]
    previous=valid[-2][1]
    start=day-timedelta(days=365)
    window=[r for r in valid if r[0]>=start]
    # Require enough observed sessions to make a rolling 52-week measurement credible.
    year_hi=max(r[2] for r in window) if len(window)>=150 else None
    year_lo=min(r[3] for r in window) if len(window)>=150 else None
    return {'symbol':symbol,'name':symbol,'close':round(close,2),'change_pct':_pct(close,previous),
            'as_of':day.isoformat(),'high_52w':round(year_hi,2) if year_hi else None,
            'low_52w':round(year_lo,2) if year_lo else None,
            'at_high':bool(year_hi and valid[-1][2]>=year_hi-1e-6),
            'at_low':bool(year_lo and valid[-1][3]<=year_lo+1e-6)}

def summarize_sector(name, rows, reference_day=None):
    if reference_day is None: reference_day=datetime.now(IST).date()
    rows=sorted([r for r in rows if r[0]<=reference_day],key=lambda r:r[0])
    if len(rows)<3: return None
    day,close,_,_=rows[-1]
    month_start=day.replace(day=1)
    # month-to-date is anchored to previous month's final trading close.
    previous_month=[r for r in rows if r[0]<month_start]
    if not previous_month: return None
    baseline=previous_month[-1][1]
    return {'name':name,'return_pct':_pct(close,baseline),'as_of':day.isoformat(),
            'base_day':previous_month[-1][0].isoformat()}

def build_snapshot(fetch=_history, clock=None):
    today=clock or datetime.now(IST).date()
    symbols=[(s,s+'.NS','equity') for s in WATCH_BASKET]+[(n,k,'sector') for n,k in SECTORS]
    equities=[]; sectors=[]; errors=0
    def get(entry):
        name,ticker,kind=entry
        return (entry,fetch(ticker))
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures=[pool.submit(get,entry) for entry in symbols]
        for future in as_completed(futures):
            try:
                (name,ticker,kind),rows=future.result()
                if kind=='equity':
                    result=summarize_equity(name,rows,today)
                    if result: equities.append(result)
                else:
                    result=summarize_sector(name,rows,today)
                    if result: sectors.append(result)
            except Exception as exc:
                errors+=1
                log.debug('Market insights history unavailable: %s',exc)
    # A consistent completed market date is preferable to mixing delayed dates.
    if equities:
        latest=max(s['as_of'] for s in equities)
        equities=[s for s in equities if s['as_of']==latest]
    else: latest=None
    equity_by_symbol={e['symbol']:e for e in equities}
    for sector in sectors:
        members=[equity_by_symbol[k] for k in SECTOR_MEMBERS.get(sector['name'],()) if k in equity_by_symbol]
        # Representative sampled constituents; not complete exchange index membership.
        members.sort(key=lambda x:x['change_pct'],reverse=True)
        sector['sampled_members']=members[:5]
    sectors.sort(key=lambda s:s['return_pct'],reverse=True)
    gains=sorted(equities,key=lambda x:x['change_pct'],reverse=True)
    highs=sorted((s for s in equities if s['at_high']),key=lambda s:s['change_pct'],reverse=True)
    lows=sorted((s for s in equities if s['at_low']),key=lambda s:s['change_pct'])
    return {'mode':'yfinance_research','sample_only':True,'last_market_day':latest,
        'generated_at':datetime.now(IST).isoformat(),'coverage':{'equity_sample':len(WATCH_BASKET),
        'equities_with_prices':len(equities),'sectors_requested':len(SECTORS),
        'sectors_with_history':len(sectors),'fetch_errors':errors},
        'gainers':gains[:5], 'losers':list(reversed(gains[-5:])),
        'best_sector':sectors[0] if sectors else None,
        'worst_sector':sectors[-1] if sectors else None,
        'sectors':sectors,'highs':highs[:5], 'lows':lows[:5],
        'high_count':len(highs),'low_count':len(lows),
        'data_note':'Research sample only; not NSE-wide rankings. Yahoo data may be delayed or unavailable.'}

def _refresh():
    try:
        payload=build_snapshot()
        with LOCK:
            CACHE.update(created=time.time(),payload=payload,error=None)
    except Exception as exc:
        with LOCK: CACHE['error']=str(exc)[:200]
        log.exception('Market insights refresh failed')
    finally:
        with LOCK: CACHE['refreshing']=False

def cached_snapshot():
    import threading
    with LOCK:
        stale=time.time()-CACHE['created']>TTL
        if stale and not CACHE['refreshing']:
            CACHE['refreshing']=True
            threading.Thread(target=_refresh,daemon=True,name='gobull-market-insights').start()
        result=CACHE['payload']
        return {'status':'refreshing' if CACHE['refreshing'] else ('ready' if result else 'unavailable'),
                'stale':bool(result and stale), 'data':result,
                'error':CACHE['error'] if not result else None}
