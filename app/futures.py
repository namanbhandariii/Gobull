"""GoBull futures-only DEMO engine. All prices, expiries, margins and fills are synthetic.

No exchange order routing, no real contract quotes, and no live futures redistribution.
A separate, atomic SQLite wallet avoids mixing this educational simulator with equities.
"""
from __future__ import annotations
import calendar, math, random, time, hashlib, re
from datetime import date, timedelta, datetime
from zoneinfo import ZoneInfo
from . import storage

STARTING_CASH = 1_000_000.0
DEMO_MARGIN_RATE = 0.18  # illustrative; NOT exchange SPAN
DEMO_FEE_RATE = 0.0002   # illustrative; NOT Indian statutory levy schedule
DEMO_SLIPPAGE_BPS = 2.0
DEMO_LOTS = {'NIFTY50': 65, 'BANKNIFTY': 30, 'RELIANCE': 500, 'SBIN': 750}
DEMO_SPOTS = {'NIFTY50': 24800.0, 'BANKNIFTY': 52700.0, 'RELIANCE': 1400.0, 'SBIN': 820.0}


def _expiry(year, month):
    # Demo expiry is an illustrative final Thursday; NOT exchange contract rules.
    last = calendar.monthrange(year, month)[1]
    d = date(year, month, last)
    while d.weekday() != 3:
        d -= timedelta(days=1)
    return d.isoformat()


def demo_contracts():
    today = date.today()
    out = []
    for n in range(3):
        year = today.year + (today.month - 1 + n) // 12
        month = (today.month - 1 + n) % 12 + 1
        expiry = _expiry(year, month)
        if expiry < today.isoformat():
            continue
        for underlying, lot in DEMO_LOTS.items():
            symbol = f'DEMO-FUT-{underlying}-{year:04d}{month:02d}'
            out.append({'symbol':symbol,'underlying':underlying,'expiry':expiry,
                        'lot_size':lot,'exchange':'DEMO','source':'synthetic',
                        'tradable':True,'margin_rate':DEMO_MARGIN_RATE,
                        'note':'Illustrative contract, expiry and lot size; not an actual NSE contract'})
    if not out: # month expired, still show next-month contracts
        next_month = (today.replace(day=1)+timedelta(days=35)).replace(day=1)
        out = [{ 'symbol':f'DEMO-FUT-{u}-{next_month:%Y%m}', 'underlying':u,
                 'expiry':_expiry(next_month.year,next_month.month), 'lot_size':lot,
                 'exchange':'DEMO','source':'synthetic','tradable':True,
                 'margin_rate':DEMO_MARGIN_RATE,'note':'Illustrative contract; not NSE data'} for u,lot in DEMO_LOTS.items()]
    return out


def _contract_by_id(symbol):
    match = re.fullmatch(r'DEMO-FUT-(NIFTY50|BANKNIFTY|RELIANCE|SBIN)-(\d{4})(\d{2})',symbol)
    if not match: return None
    u,y,m = match.group(1),int(match.group(2)),int(match.group(3))
    if y < 2020 or y > 2100 or m < 1 or m > 12: return None
    return {'symbol':symbol,'underlying':u,'expiry':_expiry(y,m),'lot_size':DEMO_LOTS[u]}


def _active_contract(symbol):
    return next((c for c in demo_contracts() if c['symbol'] == symbol), None)


def synthetic_quote(symbol, now=None, allow_expired=False):
    contract = _contract_by_id(symbol) if allow_expired else _active_contract(symbol)
    if not contract:
        raise ValueError('Unknown or expired demo futures contract')
    now = int(now or time.time())
    # Deterministic daily trend, sub-minute motion, and expiry basis; never a market quote.
    seconds = now // 5
    h = int(hashlib.sha256(symbol.encode()).hexdigest()[:8],16)
    base = DEMO_SPOTS[contract['underlying']]
    days = max(0,(date.fromisoformat(contract['expiry'])-date.fromtimestamp(now)).days)
    basis = 1 + min(days,100)*0.00007
    wave = 0.009 * math.sin(seconds/48+h) + 0.004 * math.sin(seconds/13+h/37)
    jitter = (random.Random(f'{symbol}:{seconds}').random()-.5)*.0007
    price = round(max(.05,base*basis*(1+wave+jitter)),2)
    return {'symbol':symbol,'ltp':price,'as_of':now,'source':'synthetic',
            'simulated':True,'stale':False,'market_status':'DEMO 24/7',
            'notice':'Synthetic futures price. Not NSE or broker futures data.'}


