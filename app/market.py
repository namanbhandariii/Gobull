"""Deterministic, entirely synthetic Indian market demo data. NOT live NSE/BSE quotes."""
from __future__ import annotations
import hashlib
import math
import random
import time
from datetime import datetime, timezone

INSTRUMENTS = [
    {"symbol":"NIFTY50","name":"NIFTY 50","exchange":"NSE","type":"INDEX","base":24750,"lot_size":1},
    {"symbol":"BANKNIFTY","name":"NIFTY BANK","exchange":"NSE","type":"INDEX","base":52430,"lot_size":1},
    {"symbol":"SENSEX","name":"SENSEX","exchange":"BSE","type":"INDEX","base":81350,"lot_size":1},
    {"symbol":"RELIANCE","name":"Reliance Industries","exchange":"NSE","type":"EQUITY","base":1350,"lot_size":1},
    {"symbol":"TCS","name":"Tata Consultancy Services","exchange":"NSE","type":"EQUITY","base":3220,"lot_size":1},
    {"symbol":"INFY","name":"Infosys Limited","exchange":"NSE","type":"EQUITY","base":1540,"lot_size":1},
    {"symbol":"HDFCBANK","name":"HDFC Bank","exchange":"NSE","type":"EQUITY","base":1740,"lot_size":1},
    {"symbol":"ICICIBANK","name":"ICICI Bank","exchange":"NSE","type":"EQUITY","base":1220,"lot_size":1},
    {"symbol":"SBIN","name":"State Bank of India","exchange":"NSE","type":"EQUITY","base":830,"lot_size":1},
    {"symbol":"BHARTIARTL","name":"Bharti Airtel","exchange":"NSE","type":"EQUITY","base":1660,"lot_size":1},
    {"symbol":"ITC","name":"ITC Limited","exchange":"NSE","type":"EQUITY","base":420,"lot_size":1},
    {"symbol":"WIPRO","name":"Wipro Limited","exchange":"NSE","type":"EQUITY","base":270,"lot_size":1},
    {"symbol":"TATAMOTORS","name":"Tata Motors","exchange":"NSE","type":"EQUITY","base":760,"lot_size":1},
    {"symbol":"LT","name":"Larsen & Toubro","exchange":"NSE","type":"EQUITY","base":3640,"lot_size":1},
    {"symbol":"AXISBANK","name":"Axis Bank","exchange":"NSE","type":"EQUITY","base":1160,"lot_size":1},
]
LOOKUP = {i['symbol']:i for i in INSTRUMENTS}
TIMEFRAMES = {"1m":60,"5m":300,"15m":900,"1h":3600,"1d":86400}

def _seed(text):
    return int(hashlib.blake2b(text.encode(), digest_size=8).hexdigest(),16)

def instrument(symbol):
    symbol = symbol.upper().strip()
    if symbol in LOOKUP: return LOOKUP[symbol]
    # Options are synthetic, with intentionally fixed illustrative contracts.
    chunks = symbol.split("-")
    if len(chunks)==3 and chunks[0] in ("NIFTY50","BANKNIFTY") and chunks[2] in ("CE","PE"):
        try: strike = int(chunks[1])
        except ValueError: return None
        parent = LOOKUP[chunks[0]]
        if strike < parent['base']*.6 or strike > parent['base']*1.4: return None
        return {"symbol":symbol,"name":f"{chunks[0]} {strike} {chunks[2]} (demo contract)","exchange":"NSE","type":"OPTION","base":max(8,95+max(0,(parent['base']-strike)*(1 if chunks[2]=='CE' else -1))*.35),"lot_size":65 if chunks[0]=='NIFTY50' else 30,"underlying":chunks[0],"strike":strike,"right":chunks[2],"expiry":"DEMO / NO EXPIRY"}
    # NSE directory is independently maintained from sample demo instruments.
    from . import instrument_catalog
    entry = instrument_catalog.get(symbol)
    if entry:
        # Placeholder is generated, NEVER represented as an NSE quotation.
        base = 100.0 + (_seed(symbol) % 100000) / 100.0
        return {'symbol':symbol,'name':entry['company'],'exchange':'NSE',
                'type':'EQUITY','base':base,'lot_size':entry['market_lot'],
                'series':entry['series'],'isin':entry['isin'],
                'catalogue_source':'official NSE equity master'}
    return None

