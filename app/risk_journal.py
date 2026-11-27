"""Per-user configurable risk gates and FIFO trade journal for virtual equity/futures fills.

All risk decisions are server-side inside the same BEGIN IMMEDIATE transaction as
fills. Risk caps restrict only exposure-increasing fills; exits remain possible.
This is educational bookkeeping, not broker-grade margin or fee accounting.
"""
from __future__ import annotations
import json, math, time
from datetime import datetime, time as dtime
from zoneinfo import ZoneInfo
from . import storage

ZONE=ZoneInfo('Asia/Kolkata')
LIMITS={
    'max_daily_loss':(0,100_000_000),
    'max_trade_risk_pct':(0,100),
    'max_open_positions':(0,10000),
    'max_trades_per_day':(0,100000),
    'max_order_notional':(0,1_000_000_000),
    'max_gross_exposure':(0,10_000_000_000),
    'max_consecutive_losses':(0,10000),
}
DEFAULT={'enabled':False,'require_stop_loss':False,**{x:0 for x in LIMITS}}


def schema():
    with storage.conn() as c:
        c.executescript('''
        CREATE TABLE IF NOT EXISTS user_risk_settings(
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            scope TEXT NOT NULL CHECK(scope IN ('equity','futures')),
            settings_json TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY(user_id,scope));
        CREATE TABLE IF NOT EXISTS journal_lots(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            scope TEXT NOT NULL,
            symbol TEXT NOT NULL,
            direction INTEGER NOT NULL CHECK(direction IN (-1,1)),
            remaining INTEGER NOT NULL CHECK(remaining>=0),
            entry_price REAL NOT NULL,
            opened_at INTEGER NOT NULL,
            entry_order_id INTEGER,
            opening_fee_per_unit REAL NOT NULL DEFAULT 0,
            origin TEXT NOT NULL DEFAULT 'recorded');
        CREATE INDEX IF NOT EXISTS idx_journal_lots_user ON journal_lots(user_id,scope,symbol,opened_at,id);
        CREATE TABLE IF NOT EXISTS journal_trades(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            scope TEXT NOT NULL,
            symbol TEXT NOT NULL,
            direction TEXT NOT NULL,
            qty INTEGER NOT NULL,
            entry_price REAL NOT NULL,
            exit_price REAL NOT NULL,
            gross_pnl REAL NOT NULL,
            fees REAL NOT NULL,
            net_pnl REAL NOT NULL,
            entered_at INTEGER,
            exited_at INTEGER NOT NULL,
            entry_order_id INTEGER,
            exit_order_id INTEGER,
            exit_reason TEXT NOT NULL,
            setup TEXT NOT NULL DEFAULT '',
            emotion TEXT NOT NULL DEFAULT '',
            tags TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            origin TEXT NOT NULL DEFAULT 'recorded');
        CREATE INDEX IF NOT EXISTS idx_journal_trades_user ON journal_trades(user_id,scope,exited_at DESC,id DESC);
        ''')


def settings(c,uid,scope):
    if scope not in ('equity','futures'): raise ValueError('Unknown risk scope')
    result=storage.row(c.execute('SELECT settings_json FROM user_risk_settings WHERE user_id=? AND scope=?',(uid,scope)))
    return {**DEFAULT,**json.loads(result['settings_json'])} if result else DEFAULT.copy()


def update_settings(uid,scope,payload):
    if scope not in ('equity','futures'): raise ValueError('Unknown risk scope')
    if not isinstance(payload,dict) or set(payload)-set(DEFAULT): raise ValueError('Unknown risk setting')
    with storage.transaction() as c:
        new=settings(c,uid,scope)
        for key,value in payload.items():
            if key in ('enabled','require_stop_loss'):
                if type(value) is not bool: raise ValueError(key+' must be true or false')
            else:
                if type(value) not in (float,int) or not math.isfinite(value) or not LIMITS[key][0]<=value<=LIMITS[key][1]:
                    raise ValueError(f'{key} must be a finite number between {LIMITS[key][0]} and {LIMITS[key][1]}')
                if key in ('max_open_positions','max_trades_per_day','max_consecutive_losses') and int(value)!=value:
                    raise ValueError(key+' must be a whole number')
            new[key]=value
        c.execute('INSERT INTO user_risk_settings(user_id,scope,settings_json,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,scope) DO UPDATE SET settings_json=excluded.settings_json,updated_at=excluded.updated_at',
            (uid,scope,json.dumps(new,sort_keys=True),int(time.time())))
        storage.audit(c,uid,'risk_settings_updated',f'{scope} settings edited')
        return new


