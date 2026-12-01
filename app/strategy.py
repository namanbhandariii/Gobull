"""Rule-based strategy generation, no claims of financial advice or LLM use."""
import json, re, statistics, time
from . import market
from .market import TIMEFRAMES, instrument
from .storage import conn, row, rows, transaction, place_order, audit

def ema(values, period):
    alpha=2/(period+1)
    result=[]; cur=values[0]
    for value in values:
        cur=value*alpha+(1-alpha)*cur
        result.append(cur)
    return result

def rsi(values,period=14):
    out=[50.0]*len(values)
    gains=losses=0.0
    for i in range(1,len(values)):
        change=values[i]-values[i-1]
        gains=(gains*(period-1)+max(0,change))/period
        losses=(losses*(period-1)+max(0,-change))/period
        if i>=period: out[i]=100-100/(1+(gains/max(losses,1e-8)))
    return out

def interpret(prompt):
    prompt=prompt.strip()
    upper=prompt.upper()
    symbols=['RELIANCE','TCS','INFY','HDFCBANK','ICICIBANK','SBIN','BHARTIARTL','ITC','WIPRO','TATAMOTORS','LT','AXISBANK']
    found=next((s for s in symbols if re.search(r'\b'+s+r'\b',upper)),None)
    if not found:
        if 'NIFTY' in upper or 'SENSEX' in upper: raise ValueError('Index cash orders are not enabled. Please name a stock such as RELIANCE or TCS.')
        found='RELIANCE'
    crosses=re.search(r'(\d{1,3})\s*(?:EMA|PERIOD)?\s*(?:AND|\/|,|&)\s*(\d{1,3})\s*EMA',upper)
    if not crosses: crosses=re.search(r'(\d{1,3})\s*EMA\s*(?:AND|\/|,|&)\s*(\d{1,3})\s*EMA',upper)
    fast,slow=(int(crosses.group(1)),int(crosses.group(2))) if crosses else (9,21)
    fast,slow=sorted((fast,slow))
    rsi_match=re.search(r'RSI\s*(?:ABOVE|>|OVER|CROSSES)?\s*(\d{2})',upper)
    rsi_threshold=int(rsi_match.group(1)) if rsi_match else 50
    timeframe='5m'
    tfmatch=re.search(r'\b(1|5|15|60)\s*(?:MIN|MINS|MINUTE|MINUTES|M)\b',upper)
    if tfmatch: timeframe={'60':'1h'}.get(tfmatch.group(1),tfmatch.group(1)+'m')
    if 'DAILY' in upper or '1D' in upper: timeframe='1d'
    sl=re.search(r'(?:STOP.LOSS|\bSL\b)\s*(?:OF|AT|=|:)?\s*(\d+(?:\.\d+)?)\s*%',upper)
    tp=re.search(r'(?:TARGET|TAKE.PROFIT)\s*(?:OF|AT|=|:)?\s*(\d+(?:\.\d+)?)\s*%',upper)
    name=f'{found} {fast}/{slow} EMA + RSI'
    return {'name':name,'symbol':found,'timeframe':timeframe,'fast':fast,'slow':slow,'rsi_threshold':rsi_threshold,'stop_loss':float(sl.group(1)) if sl else 1.,'take_profit':float(tp.group(1)) if tp else 2.,'description':prompt,'parser':'local-rules','disclaimer':'Local rule parser; inspect and edit settings. Not a general-purpose AI model.'}

def validate_strategy(s):
    inst=instrument(s['symbol'])
    if not inst or inst['type']=='INDEX': raise ValueError('Strategy requires a tradeable stock or demo option')
    if s['timeframe'] not in TIMEFRAMES: raise ValueError('Unsupported timeframe')
    if not 2<=int(s['fast'])<int(s['slow'])<=150: raise ValueError('EMA periods must be between 2 and 150, fast < slow')
    if not 5<=int(s['rsi_threshold'])<=95: raise ValueError('RSI threshold should be 5 to 95')
    if not .1<=float(s['stop_loss'])<=30 or not .1<=float(s['take_profit'])<=100: raise ValueError('Stop loss and target must be valid percentages')

def signal_at(closes,fast,slow,threshold):
    if len(closes)<slow+16: return 'WAIT',None
    e1=ema(closes,fast); e2=ema(closes,slow); r=rsi(closes)
    buy=e1[-2]<=e2[-2] and e1[-1]>e2[-1] and r[-1]>=threshold
    sell=e1[-2]>=e2[-2] and e1[-1]<e2[-1]
    return ('BUY' if buy else 'SELL' if sell else 'WAIT'),{"fast_ema":round(e1[-1],2),"slow_ema":round(e2[-1],2),"rsi":round(r[-1],2)}

