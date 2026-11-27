"""Deterministic tests for GOBULL's server-side OCO virtual exit logic."""
import tempfile
from pathlib import Path
import pytest
from app import storage, market

@pytest.fixture
def setup(monkeypatch):
    monkeypatch.setattr(storage,'DATABASE_PATH',str(Path(tempfile.mkdtemp())/'bracket.db'))
    storage.init_db()
    token=storage.register('bracket-test@example.com','Bracket Tester','secretPassword123')
    uid=storage.get_user(token)['id']
    current={'value':100.0,'stale':False}
    monkeypatch.setattr(market,'price',lambda s:current['value'])
    monkeypatch.setattr(market,'quote',lambda s:{'ltp':current['value'],'stale':current['stale'],'symbol':s})
    return uid,current

def bracket(uid):
    return storage.brackets_for_user(uid)[0]

def quantity(uid):
    with storage.conn() as c:
        result=c.execute('SELECT qty FROM positions WHERE user_id=? AND symbol=?',(uid,'RELIANCE')).fetchone()
        return result['qty'] if result else 0

def test_stop_loss_closes_once_and_target_cannot_double_exit(setup):
    uid,price=setup
    order=storage.place_order(uid,'RELIANCE','BUY',5,stop_loss=95,take_profit=110)
    assert order['status']=='FILLED'
    assert bracket(uid)['status']=='ACTIVE'
    price['value']=94
    storage.process_brackets()
    assert quantity(uid)==0
    b=bracket(uid)
    assert b['status']=='CLOSED' and b['exit_reason']=='STOP_LOSS' and b['remaining_qty']==0
    with storage.conn() as c:
        e=c.execute('SELECT * FROM orders WHERE id=?',(b['exit_order_id'],)).fetchone()
        assert (e['status'],e['side'],e['qty'],e['fill_price'])==('FILLED','SELL',5,94)
        before=c.execute('SELECT COUNT(*) FROM orders').fetchone()[0]
    price['value']=112
    storage.process_brackets()
    with storage.conn() as c:
        assert c.execute('SELECT COUNT(*) FROM orders').fetchone()[0]==before

def test_target_closes_and_manual_close_cancels_other_bracket(setup):
    uid,price=setup
    storage.place_order(uid,'RELIANCE','BUY',4,stop_loss=90,take_profit=110)
    price['value']=111
    storage.process_brackets()
    assert bracket(uid)['exit_reason']=='TAKE_PROFIT'
    storage.place_order(uid,'RELIANCE','BUY',3,stop_loss=90,take_profit=120)
    storage.place_order(uid,'RELIANCE','SELL',3)
    assert quantity(uid)==0
    assert bracket(uid)['status']=='CANCELLED'
    price['value']=85
    storage.process_brackets()
    assert quantity(uid)==0

def test_waiting_entry_arms_after_fill(setup):
    uid,price=setup
    order=storage.place_order(uid,'RELIANCE','BUY',2,'LIMIT',90,stop_loss=85,take_profit=110)
    assert order['status']=='PENDING'
    assert bracket(uid)['status']=='WAITING'
    price['value']=89
    storage.process_brackets()
    assert bracket(uid)['status']=='WAITING'
    storage.process_pending()
    assert bracket(uid)['status']=='ACTIVE'
    price['value']=111
    storage.process_brackets()
    assert bracket(uid)['status']=='CLOSED' and quantity(uid)==0

def test_cancel_and_invalid_levels(setup):
    uid,price=setup
    with pytest.raises(ValueError): storage.place_order(uid,'RELIANCE','BUY',1,stop_loss=101)
    with pytest.raises(ValueError): storage.place_order(uid,'RELIANCE','BUY',1,take_profit=float('nan'))
    storage.place_order(uid,'RELIANCE','BUY',2,stop_loss=95)
    bid=bracket(uid)['id']
    storage.cancel_bracket(uid,bid)
    price['value']=90
    storage.process_brackets()
    assert quantity(uid)==2
    assert bracket(uid)['status']=='CANCELLED'

def test_multiple_brackets_and_position_reconciliation(setup):
    uid,price=setup
    storage.place_order(uid,'RELIANCE','BUY',3,stop_loss=95,take_profit=110)
    storage.place_order(uid,'RELIANCE','BUY',2,stop_loss=90,take_profit=115)
    storage.place_order(uid,'RELIANCE','SELL',4)
    assert quantity(uid)==1
    active=storage.brackets_for_user(uid)
    assert sum(b['remaining_qty'] for b in active if b['status']=='ACTIVE')==1
    price['value']=80
    storage.process_brackets()
    assert quantity(uid)==0

def test_stale_prices_do_not_trigger_exit(setup):
    uid,price=setup
    storage.place_order(uid,'RELIANCE','BUY',1,stop_loss=95)
    price['value']=80;price['stale']=True
    storage.process_brackets()
    assert quantity(uid)==1
    price['stale']=False
    storage.process_brackets()
    assert quantity(uid)==0

def test_pending_cancel_blocks_future_activation(setup):
    uid,price=setup
    order=storage.place_order(uid,'RELIANCE','BUY',1,'LIMIT',90,stop_loss=85)
    with storage.transaction() as c:
        c.execute("UPDATE orders SET status='CANCELLED' WHERE id=?",(order['id'],))
        c.execute("UPDATE brackets SET status='CANCELLED',remaining_qty=0 WHERE entry_order_id=?",(order['id'],))
    price['value']=80
    storage.process_pending();storage.process_brackets()
    assert quantity(uid)==0
    assert bracket(uid)['status']=='CANCELLED'

def test_rejected_bracket_when_limit_fill_passes_stop(setup):
    uid,price=setup
    storage.place_order(uid,'RELIANCE','BUY',1,'LIMIT',98,stop_loss=96)
    price['value']=95
    storage.process_pending()
    assert quantity(uid)==0
    assert bracket(uid)['status']=='REJECTED'

def test_authenticated_bracket_api_and_user_isolation(setup):
    from fastapi.testclient import TestClient
    from app.main import app
    uid,price=setup
    token=storage.issue_session(uid)
    h={'Authorization':'Bearer '+token}
    with TestClient(app) as c:
        response=c.post('/api/orders',headers=h,json={'symbol':'RELIANCE','side':'BUY','qty':2,'stop_loss':95,'take_profit':105})
        assert response.status_code==200,response.text
        assert response.json()['bracket']['status']=='ACTIVE'
        assert c.get('/api/brackets').status_code==401
        listed=c.get('/api/brackets',headers=h)
        assert listed.status_code==200 and len(listed.json())==1
        bid=listed.json()[0]['id']
        other_token=storage.register('second-bracket@example.com','Other Trader','anotherPassword123')
        outsider={'Authorization':'Bearer '+other_token}
        assert c.get('/api/brackets',headers=outsider).json()==[]
        assert c.post(f'/api/brackets/{bid}/cancel',headers=outsider).status_code==400
        assert c.post(f'/api/brackets/{bid}/cancel',headers=h).json()['ok'] is True
        assert c.get('/api/brackets',headers=h).json()[0]['status']=='CANCELLED'