def day_start():
    return int(datetime.combine(datetime.now(ZONE).date(),dtime.min,tzinfo=ZONE).timestamp())


def _daily_stats(c,uid,scope):
    since=day_start()
    count=c.execute('SELECT COUNT(*) FROM journal_lots WHERE user_id=? AND scope=? AND opened_at>=?',(uid,scope,since)).fetchone()[0]
    if scope=='equity':
        result=c.execute("SELECT COALESCE(SUM(amount),0) FROM ledger WHERE user_id=? AND kind='realized_pnl' AND created_at>=?",(uid,since)).fetchone()[0]
    else:
        result=c.execute('SELECT COALESCE(SUM(realised_pnl),0) FROM futures_orders WHERE user_id=? AND created_at>=?',(uid,since)).fetchone()[0]
    return int(count),float(result)


def _loss_streak(c,uid,scope):
    # Journal rows may represent partial closes; consecutive results are ordered by completion.
    recent=c.execute('SELECT net_pnl FROM journal_trades WHERE user_id=? AND scope=? ORDER BY exited_at DESC,id DESC LIMIT 1000',(uid,scope)).fetchall()
    streak=0
    for item in recent:
        if item[0]<0: streak+=1
        elif item[0]>0: break
    return streak


def _equity_exposure(c,uid):
    positions=storage.rows(c.execute('SELECT symbol,qty,avg_price FROM positions WHERE user_id=? AND qty!=0',(uid,)))
    return positions,sum(abs(x['qty']*x['avg_price']) for x in positions)


def before_equity_fill(c,uid,symbol,old_qty,delta,fill_price,stop_loss=None):
    """Validate only opening/increasing quantity; allow reducing trades regardless of limits."""
    opening=max(0,abs(old_qty+delta)-abs(old_qty)) if old_qty*delta>=0 else max(0,abs(delta)-abs(old_qty))
    if not opening: return
    cfg=settings(c,uid,'equity')
    if not cfg['enabled']: return
    count,daily=_daily_stats(c,uid,'equity')
    pos,total=_equity_exposure(c,uid)
    acc=storage.row(c.execute('SELECT balance,starting_balance FROM accounts WHERE user_id=?',(uid,)))
    if cfg['max_daily_loss'] and daily<=-cfg['max_daily_loss']: raise ValueError('Risk limit: daily realised loss reached')
    if cfg['max_trades_per_day'] and count>=cfg['max_trades_per_day']: raise ValueError('Risk limit: daily trade count reached')
    if cfg['max_consecutive_losses'] and _loss_streak(c,uid,'equity')>=cfg['max_consecutive_losses']: raise ValueError('Risk limit: consecutive losses reached')
    if cfg['max_open_positions'] and old_qty==0 and len(pos)>=cfg['max_open_positions']: raise ValueError('Risk limit: maximum open positions reached')
    notional=opening*fill_price
    if cfg['max_order_notional'] and notional>cfg['max_order_notional']: raise ValueError('Risk limit: opening order notional too large')
    if cfg['max_gross_exposure'] and total+notional>cfg['max_gross_exposure']: raise ValueError('Risk limit: total open exposure exceeded')
    if cfg['require_stop_loss'] and stop_loss is None: raise ValueError('Risk policy requires an entry stop-loss')
    if cfg['max_trade_risk_pct']:
        if stop_loss is None: raise ValueError('Per-trade risk cap requires an entry stop-loss')
        if not (stop_loss<fill_price if delta>0 else stop_loss>fill_price): raise ValueError('Stop-loss must protect entry direction')
        if opening*abs(fill_price-stop_loss)>acc['balance']*cfg['max_trade_risk_pct']/100:
            raise ValueError('Risk limit: loss at entry stop exceeds your per-trade risk allowance')


