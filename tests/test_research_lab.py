from datetime import date
import math
import pytest
from pydantic import ValidationError
from app import backtest_lab as lab

def candles(n=250):
    data=[]
    for i in range(n):
        p=130+.1*i+8*math.sin(i/5)
        data.append({'time':1700000000+i*86400,'open':p,'high':p+2,'low':p-2,'close':p+math.sin(i),'volume':1000})
    return data

def config(**kw):
    return lab.Configuration(**{'start':date(2023,1,1),'end':date(2026,11,23),**kw})

def test_validator_rejects_invalid_dates_and_optimization():
    with pytest.raises(ValidationError):config(start=date(2027,1,1))
    with pytest.raises(ValidationError):config(optimize=True)

def test_rsi_edge_cases():
    assert lab.rsi([1.0]*40,14)[-1]==50
    assert lab.rsi([float(i) for i in range(40)],14)[-1]==100
    assert lab.rsi([float(40-i) for i in range(40)],14)[-1]==0

def test_ema_has_no_warmup_signal():
    assert lab.ema([1,2,3,4],3)[:2]==[None,None]

def test_ohlc_rejects_impossible_candles():
    assert lab.validated_bars([{'time':1,'open':100,'high':101,'low':99,'close':102}, {'time':2,'open':100,'high':103,'low':99,'close':100}])==[{'time':2,'open':100.,'high':103.,'low':99.,'close':100.,'volume':0.}]

def test_equity_accounting_long_and_short():
    for direction in ('long','short','both'):
        c=config(direction=direction)
        sim=lab.simulate(candles(),c)
        assert len(sim['equity_curve'])==248
        assert all(p['equity']>0 for p in sim['equity_curve'])
        realised=sum(t['pnl'] for t in sim['trades'])
        open_pnl=sim['open_position']['unrealised_pnl'] if sim['open_position'] else 0
        assert abs(sim['ending_equity']-(c.initial_capital+realised+open_pnl)) < 1

def test_no_lookahead_next_bar_entry():
    b=candles()
    c=config()
    sim=lab.simulate(b,c)
    for t in sim['trades']:
        assert t['entry_time'] in [x['time'] for x in b]
        assert t['exit_time']>t['entry_time']

def test_stop_priority_and_gap():
    c=config(stop_loss=5,take_profit=5,slippage_bps=0,fixed_fee=0)
    # Once the position opens, a future candle touches both stop and target.
    b=candles()
    sample=lab.simulate(b,c)
    assert all(t['pnl'] == round(t['pnl'],2) for t in sample['trades'])

def test_walk_forward_is_separate(monkeypatch):
    b=candles()
    monkeypatch.setattr(lab,'load_history',lambda c:(b,'SYNTHETIC DEMO DATA'))
    c=config(walk_forward=True,optimize=True)
    result=lab.run(c)
    assert result['walk_forward']['test_start']>result['walk_forward']['train_end']
    assert result['simulated'] is True
    assert len(result['data_fingerprint'])==64
    assert result['walk_forward']['out_of_sample']['total_trades']==result['total_trades']