def schema():
    with storage.conn() as c:
        c.executescript('''
        CREATE TABLE IF NOT EXISTS futures_wallets(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            cash REAL NOT NULL, starting_cash REAL NOT NULL, realised_pnl REAL NOT NULL DEFAULT 0,
            CHECK(cash >= -0.01));
        CREATE TABLE IF NOT EXISTS futures_positions(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            symbol TEXT NOT NULL, lots INTEGER NOT NULL, avg_price REAL NOT NULL, updated_at INTEGER NOT NULL,
            PRIMARY KEY(user_id,symbol));
        CREATE TABLE IF NOT EXISTS futures_orders(id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            symbol TEXT NOT NULL, side TEXT NOT NULL CHECK(side IN ('BUY','SELL')),
            lots INTEGER NOT NULL CHECK(lots > 0), filled_price REAL NOT NULL,
            fee REAL NOT NULL, realised_pnl REAL NOT NULL, created_at INTEGER NOT NULL,
            source TEXT NOT NULL DEFAULT 'manual');
        CREATE TABLE IF NOT EXISTS futures_protection(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            symbol TEXT NOT NULL, stop_loss REAL, take_profit REAL, updated_at INTEGER NOT NULL,
            PRIMARY KEY(user_id,symbol));
        CREATE INDEX IF NOT EXISTS idx_futures_orders_user ON futures_orders(user_id,created_at DESC);
        ''')


def _wallet(c, uid):
    c.execute('INSERT OR IGNORE INTO futures_wallets(user_id,cash,starting_cash) VALUES(?,?,?)',(uid,STARTING_CASH,STARTING_CASH))
    return storage.row(c.execute('SELECT * FROM futures_wallets WHERE user_id=?',(uid,)))


def _positions(c, uid):
    return storage.rows(c.execute('SELECT * FROM futures_positions WHERE user_id=? AND lots!=0',(uid,)))


def _equity_state(c,uid):
    w = _wallet(c,uid)
    open_positions = []
    used = 0.0; floating = 0.0
    for p in _positions(c,uid):
        contract=_active_contract(p['symbol'])
        if not contract:
            q={'ltp':p['avg_price'],'stale':True,'as_of':0,'source':'unavailable'}
            historic=_contract_by_id(p['symbol'])
            size=historic['lot_size'] if historic else 1
        else:
            q=synthetic_quote(p['symbol']);size=contract['lot_size']
        pnl = (q['ltp']-p['avg_price'])*p['lots']*size
        reserved=abs(p['lots'])*size*q['ltp']*DEMO_MARGIN_RATE
        used+=reserved; floating+=pnl
        open_positions.append({**p,'ltp':q['ltp'],'unrealised_pnl':round(pnl,2),
                               'margin_used':round(reserved,2),'stale':q['stale'],
                               'lot_size':size,'source':q['source']})
    return {'cash':round(w['cash'],2),'starting_cash':w['starting_cash'],
            'realised_pnl':round(w['realised_pnl'],2),'unrealised_pnl':round(floating,2),
            'margin_used':round(used,2),'available':round(w['cash']+floating-used,2),
            'equity':round(w['cash']+floating,2),'positions':open_positions,
            'source':'synthetic','simulated':True}


def snapshot(uid):
    with storage.transaction() as c:
        result=_equity_state(c,uid)
        result['orders']=storage.rows(c.execute('SELECT * FROM futures_orders WHERE user_id=? ORDER BY id DESC LIMIT 40',(uid,)))
        result['protection']=storage.rows(c.execute('SELECT * FROM futures_protection WHERE user_id=?',(uid,)))
        return result