def before_futures_fill(c,uid,symbol,old_lots,delta,fill_price,lot_size,stop_loss=None):
    opening=max(0,abs(old_lots+delta)-abs(old_lots)) if old_lots*delta>=0 else max(0,abs(delta)-abs(old_lots))
    if not opening: return
    cfg=settings(c,uid,'futures')
    if not cfg['enabled']: return
    count,daily=_daily_stats(c,uid,'futures')
    positions=storage.rows(c.execute('SELECT symbol,lots,avg_price FROM futures_positions WHERE user_id=? AND lots!=0',(uid,)))
    total=0
    from . import futures
    for p in positions:
        contract=futures._contract_by_id(p['symbol'])
        if contract: total+=abs(p['lots'])*contract['lot_size']*p['avg_price']
    wallet=futures._wallet(c,uid)
    if cfg['max_daily_loss'] and daily<=-cfg['max_daily_loss']: raise ValueError('Risk limit: futures daily realised loss reached')
    if cfg['max_trades_per_day'] and count>=cfg['max_trades_per_day']: raise ValueError('Risk limit: futures daily trade count reached')
    if cfg['max_consecutive_losses'] and _loss_streak(c,uid,'futures')>=cfg['max_consecutive_losses']: raise ValueError('Risk limit: futures consecutive losses reached')
    if cfg['max_open_positions'] and not old_lots and len(positions)>=cfg['max_open_positions']: raise ValueError('Risk limit: maximum futures positions reached')
    notional=opening*lot_size*fill_price
    if cfg['max_order_notional'] and notional>cfg['max_order_notional']: raise ValueError('Risk limit: opening futures notional too large')
    if cfg['max_gross_exposure'] and total+notional>cfg['max_gross_exposure']: raise ValueError('Risk limit: total futures exposure exceeded')
    if cfg['require_stop_loss'] and stop_loss is None: raise ValueError('Risk policy requires an entry stop-loss')
    if cfg['max_trade_risk_pct']:
        if stop_loss is None: raise ValueError('Per-trade risk cap requires a stop-loss')
        if not (stop_loss<fill_price if delta>0 else stop_loss>fill_price): raise ValueError('Stop-loss must protect entry direction')
        if opening*lot_size*abs(fill_price-stop_loss)>wallet['cash']*cfg['max_trade_risk_pct']/100:
            raise ValueError('Risk limit: futures loss at stop exceeds your allowance')


