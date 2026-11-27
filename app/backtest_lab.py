"""TradePilot Research Backtest Lab.
Bar-based, reproducible simulation; NOT a tick-accurate exchange execution emulator.
No intrabar ordering inference: if TP and SL both touch, assume the adverse stop first.
Signals from completed bar t-1 execute at next bar t open.
"""
from __future__ import annotations
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from statistics import mean, stdev
import hashlib, json, math, time
from typing import Literal
from pydantic import BaseModel, Field, model_validator
from . import market, yahoo_data

class Rule(BaseModel):
    indicator: Literal['EMA','SMA','RSI','CLOSE','VOLUME','ATR']='EMA'
    period: int = Field(default=9,ge=1,le=250)
    comparison: Literal['crosses_above','crosses_below','above','below']='crosses_above'
    against: Literal['EMA','SMA','RSI','CLOSE','VOLUME','ATR','VALUE']='EMA'
    against_period: int=Field(default=21,ge=1,le=250)
    value: float=Field(default=50,ge=-1e9,le=1e9)

class Configuration(BaseModel):
    name: str=Field(default='My Strategy',min_length=2,max_length=100)
    symbol: str=Field(default='RELIANCE',min_length=2,max_length=20)
    timeframe: Literal['1m','5m','15m','1h','1d']='1d'
    start: date=date(2022,1,1)
    end: date=Field(default_factory=lambda:datetime.now(timezone.utc).date())
    direction: Literal['long','short','both']='long'
    entry: Rule=Field(default_factory=Rule)
    extra_rules: list[Rule]=Field(default_factory=list,max_length=5)
    combine: Literal['all','any']='all'
    exit_mode: Literal['stop_target','opposite','either']='either'
    stop_loss: float=Field(default=2,ge=0,le=80)
    take_profit: float=Field(default=4,ge=0,le=250)
    trailing_stop: float=Field(default=0,ge=0,le=80)
    initial_capital: float=Field(default=100000,ge=1000,le=100000000)
    allocation_pct: float=Field(default=25,gt=0,le=100)
    fixed_fee: float=Field(default=20,ge=0,le=10000)
    variable_fee_bps: float=Field(default=0,ge=0,le=500)
    slippage_bps: float=Field(default=5,ge=0,le=500)
    spread_bps: float=Field(default=0,ge=0,le=500)
    min_volume_ratio: float=Field(default=0,ge=0,le=100)
    volume_period: int=Field(default=20,ge=2,le=250)
    rsi_min: float|None=Field(default=None,ge=0,le=100)
    rsi_max: float|None=Field(default=None,ge=0,le=100)
    min_body_pct: float=Field(default=0,ge=0,le=100)
    walk_forward: bool=False
    train_pct: int=Field(default=70,ge=50,le=90)
    optimize: bool=False
    @model_validator(mode='after')
    def validate_config(self):
        if self.start>self.end: raise ValueError('Start date must precede end date')
        if self.end > datetime.now(timezone.utc).date()+timedelta(days=1): raise ValueError('End date cannot be in the future')
        if len(self.extra_rules)>5: raise ValueError('Maximum 5 additional rules')
        if self.rsi_min is not None and self.rsi_max is not None and self.rsi_min>self.rsi_max: raise ValueError('RSI min cannot exceed RSI max')
        if self.optimize and not self.walk_forward: raise ValueError('Parameter optimization requires walk-forward validation')
        return self

def ema(v,n):
    a=2/(n+1); out=[]; p=None
    for i,x in enumerate(v):
        p=x if p is None else x*a+(1-a)*p
        out.append(p if i>=n-1 else None)
    return out

def sma(v,n):
    out=[]; running=0.0
    for i,x in enumerate(v):
        running+=x
        if i>=n: running-=v[i-n]
        out.append(running/n if i>=n-1 else None)
    return out

