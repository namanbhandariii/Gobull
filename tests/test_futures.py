import importlib
import math
import time
import pytest
from app import futures, storage

@pytest.fixture
def db(monkeypatch,tmp_path):
    monkeypatch.setattr(storage,'DATABASE_PATH',str(tmp_path/'futures.db'))
    storage.init_db()
    futures.schema()
    storage.register('fut1@example.org','Futures User','strongPassword42')
    storage.register('fut2@example.org','Other User','strongPassword42')
    return 1,2

def test_contracts_are_explicitly_synthetic():
    contracts=futures.demo_contracts()
    assert contracts
    assert all(x['exchange']=='DEMO' and x['source']=='synthetic' for x in contracts)
    assert all(x['lot_size']>0 and x['expiry'] for x in contracts)
    assert all(futures.synthetic_quote(x['symbol'])['simulated'] for x in contracts)
    with pytest.raises(ValueError):futures.synthetic_quote('NIFTY50')

def test_long_buy_sell_and_isolation(db):
    uid,other=db
    sym=futures.demo_contracts()[0]['symbol']
    before=futures.snapshot(uid)
    assert before['cash']==1_000_000
    out=futures.trade(uid,sym,'BUY',1)
    assert out['status']=='FILLED' and out['fill_price']>0
    s=futures.snapshot(uid)
    assert len(s['positions'])==1 and s['margin_used']>0
    assert not futures.snapshot(other)['positions']
    closed=futures.trade(uid,sym,'SELL',1)
    assert not futures.snapshot(uid)['positions']
    assert closed['fee']>0
    assert len(futures.snapshot(uid)['orders'])==2

def test_short_cover_and_margin_limit(db):
    uid,_=db
    sym=next(x['symbol'] for x in futures.demo_contracts() if x['underlying']=='BANKNIFTY')
    out=futures.trade(uid,sym,'SELL',1)
    assert futures.snapshot(uid)['positions'][0]['lots']==-1
    futures.trade(uid,sym,'BUY',1)
    assert futures.snapshot(uid)['positions']==[]
    with pytest.raises(ValueError,match='margin'):
        futures.trade(uid,sym,'BUY',20)

def test_protection_validation_and_auto_exit(db,monkeypatch):
    uid,_=db
    sym=next(x['symbol'] for x in futures.demo_contracts() if x['underlying']=='SBIN')
    px=futures.synthetic_quote(sym)['ltp']
    futures.trade(uid,sym,'BUY',1,stop_loss=px*.9,take_profit=px*1.1)
    assert futures.snapshot(uid)['protection']
    with pytest.raises(ValueError):futures.set_protection(uid,sym,px*2,None)
    original=futures.synthetic_quote
    def drop(symbol,now=None):
        q=original(symbol,now);q['ltp']=px*.8;return q
    monkeypatch.setattr(futures,'synthetic_quote',drop)
    assert futures.check_exits()==1
    assert not futures.snapshot(uid)['positions']
    assert not futures.snapshot(uid)['protection']
    assert futures.snapshot(uid)['orders'][0]['source']=='auto-stop'
    assert futures.check_exits()==0

def test_invalid_inputs(db):
    uid,_=db
    sym=futures.demo_contracts()[0]['symbol']
    for bad in [0,-1,21,1.5,True]:
        with pytest.raises(ValueError):futures.trade(uid,sym,'BUY',bad)
    for bad in [float('nan'),float('inf'),-1]:
        with pytest.raises(ValueError):futures.trade(uid,sym,'BUY',1,stop_loss=bad)
    with pytest.raises(ValueError):futures.trade(uid,'NIFTY50','BUY',1)