def _make_close(c,uid,scope,symbol,lot,units,price,exited_at,exit_order_id,exit_reason,closing_fee_per_unit,cost_basis=None):
    effective_entry=cost_basis if cost_basis is not None else lot['entry_price']
    gross=(price-effective_entry)*units*lot['direction']
    fees=units*(lot['opening_fee_per_unit']+closing_fee_per_unit)
    c.execute('''INSERT INTO journal_trades(user_id,scope,symbol,direction,qty,entry_price,exit_price,gross_pnl,fees,net_pnl,entered_at,exited_at,entry_order_id,exit_order_id,exit_reason,origin)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        (uid,scope,symbol,'LONG' if lot['direction']>0 else 'SHORT',units,effective_entry,price,round(gross,4),round(fees,4),round(gross-fees,4),lot['opened_at'],exited_at,lot['entry_order_id'],exit_order_id,exit_reason,lot['origin']))


def record_fill(c,uid,scope,symbol,old_qty,delta,price,order_id,reason='manual',unit_size=1,fee=0,legacy_avg=None):
    """Record a real filled order, FIFO matching and partial closes, inside its DB transaction.

    Quantity units are shares for cash, contract underlying units for futures.
    A closing legacy position has unknown entry timestamp and is labelled imported.
    """
    now=int(time.time()); closing=min(abs(old_qty),abs(delta)) if old_qty*delta<0 else 0
    fee_per_unit=fee/(abs(delta)*unit_size) if delta else 0
    if closing:
        remaining=closing*unit_size
        lots=storage.rows(c.execute('SELECT * FROM journal_lots WHERE user_id=? AND scope=? AND symbol=? AND remaining>0 AND direction=? ORDER BY opened_at,id',(uid,scope,symbol,1 if old_qty>0 else -1)))
        for lot in lots:
            if remaining<=0: break
            n=min(remaining,lot['remaining'])
            _make_close(c,uid,scope,symbol,lot,n,price,now,order_id,reason,fee_per_unit,legacy_avg)
            c.execute('UPDATE journal_lots SET remaining=remaining-? WHERE id=?',(n,lot['id']))
            remaining-=n
        if remaining:
            legacy={'entry_price':legacy_avg if legacy_avg is not None else price,'direction':1 if old_qty>0 else -1,
                    'opened_at':None,'entry_order_id':None,'origin':'legacy_unverified','opening_fee_per_unit':0}
            _make_close(c,uid,scope,symbol,legacy,remaining,price,now,order_id,reason,fee_per_unit,legacy_avg)
    opening=max(0,abs(delta)-closing)*unit_size
    if opening:
        # Only assign opening-leg portion of execution fees to newly opened units.
        c.execute('''INSERT INTO journal_lots(user_id,scope,symbol,direction,remaining,entry_price,opened_at,entry_order_id,opening_fee_per_unit)
            VALUES(?,?,?,?,?,?,?,?,?)''',(uid,scope,symbol,1 if delta>0 else -1,opening,price,now,order_id,fee_per_unit))


def list_trades(uid,scope='all',limit=100):
    if scope not in ('all','equity','futures'): raise ValueError('Invalid journal scope')
    limit=min(250,max(1,int(limit)))
    with storage.conn() as c:
        if scope=='all':
            trades=storage.rows(c.execute('SELECT * FROM journal_trades WHERE user_id=? ORDER BY exited_at DESC,id DESC LIMIT ?',(uid,limit)))
        else:
            trades=storage.rows(c.execute('SELECT * FROM journal_trades WHERE user_id=? AND scope=? ORDER BY exited_at DESC,id DESC LIMIT ?',(uid,scope,limit)))
        open_lots=storage.rows(c.execute('SELECT * FROM journal_lots WHERE user_id=? AND remaining>0 ORDER BY opened_at DESC,id DESC LIMIT 100',(uid,)))
    return {'trades':trades,'open_lots':open_lots}


def update_trade(uid,trade_id,payload):
    if not isinstance(payload,dict) or set(payload)-{'setup','emotion','tags','notes'}: raise ValueError('Invalid journal fields')
    if not payload: raise ValueError('No changes provided')
    for key,value in payload.items():
        if not isinstance(value,str) or len(value)>({'notes':3000,'tags':200,'setup':120,'emotion':80}[key]): raise ValueError('Invalid '+key)
    with storage.transaction() as c:
        if not c.execute('SELECT 1 FROM journal_trades WHERE id=? AND user_id=?',(trade_id,uid)).fetchone(): raise ValueError('Trade journal entry not found')
        keys=list(payload)
        c.execute('UPDATE journal_trades SET '+','.join(f'{k}=?' for k in keys)+' WHERE id=? AND user_id=?',[payload[k].strip() for k in keys]+[trade_id,uid])
        return storage.row(c.execute('SELECT * FROM journal_trades WHERE id=?',(trade_id,)))


def analytics(uid,scope='all'):
    data=list_trades(uid,scope,250)['trades']
    n=len(data);wins=[t for t in data if t['net_pnl']>0]; losses=[t for t in data if t['net_pnl']<0]
    gross_win=sum(t['net_pnl'] for t in wins); gross_loss=abs(sum(t['net_pnl'] for t in losses))
    equity=0;peak=0;max_dd=0;curve=[]
    for trade in reversed(data):
        equity+=trade['net_pnl'];peak=max(peak,equity);max_dd=max(max_dd,peak-equity)
        curve.append({'timestamp':trade['exited_at'],'cumulative_pnl':round(equity,2)})
    return {'sample_size':n,'win_rate_pct':round(len(wins)/n*100,2) if n else 0,
            'net_pnl':round(sum(t['net_pnl'] for t in data),2),
            'avg_pnl':round(sum(t['net_pnl'] for t in data)/n,2) if n else 0,
            'profit_factor':round(gross_win/gross_loss,3) if gross_loss else None,
            'max_drawdown_amount':round(max_dd,2),'best_trade':round(max((t['net_pnl'] for t in data),default=0),2),
            'worst_trade':round(min((t['net_pnl'] for t in data),default=0),2),'curve':curve,
            'disclaimer':'Based on up to 250 recorded closing portions. Average-cost entries agree with the virtual wallet; FIFO tracks quantities and entry times. Imported legacy positions may have incomplete history. Equity charges are not simulated.'}


def risk_status(uid,scope):
    with storage.conn() as c:
        cfg=settings(c,uid,scope)
        count,pnl=_daily_stats(c,uid,scope)
        streak=_loss_streak(c,uid,scope)
        return {'scope':scope,'settings':cfg,'today_fills':count,'daily_realized_pnl':round(pnl,2),'consecutive_loss_closures':streak,'time_zone':'Asia/Kolkata',
                'note':'Limits are personal and affect exposure-increasing orders only; they do not liquidate positions automatically. Daily loss uses realised results only.'}