def rsi(v,n):
    # Wilder's RSI: first valid reading after n changes, thereafter smoothed.
    result=[None]*len(v)
    if len(v)<=n: return result
    gains=[max(v[i]-v[i-1],0) for i in range(1,len(v))]
    losses=[max(v[i-1]-v[i],0) for i in range(1,len(v))]
    g=sum(gains[:n])/n; l=sum(losses[:n])/n
    def calc(g,l): return 50.0 if g==0 and l==0 else (100.0 if l==0 else 100-100/(1+g/l))
    result[n]=calc(g,l)
    for i in range(n+1,len(v)):
        g=(g*(n-1)+gains[i-1])/n; l=(l*(n-1)+losses[i-1])/n
        result[i]=calc(g,l)
    return result

def atr(data,n):
    tr=[]
    for i,b in enumerate(data):
        prev=data[i-1]['close'] if i else b['close']
        tr.append(max(b['high']-b['low'],abs(b['high']-prev),abs(b['low']-prev)))
    out=[None]*len(tr)
    if len(tr)<n: return out
    x=sum(tr[:n])/n;out[n-1]=x
    for i in range(n,len(tr)):
        x=(x*(n-1)+tr[i])/n;out[i]=x
    return out

def validated_bars(bars):
    clean=[]; seen=set()
    for b in sorted(bars,key=lambda z:z['time']):
        try:
            o,h,l,c=[float(b[k]) for k in ('open','high','low','close')]
            t=int(b['time']); v=float(b.get('volume',0) or 0)
            if not all(math.isfinite(x) for x in (o,h,l,c,v)) or not (0<l<=min(o,c)<=max(o,c)<=h) or v<0 or t in seen: continue
            seen.add(t);clean.append({'time':t,'open':o,'high':h,'low':l,'close':c,'volume':v})
        except (KeyError,ValueError,TypeError): continue
    return clean

def indicators(bars):
    close=[b['close'] for b in bars]; vol=[b['volume'] for b in bars]
    cache={('CLOSE',1):close,('VOLUME',1):vol}
    def get(kind,n):
        k=(kind,n)
        if k not in cache:
            values=vol if kind=='VOLUME' else close
            cache[k]=ema(values,n) if kind=='EMA' else sma(values,n) if kind=='SMA' else rsi(close,n) if kind=='RSI' else atr(bars,n) if kind=='ATR' else values
        return cache[k]
    return get

def rule_hit(r,i,get):
    left=get(r.indicator,r.period)
    if r.against=='VALUE': right=[r.value]*len(left)
    else: right=get(r.against,r.against_period)
    if i<1 or left[i] is None or right[i] is None: return False
    a,b=left[i],right[i]
    if r.comparison=='above':return a>b
    if r.comparison=='below':return a<b
    if left[i-1] is None or right[i-1] is None:return False
    return left[i-1]<=right[i-1] and a>b if r.comparison=='crosses_above' else left[i-1]>=right[i-1] and a<b

def reverse_rule(r):
    other=r.model_copy(deep=True)
    other.comparison={'crosses_above':'crosses_below','crosses_below':'crosses_above','above':'below','below':'above'}[r.comparison]
    return other

def _fee(price,qty,c): return c.fixed_fee+price*qty*c.variable_fee_bps/10000

def _fill(price,side,c):
    # 'BUY' fills adversely above; 'SELL' adversely below.
    rate=(c.slippage_bps+c.spread_bps/2)/10000
    return price*(1+rate if side=='BUY' else 1-rate)