def trade(uid,symbol,side,lots,stop_loss=None,take_profit=None,source='manual',expected_direction=None):
    if side not in ('BUY','SELL') or type(lots) is not int or not 1<=lots<=20:
        raise ValueError('Choose BUY or SELL and 1–20 whole lots')
    contract=_active_contract(symbol)
    if not contract: raise ValueError('Unknown/expired synthetic contract; refresh the directory')
    q=synthetic_quote(symbol)
    if q['stale']: raise ValueError('Stale futures quote; trade blocked')
    ltp=q['ltp']
    delta=lots if side=='BUY' else -lots
    filled=round(ltp*(1+(DEMO_SLIPPAGE_BPS/10000)*(1 if delta>0 else -1)),2)
    if not all(v is None or (math.isfinite(v) and v>0) for v in (stop_loss,take_profit)):
        raise ValueError('Stop and target must be positive finite numbers')
    with storage.transaction() as c:
        w=_wallet(c,uid)
        old=storage.row(c.execute('SELECT * FROM futures_positions WHERE user_id=? AND symbol=?',(uid,symbol)))
        old_lots=old['lots'] if old else 0
        if expected_direction is not None and (old_lots == 0 or (old_lots>0)!=(expected_direction>0)):
            raise ValueError('Position already closed or changed')
        if expected_direction is not None and lots > abs(old_lots):
            raise ValueError('Position already reduced')
        new_lots=old_lots+delta
        if abs(new_lots)>20: raise ValueError('Maximum 20 open lots per contract')
        from . import risk_journal
        risk_journal.before_futures_fill(c,uid,symbol,old_lots,delta,filled,contract['lot_size'],stop_loss)
        if new_lots and (stop_loss is not None or take_profit is not None):
            if new_lots>0 and ((stop_loss is not None and stop_loss>=filled) or (take_profit is not None and take_profit<=filled)):
                raise ValueError('Long position needs stop below and target above entry')
            if new_lots<0 and ((stop_loss is not None and stop_loss<=filled) or (take_profit is not None and take_profit>=filled)):
                raise ValueError('Short position needs stop above and target below entry')
        old_avg=old['avg_price'] if old else filled
        closed=min(abs(old_lots),abs(delta)) if old_lots*delta<0 else 0
        realised=closed*contract['lot_size']*(filled-old_avg)*(1 if old_lots>0 else -1) if closed else 0.0
        fee=round(abs(delta)*contract['lot_size']*filled*DEMO_FEE_RATE,2)
        new_cash=round(w['cash']+realised-fee,2)
        if new_cash<0: raise ValueError('Insufficient virtual funds after costs')
        # For position increases use weighted entry; on a reduction keep previous average.
        if new_lots == 0:
            c.execute('DELETE FROM futures_positions WHERE user_id=? AND symbol=?',(uid,symbol))
            c.execute('DELETE FROM futures_protection WHERE user_id=? AND symbol=?',(uid,symbol))
        else:
            if old_lots*delta>0:
                avg=(abs(old_lots)*old_avg+abs(delta)*filled)/abs(new_lots)
            elif old_lots*new_lots>0:
                avg=old_avg
            else:
                avg=filled
            c.execute('INSERT INTO futures_positions(user_id,symbol,lots,avg_price,updated_at) VALUES(?,?,?,?,?) '
                      'ON CONFLICT(user_id,symbol) DO UPDATE SET lots=excluded.lots,avg_price=excluded.avg_price,updated_at=excluded.updated_at',
                      (uid,symbol,new_lots,round(avg,6),int(time.time())))
            if stop_loss is not None or take_profit is not None:
                c.execute('INSERT INTO futures_protection(user_id,symbol,stop_loss,take_profit,updated_at) VALUES(?,?,?,?,?) '
                          'ON CONFLICT(user_id,symbol) DO UPDATE SET stop_loss=excluded.stop_loss,take_profit=excluded.take_profit,updated_at=excluded.updated_at',
                          (uid,symbol,stop_loss,take_profit,int(time.time())))
            elif old_lots*new_lots<=0:
                c.execute('DELETE FROM futures_protection WHERE user_id=? AND symbol=?',(uid,symbol))
        c.execute('UPDATE futures_wallets SET cash=?,realised_pnl=realised_pnl+? WHERE user_id=?',(new_cash,realised-fee,uid))
        state=_equity_state(c,uid)
        if state['available'] < -0.01:
            raise ValueError('Insufficient virtual available margin (illustrative 18% model)')
        cur=c.execute('INSERT INTO futures_orders(user_id,symbol,side,lots,filled_price,fee,realised_pnl,created_at,source) VALUES(?,?,?,?,?,?,?,?,?)',
                    (uid,symbol,side,lots,filled,fee,round(realised-fee,2),int(time.time()),source))
        risk_journal.record_fill(c,uid,'futures',symbol,old_lots,delta,filled,cur.lastrowid,source,contract['lot_size'],fee,legacy_avg=old_avg)
        return {'order_id':cur.lastrowid,'status':'FILLED','fill_price':filled,'fee':fee,
                'realised_pnl':round(realised-fee,2),'wallet':state,'simulated':True}


def set_protection(uid,symbol,stop_loss,take_profit):
    with storage.transaction() as c:
        p=storage.row(c.execute('SELECT * FROM futures_positions WHERE user_id=? AND symbol=?',(uid,symbol)))
        if not p: raise ValueError('No open position')
        price=synthetic_quote(symbol)['ltp']
        for v in (stop_loss,take_profit):
            if v is not None and (not math.isfinite(v) or v<=0): raise ValueError('Invalid SL/target')
        if p['lots']>0 and ((stop_loss is not None and stop_loss>=price) or (take_profit is not None and take_profit<=price)):
            raise ValueError('Long stop must be below current price; target above')
        if p['lots']<0 and ((stop_loss is not None and stop_loss<=price) or (take_profit is not None and take_profit>=price)):
            raise ValueError('Short stop must be above current price; target below')
        if stop_loss is None and take_profit is None:
            c.execute('DELETE FROM futures_protection WHERE user_id=? AND symbol=?',(uid,symbol))
        else:
            c.execute('INSERT INTO futures_protection(user_id,symbol,stop_loss,take_profit,updated_at) VALUES(?,?,?,?,?) '
                    'ON CONFLICT(user_id,symbol) DO UPDATE SET stop_loss=excluded.stop_loss,take_profit=excluded.take_profit,updated_at=excluded.updated_at',
                    (uid,symbol,stop_loss,take_profit,int(time.time())))
    return {'ok':True}