def synthetic_price(symbol, at=None):
    inst=instrument(symbol)
    if not inst: raise ValueError("Unknown symbol")
    at = int(at or time.time())
    step = at//30
    base = float(inst['base'])
    # Fixed frequencies + a smooth seeded disturbance; never used as real market prices.
    k = _seed(symbol)%100000
    wave = math.sin(step/19.0+k)*.009 + math.sin(step/47.0+k/11)*.014
    noise = (random.Random(_seed(f'{symbol}/{step}')).random()-.5)*.0018
    return round(max(.5, base*(1+wave+noise)),2)

def candles(symbol, timeframe="5m", count=200, end=None):
    inst=instrument(symbol)
    if not inst: raise ValueError("Unknown symbol")
    if timeframe not in TIMEFRAMES: raise ValueError("Unsupported timeframe")
    count=max(2,min(int(count),900))
    seconds=TIMEFRAMES[timeframe]
    end_epoch=int(end or time.time())//seconds*seconds
    base=float(inst['base'])
    seed=_seed(symbol+timeframe)%10000
    out=[]
    prev = base*(1+.014*math.sin((end_epoch//seconds-count)/26+seed))
    for idx in range(count):
        epoch=end_epoch-(count-idx-1)*seconds
        n=epoch//seconds
        r=random.Random(_seed(f'{symbol}/{timeframe}/{n}'))
        # Derived from smooth base and seeded variation; candles are synthetic.
        center=base*(1+.025*math.sin(n/34+seed)+.015*math.sin(n/87+seed/3))
        close=max(.5,center*(1+(r.random()-.5)*.006))
        op=prev
        spread=base*(.001+r.random()*.003)
        high=max(op,close)+spread
        low=max(.5,min(op,close)-spread)
        out.append({"time":epoch,"open":round(op,2),"high":round(high,2),"low":round(low,2),"close":round(close,2),"volume":int(10000+r.random()*100000)})
        prev=close
    return out

def quote(symbol):
    inst=instrument(symbol)
    if not inst: raise ValueError('Unknown instrument')
    price=synthetic_price(symbol)
    baseline=float(inst['base'])
    return {**inst,"ltp":price,"change":round(price-baseline,2),"change_pct":round(100*(price/baseline-1),2),"simulated":True,"as_of":int(time.time())}

def option_chain(underlying):
    parent=instrument(underlying)
    if not parent or parent['type']!='INDEX' or underlying not in ('NIFTY50','BANKNIFTY'): raise ValueError('Choose NIFTY50 or BANKNIFTY')
    step=50 if underlying=='NIFTY50' else 100
    center=round(synthetic_price(underlying)/step)*step
    rows=[]
    for n in range(-7,8):
        strike=center+n*step
        ce=quote(f'{underlying}-{strike}-CE')
        pe=quote(f'{underlying}-{strike}-PE')
        rows.append({"strike":strike,"ce":ce,"pe":pe,"lot_size":ce['lot_size']})
    return {"underlying":underlying,"underlying_ltp":synthetic_price(underlying),"rows":rows,"simulated":True,"expiry":"DEMO (NOT TRADEABLE)"}


# Mode is server-owned, never chosen through an untrusted browser request.
def provider_mode():
    import os
    default_mode = 'yfinance' if os.getenv('RENDER') else 'demo'
    return 'yfinance' if os.getenv('MARKET_DATA_MODE', default_mode).strip().lower() == 'yfinance' else 'demo'

_demo_quote = quote
_demo_candles = candles
_demo_option_chain = option_chain

def quote(symbol):
    if provider_mode() == 'yfinance':
        from . import yahoo_data
        return yahoo_data.quote(symbol)
    return _demo_quote(symbol)

def price(symbol):
    if provider_mode() == 'yfinance':
        from . import yahoo_data
        return yahoo_data.price(symbol)
    return synthetic_price(symbol)

def candles(symbol, timeframe='5m', count=200, end=None):
    if provider_mode() == 'yfinance':
        from . import yahoo_data
        return yahoo_data.fetch_history(symbol, timeframe, count)
    return _demo_candles(symbol, timeframe, count, end)

def option_chain(underlying):
    if provider_mode() == 'yfinance':
        raise ValueError('The Yahoo research feed does not provide verified NSE F&O contracts. Switch to demo mode for synthetic options.')
    return _demo_option_chain(underlying)

def status():
    if provider_mode() == 'yfinance':
        from . import yahoo_data
        return yahoo_data.status()
    return {'mode': 'demo', 'provider': 'synthetic', 'connected': True, 'stream': 'generated', 'personal_research_only': False}