def simulate(bars,c,lo=0,hi=None,forced_rule=None):
    """Single-asset bar-based cash ledger; short exposure uses isolated fully secured proceeds.
    Walk-forward indicators warm up on pre-test candles, while trades start at lo.
    """
    if forced_rule is not None: c=c.model_copy(update={'entry':forced_rule})
    hi=len(bars) if hi is None else hi
    get=indicators(bars)
    cash=float(c.initial_capital); qty=0; entry_price=0; entry_fee=0; entry_time=0
    entry_side=''; stop=target=None; trailing_anchor=None
    trades=[]; curve=[]; peak=cash; exposure_bars=0; total_cost=0
    first=max(2,lo)
    for i in range(first,hi):
        b=bars[i]; prev=i-1
        # Process exits on current open before evaluating intrabar stops.
        if qty:
            exit_price=None; reason=None
            previous_stop=stop
            open_price=b['open']
            # Price gaps through stops are filled at open, never at unattainable stop.
            if qty>0:
                if c.exit_mode in ('stop_target','either') and previous_stop is not None and open_price<=previous_stop: exit_price=open_price;reason='Gap stop'
                elif c.exit_mode in ('stop_target','either') and target is not None and open_price>=target:exit_price=open_price;reason='Gap target'
            else:
                if c.exit_mode in ('stop_target','either') and previous_stop is not None and open_price>=previous_stop: exit_price=open_price;reason='Gap stop'
                elif c.exit_mode in ('stop_target','either') and target is not None and open_price<=target:exit_price=open_price;reason='Gap target'
            if exit_price is None and c.exit_mode in ('opposite','either'):
                opposite=reverse_rule(c.entry) if qty>0 else c.entry
                if rule_hit(opposite,prev,get):exit_price=open_price;reason='Opposite signal'
            if exit_price is None and c.exit_mode in ('stop_target','either'):
                if qty>0:
                    hit_stop=previous_stop is not None and b['low']<=previous_stop
                    hit_target=target is not None and b['high']>=target
                else:
                    hit_stop=previous_stop is not None and b['high']>=previous_stop
                    hit_target=target is not None and b['low']<=target
                if hit_stop: exit_price=previous_stop;reason='Stop loss' + (' / both touched' if hit_target else '')
                elif hit_target:exit_price=target;reason='Take profit'
            if exit_price is not None:
                side='SELL' if qty>0 else 'BUY'; filled=_fill(exit_price,side,c); fees=_fee(filled,abs(qty),c)
                if qty>0:cash+=abs(qty)*filled-fees
                else:cash+=abs(qty)*(entry_price-filled)-fees # release secured basis + realised difference below
                # short entry: no proceeds added; cash was reduced by entry basis+fee
                if qty<0:cash+=abs(qty)*entry_price
                profit=qty*(filled-entry_price)-entry_fee-fees
                total_cost+=fees
                trades.append({'entry_time':entry_time,'exit_time':b['time'],'entry':round(entry_price,4),'exit':round(filled,4),'qty':abs(qty),'direction':'LONG' if qty>0 else 'SHORT','pnl':round(profit,2),'pnl_pct':round(100*profit/max(.01,abs(qty)*entry_price),3),'fees':round(entry_fee+fees,2),'reason':reason,'holding_bars':i-entry_index})
                qty=0;stop=target=None;entry_price=0
            elif c.trailing_stop and c.exit_mode in ('stop_target','either'):
                # Trailing stop only uses previous completed bar to avoid intrabar ordering ambiguity.
                trail=c.trailing_stop/100
                if qty>0:stop=max(stop or 0,bars[prev]['high']*(1-trail))
                else:stop=min(stop if stop is not None else float('inf'),bars[prev]['low']*(1+trail))
        # Entry condition based on completed candle i-1. Never same-bar lookahead.
        if qty==0 and i<hi-1:
            hits=[rule_hit(r,prev,get) for r in [c.entry,*c.extra_rules]]
            allow=all(hits) if c.combine=='all' else any(hits)
            direction=1 if allow and c.direction in ('long','both') else 0
            if direction==0 and c.direction in ('short','both'):
                reverse_hits=[rule_hit(reverse_rule(r),prev,get) for r in [c.entry,*c.extra_rules]]
                if (all(reverse_hits) if c.combine=='all' else any(reverse_hits)):direction=-1
            if direction and c.rsi_min is not None:
                rr=get('RSI',14)[prev]
                if rr is None or rr<c.rsi_min:direction=0
            if direction and c.rsi_max is not None:
                rr=get('RSI',14)[prev]
                if rr is None or rr>c.rsi_max:direction=0
            if direction and c.min_volume_ratio:
                volume_sma=sma([z['volume'] for z in bars],c.volume_period)[prev]
                if volume_sma is None or not volume_sma or bars[prev]['volume']<c.min_volume_ratio*volume_sma:direction=0
            if direction and c.min_body_pct:
                bb=bars[prev];body=abs(bb['close']-bb['open'])/bb['open']*100
                if body<c.min_body_pct:direction=0
            if direction:
                side='BUY' if direction>0 else 'SELL';filled=_fill(b['open'],side,c)
                budget=cash*c.allocation_pct/100
                units=int(max(0,(budget-c.fixed_fee)//(filled*(1+c.variable_fee_bps/10000))))
                if units>0:
                    fee=_fee(filled,units,c)
                    cash-=units*filled+fee
                    qty=units*direction;entry_price=filled;entry_fee=fee;entry_time=b['time'];entry_index=i;total_cost+=fee
                    stop=filled*(1-c.stop_loss/100) if direction>0 and c.stop_loss else (filled*(1+c.stop_loss/100) if c.stop_loss else None)
                    target=filled*(1+c.take_profit/100) if direction>0 and c.take_profit else (filled*(1-c.take_profit/100) if c.take_profit else None)
                    # Entering this bar means its high/low are NOT used to exit; conservative no same-bar brackets.
        if qty:exposure_bars+=1
        # Mark open positions at close. Short basis remains in escrow, P&L adjusts cash+escrow.
        equity=cash+(qty*b['close'] if qty>0 else abs(qty)*(2*entry_price-b['close']))
        peak=max(peak,equity)
        curve.append({'time':b['time'],'equity':round(equity,2),'drawdown_pct':round(100*(equity/peak-1),4)})
    # Mark-to-market open position; do not force an impossible execution at final close.
    if qty:
        mark=bars[hi-1]['close']
        unreal=qty*(mark-entry_price)-entry_fee
        open_position={'direction':'LONG' if qty>0 else 'SHORT','qty':abs(qty),'entry':round(entry_price,4),'mark':round(mark,4),'unrealised_pnl':round(unreal,2)}
    else:open_position=None
    return {'trades':trades,'equity_curve':curve,'ending_equity':curve[-1]['equity'] if curve else c.initial_capital,'open_position':open_position,'exposure_pct':100*exposure_bars/max(1,len(curve)),'total_fees':round(total_cost,2)}

def metrics(sim,c,tf,from_ts,to_ts):
    trades=sim['trades']; curve=sim['equity_curve']; start=c.initial_capital; end=sim['ending_equity']
    r=[curve[i]['equity']/curve[i-1]['equity']-1 for i in range(1,len(curve)) if curve[i-1]['equity']>0]
    # Annualisation approximate for continuous bars; group on calendar day for intraday.
    daily={}
    for p in curve: daily[datetime.fromtimestamp(p['time'],timezone.utc).date()]=p['equity']
    daily_values=list(daily.values()); daily_returns=[daily_values[i]/daily_values[i-1]-1 for i in range(1,len(daily_values)) if daily_values[i-1]>0]
    annual=252
    sr=stdev(daily_returns) if len(daily_returns)>1 else 0
    sharpe=(mean(daily_returns)/sr*math.sqrt(annual)) if sr>1e-12 else None # rf=0, sample std
    downside=[min(0,x) for x in daily_returns]
    downside_vol=math.sqrt(sum(x*x for x in downside)/len(downside)) if downside else 0
    sortino=(mean(daily_returns)/downside_vol*math.sqrt(annual)) if downside_vol>1e-12 else None
    duration_days=max(1,(to_ts-from_ts)/86400)
    cagr=((end/start)**(365.25/duration_days)-1)*100 if end>0 else -100
    dd=max((-x['drawdown_pct'] for x in curve),default=0)
    wins=[t for t in trades if t['pnl']>0]; losses=[t for t in trades if t['pnl']<0]
    gp=sum(t['pnl'] for t in wins);gl=-sum(t['pnl'] for t in losses)
    pf=gp/gl if gl else None
    benchmark=100*(sim.get('benchmark_end',start)/start-1)
    def val(x):return round(x,3) if x is not None and math.isfinite(x) else None
    return {'start_capital':start,'end_capital':round(end,2),'return_pct':val(100*(end/start-1)),'cagr_pct':val(cagr),'benchmark_return_pct':val(benchmark),'max_drawdown_pct':val(dd),'sharpe':val(sharpe),'sortino':val(sortino),'calmar':val(cagr/dd) if dd>0 else None,'profit_factor':val(pf),'profit_factor_unbounded':gl==0 and gp>0,'win_rate':val(100*len(wins)/len(trades)) if trades else 0,'total_trades':len(trades),'wins':len(wins),'losses':len(losses),'avg_trade_pnl':val(mean(t['pnl'] for t in trades)) if trades else None,'expectancy':val(mean(t['pnl'] for t in trades)) if trades else None,'avg_win':val(mean(t['pnl'] for t in wins)) if wins else None,'avg_loss':val(mean(t['pnl'] for t in losses)) if losses else None,'exposure_pct':val(sim['exposure_pct']),'total_fees':sim['total_fees'],'open_position':sim['open_position']}

def load_history(c):
    name=c.symbol.upper().strip()
    inst=market.instrument(name)
    if not inst or inst.get('type') not in ('EQUITY','INDEX'):raise ValueError('Choose a supported cash equity or index; options require licensed expiry-specific historical prices.')
    source=market.provider_mode()
    if source=='yfinance':
        yf=yahoo_data._get_yf()
        # Request explicit historical dates: Yahoo end is exclusive.
        sym=yahoo_data.symbol_to_yahoo(name)
        if c.timeframe!='1d' and (datetime.now(timezone.utc).date()-c.start).days>59:
            raise ValueError('Yahoo intraday history is limited to recent data (generally 60 days). Shorten the date range or use daily candles.')
        try:
            df=yf.Ticker(sym).history(start=c.start.isoformat(),end=(c.end+timedelta(days=1)).isoformat(),interval=yahoo_data.INTERVALS[c.timeframe],auto_adjust=False,actions=False,timeout=15)
        except Exception as ex:raise ValueError(f'Historical data download failed: {type(ex).__name__}') from ex
        if df is None or df.empty:raise ValueError('No historical data available for this instrument and period.')
        bars=[]
        for ts,row in df.iterrows():
            try:bars.append({'time':int(ts.timestamp()),'open':float(row['Open']),'high':float(row['High']),'low':float(row['Low']),'close':float(row['Close']),'volume':float(row['Volume'])})
            except (KeyError,TypeError,ValueError):continue
        return validated_bars(bars),'Yahoo Finance / research only'
    # Synthetic mode is intentionally unmistakable and limited to 900 candles.
    bars=validated_bars(market.candles(name,c.timeframe,900))
    start=int(datetime.combine(c.start,datetime.min.time(),tzinfo=timezone.utc).timestamp());end=int(datetime.combine(c.end+timedelta(days=1),datetime.min.time(),tzinfo=timezone.utc).timestamp())
    filtered=[x for x in bars if start<=x['time']<end]
    return filtered,'SYNTHETIC DEMO DATA'

def run(c:Configuration):
    bars,source=load_history(c)
    if len(bars)<65:raise ValueError(f'Only {len(bars)} valid candles found; at least 65 are required. Adjust symbol, interval or dates.')
    if len(bars)>12000:raise ValueError('Limit is 12,000 candles per run; narrow the date range.')
    stamp=hashlib.sha256(json.dumps(bars,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    warnings=['Bar-based execution model: next-open entries, gap-aware stops, stop-first on ambiguous candles; intrabar path and market liquidity are unknown.','Fees are configurable modelling assumptions, NOT verified Indian statutory charges.','Open positions are marked to market and are not included among completed trades.','Sharpe/Sortino use close-to-close daily equity returns, sample volatility, 252 annual sessions and 0% risk-free rate.']
    if source.startswith('Yahoo'):warnings.append('Yahoo Finance historical data is not exchange-certified, may be adjusted/incomplete and is restricted for personal research; it cannot establish tick-accurate results.')
    else:warnings.append('All OHLC candles are fabricated in DEMO mode; no market performance claims can be made.')
    chosen=c.entry
    split=None; optimization=[]
    if c.walk_forward:
        idx=max(40,min(len(bars)-15,int(len(bars)*c.train_pct/100)))
        if c.optimize:
            # Narrow bounded grid; optimize training return/drawdown ONLY. Never touch test selection.
            candidates=[]
            if c.entry.indicator not in ('EMA','SMA') or c.entry.against not in ('EMA','SMA'):
                warnings.append('Optimization supports EMA/SMA crossover entry rules only; using the given settings.')
            else:
                for a in sorted(set([max(2,c.entry.period-2),c.entry.period,c.entry.period+2])):
                    for b in sorted(set([max(3,c.entry.against_period-4),c.entry.against_period,c.entry.against_period+4])):
                        if a>=b:continue
                        rr=c.entry.model_copy(update={'period':a,'against_period':b})
                        tr=simulate(bars,c,0,idx,rr)
                        score=100*(tr['ending_equity']/c.initial_capital-1)
                        mdd=max((-x['drawdown_pct'] for x in tr['equity_curve']),default=0)
                        objective=score-max(0,mdd)*.5
                        candidates.append((objective,a,b,rr))
                if candidates:
                    candidates.sort(reverse=True,key=lambda t:t[0]);chosen=candidates[0][3]
                    optimization=[{'fast':a,'slow':b,'training_score':round(score,3)} for score,a,b,_ in candidates]
            warnings.append('Parameter selection used training bars only. Out-of-sample results may still be unstable; no guarantee of future performance.')
        train=simulate(bars,c,0,idx,chosen)
        test=simulate(bars,c,idx,len(bars),chosen)
        test['benchmark_end']=c.initial_capital*bars[-1]['close']/bars[idx]['open']
        training_metrics=metrics(train,c,c.timeframe,bars[0]['time'],bars[idx-1]['time'])
        testing_metrics=metrics(test,c,c.timeframe,bars[idx]['time'],bars[-1]['time'])
        split={'train_end':bars[idx-1]['time'],'test_start':bars[idx]['time'],'training':training_metrics,'out_of_sample':testing_metrics,'selected_rule':chosen.model_dump(),'candidate_scores':optimization}
        # Report OOS as primary when walk-forward is enabled.
        sim=test
    else:sim=simulate(bars,c,0,len(bars))
    start_index=int(len(bars)*c.train_pct/100) if split else 0
    sim['benchmark_end']=c.initial_capital*bars[-1]['close']/bars[start_index]['open']
    stats=metrics(sim,c,c.timeframe,bars[start_index]['time'],bars[-1]['time'])
    return {**stats,'name':c.name,'symbol':c.symbol.upper(),'timeframe':c.timeframe,'source':source,'simulated':source.startswith('SYNTHETIC'),'candles':len(bars),'data_start':bars[0]['time'],'data_end':bars[-1]['time'],'data_fingerprint':stamp,'engine_version':'research-v1.0','run_at':int(time.time()),'walk_forward':split,'equity_curve':sim['equity_curve'],'trades':sim['trades'],'warnings':warnings,'settings':c.model_dump(mode='json')}