def run_backtest(s):
    validate_strategy(s)
    data=market.candles(s['symbol'],s['timeframe'],850)
    closes=[c['close'] for c in data]
    fast=ema(closes,int(s['fast'])); slow=ema(closes,int(s['slow'])); strength=rsi(closes)
    trades=[]; capital=100000; cash=capital; shares=0; entry=0.; curve=[]; peak=capital; max_dd=0
    stop=float(s['stop_loss'])/100; target=float(s['take_profit'])/100
    for i in range(max(25,int(s['slow'])+15),len(data)):
        candle=data[i]; price=closes[i]
        # Signals on completed bar i-1, execute on following bar i open (avoid look-ahead).
        cross_up=fast[i-2]<=slow[i-2] and fast[i-1]>slow[i-1] and strength[i-1]>=s['rsi_threshold']
        cross_down=fast[i-2]>=slow[i-2] and fast[i-1]<slow[i-1]
        if shares:
            sl_price=entry*(1-stop); tp_price=entry*(1+target)
            exit_price=None; reason=None
            if candle['low']<=sl_price: exit_price=min(candle['open'],sl_price); reason='Stop loss'
            elif candle['high']>=tp_price: exit_price=max(candle['open'],tp_price); reason='Take profit'
            elif cross_down: exit_price=candle['open']; reason='EMA exit'
            if exit_price is not None:
                # Realistic simple fixed slippage and commission assumptions.
                executed=exit_price*.9995
                cash+=shares*executed-20
                trades[-1].update({'exit_time':candle['time'],'exit':round(executed,2),'reason':reason,'pnl':round(shares*(executed-entry)-40,2)})
                shares=0
        if shares==0 and cross_up and cash>500:
            executed=candle['open']*1.0005
            amount=cash*.24
            shares=int(amount//executed)
            if shares:
                entry=executed; cash-=shares*entry+20
                trades.append({'entry_time':candle['time'],'entry':round(entry,2),'qty':shares,'exit_time':None,'exit':None,'pnl':None,'reason':'Open'})
        equity=cash+shares*price
        peak=max(peak,equity)
        max_dd=max(max_dd,100*(peak-equity)/peak)
        if i%4==0: curve.append({'time':candle['time'],'equity':round(equity,2)})
    if shares:
        executed=closes[-1]*.9995
        cash+=shares*executed-20
        trades[-1].update({'exit_time':data[-1]['time'],'exit':round(executed,2),'reason':'End of test','pnl':round(shares*(executed-entry)-40,2)})
    completed=[t for t in trades if t['pnl'] is not None]
    wins=[t for t in completed if t['pnl']>0]; losses=[t for t in completed if t['pnl']<=0]
    gross_profit=sum(t['pnl'] for t in wins); gross_loss=abs(sum(t['pnl'] for t in losses))
    final=round(cash,2)
    if curve: curve.append({'time':data[-1]['time'],'equity':final})
    return {'symbol':s['symbol'],'timeframe':s['timeframe'],'start_capital':capital,'end_capital':final,'return_pct':round((final/capital-1)*100,2),'max_drawdown_pct':round(max_dd,2),'total_trades':len(completed),'wins':len(wins),'losses':len(losses),'win_rate':round(100*len(wins)/len(completed),2) if completed else 0,'profit_factor':round(gross_profit/gross_loss,2) if gross_loss else (None if gross_profit==0 else '∞'),'trades':completed,'equity_curve':curve,'assumptions':('Yahoo historical candles (not exchange licensed), ' if market.provider_mode()=='yfinance' else 'Synthetic candles, ') + 'long-only, next-bar entry, 0.05% slippage per side, ₹20 fee per side, stop priority if both stop and target reached; not a reliable estimate of live performance.','simulated':market.provider_mode()=='demo', 'data_source': market.provider_mode()}

def process_automations():
    """Periodically evaluate strategies against synthetic historical signal snapshots."""
    with conn() as c:
        strategies=rows(c.execute('SELECT * FROM strategies WHERE enabled=1'))
    for s in strategies:
        try:
            data=market.candles(s['symbol'],s['timeframe'],240)
            # Exclude incomplete last candle. One decision per closed bar.
            data=data[:-1]
            if not data or s['last_signal_time']>=data[-1]['time']: continue
            closes=[x['close'] for x in data]
            signal,metrics=signal_at(closes,s['fast'],s['slow'],s['rsi_threshold'])
            with conn() as c:
                current=row(c.execute('SELECT enabled,last_signal_time FROM strategies WHERE id=?',(s['id'],)))
                if not current or not current['enabled'] or current['last_signal_time']>=data[-1]['time']: continue
                current_pos=row(c.execute('SELECT qty FROM positions WHERE user_id=? AND symbol=?',(s['user_id'],s['symbol'])))
            qty=current_pos['qty'] if current_pos else 0
            if signal=='BUY' and qty==0:
                inst=instrument(s['symbol'])
                if not inst: continue
                place_order(s['user_id'],s['symbol'],'BUY',inst['lot_size'],'MARKET',source='automation')
            elif signal=='SELL' and qty>0:
                place_order(s['user_id'],s['symbol'],'SELL',qty,'MARKET',source='automation')
            with transaction() as c:
                c.execute('UPDATE strategies SET last_signal_time=? WHERE id=? AND last_signal_time<?',(data[-1]['time'],s['id'],data[-1]['time']))
        except Exception as exc:
            # Malformed strategy or lack of buying power must never take down the worker.
            import logging
            logging.getLogger(__name__).debug('Automation %s skipped: %s', s.get('id'), exc)
            continue