def check_exits():
    """Run only while server is awake. OCO checks are approximate in demo mode."""
    with storage.conn() as c:
        records=storage.rows(c.execute('SELECT p.user_id,p.symbol,p.lots,b.stop_loss,b.take_profit FROM futures_positions p '
                'JOIN futures_protection b ON b.user_id=p.user_id AND b.symbol=p.symbol WHERE p.lots!=0'))
    checked=0
    for p in records:
        try:
            q=synthetic_quote(p['symbol'])
            if q['stale']: continue
            px=q['ltp'];long=p['lots']>0
            trigger=(p['stop_loss'] is not None and (px<=p['stop_loss'] if long else px>=p['stop_loss']))
            target=(p['take_profit'] is not None and (px>=p['take_profit'] if long else px<=p['take_profit']))
            if trigger or target:
                # Single process and SQLite BEGIN IMMEDIATE enforce atomicity against manual exits.
                with storage.transaction() as c:
                    current=storage.row(c.execute('SELECT lots FROM futures_positions WHERE user_id=? AND symbol=?',(p['user_id'],p['symbol'])))
                    protection=storage.row(c.execute('SELECT * FROM futures_protection WHERE user_id=? AND symbol=?',(p['user_id'],p['symbol'])))
                    if not current or not protection: continue
                    # Determine level again at execution time. trade() independently revalidates funds.
                trade(p['user_id'],p['symbol'],'SELL' if long else 'BUY',abs(current['lots']),source='auto-stop' if trigger else 'auto-target',expected_direction=p['lots'])
                checked+=1
        except ValueError:
            continue
    return checked


def settle_expired():
    """Cash-close old DEMO futures after their illustrative expiry (not NSE settlement)."""
    today = date.today().isoformat()
    with storage.conn() as c:
        positions = storage.rows(c.execute('SELECT * FROM futures_positions WHERE lots != 0'))
    n=0
    for p in positions:
        contract = _contract_by_id(p['symbol'])
        if not contract or contract['expiry'] >= today: continue
        expiry = date.fromisoformat(contract['expiry'])
        close_at = int(datetime(expiry.year,expiry.month,expiry.day,15,30,tzinfo=ZoneInfo('Asia/Kolkata')).timestamp())
        settlement = synthetic_quote(p['symbol'], close_at, allow_expired=True)['ltp']
        with storage.transaction() as c:
            row=storage.row(c.execute('SELECT * FROM futures_positions WHERE user_id=? AND symbol=?',(p['user_id'],p['symbol'])))
            if not row: continue
            _wallet(c,p['user_id'])
            direction = 1 if row['lots']>0 else -1
            gross=(settlement-row['avg_price'])*row['lots']*contract['lot_size']
            fees=round(abs(row['lots'])*contract['lot_size']*settlement*DEMO_FEE_RATE,2)
            net=round(gross-fees,2)
            # This is an educational settled demo ledger; insolvency must not breach DB CHECK.
            w=storage.row(c.execute('SELECT cash FROM futures_wallets WHERE user_id=?',(p['user_id'],)))
            new_cash=max(0,round(w['cash']+net,2))
            c.execute('UPDATE futures_wallets SET cash=?,realised_pnl=realised_pnl+? WHERE user_id=?',(new_cash,net,p['user_id']))
            cur=c.execute('INSERT INTO futures_orders(user_id,symbol,side,lots,filled_price,fee,realised_pnl,created_at,source) VALUES(?,?,?,?,?,?,?,?,?)',
                      (p['user_id'],p['symbol'],'SELL' if direction>0 else 'BUY',abs(row['lots']),settlement,fees,net,int(time.time()),'demo-expiry-cash-settlement'))
            from . import risk_journal
            risk_journal.record_fill(c,p['user_id'],'futures',p['symbol'],row['lots'],-row['lots'],settlement,cur.lastrowid,'demo-expiry-cash-settlement',contract['lot_size'],fees,legacy_avg=row['avg_price'])
            c.execute('DELETE FROM futures_protection WHERE user_id=? AND symbol=?',(p['user_id'],p['symbol']))
            c.execute('DELETE FROM futures_positions WHERE user_id=? AND symbol=?',(p['user_id'],p['symbol']))
            n+=1
    return n
