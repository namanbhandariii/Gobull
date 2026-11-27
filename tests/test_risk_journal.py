"""Server-side personal risk gates and journal integration regression tests."""
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from app import storage, market, futures, main, risk_journal

@pytest.fixture
def env(monkeypatch,tmp_path):
    monkeypatch.setattr(storage,'DATABASE_PATH',str(tmp_path/'risk_test.db'))
    storage.init_db();futures.schema()
    prices={'RELIANCE':100.0}
    monkeypatch.setattr(market,'price',lambda symbol:prices.get(symbol,100.0))
    monkeypatch.setattr(market,'quote',lambda symbol:{'symbol':symbol,'ltp':prices.get(symbol,100.0),'stale':False})
    uid=storage.get_user(storage.register('risk@example.com','Risk Trader','PasswordHere123'))['id']
    return uid,prices


def test_personal_require_stop_and_exit_unblocked(env):
    uid,prices=env
    risk_journal.update_settings(uid,'equity',{'enabled':True,'require_stop_loss':True})
    with pytest.raises(ValueError,match='requires an entry stop'):
        storage.place_order(uid,'RELIANCE','BUY',10)
    order=storage.place_order(uid,'RELIANCE','BUY',10,stop_loss=95)
    assert order['status']=='FILLED'
    assert risk_journal.list_trades(uid)['open_lots'][0]['remaining']==10
    prices['RELIANCE']=90
    storage.place_order(uid,'RELIANCE','SELL',10)
    trades=risk_journal.list_trades(uid)['trades']
    assert len(trades)==1
    assert trades[0]['qty']==10 and trades[0]['net_pnl']==-100
    assert risk_journal.list_trades(uid)['open_lots']==[]
    risk_journal.update_settings(uid,'equity',{'max_daily_loss':50})
    with pytest.raises(ValueError,match='daily realised loss'):
        storage.place_order(uid,'RELIANCE','BUY',1,stop_loss=85)


def test_risk_gate_size_daily_and_note_isolation(env):
    uid,prices=env
    other=storage.get_user(storage.register('other@example.com','Other Trader','PasswordHere123'))['id']
    risk_journal.update_settings(uid,'equity',{'enabled':True,'max_order_notional':300,'max_trades_per_day':1})
    with pytest.raises(ValueError,match='notional'):
        storage.place_order(uid,'RELIANCE','BUY',4)
    storage.place_order(uid,'RELIANCE','BUY',2)
    with pytest.raises(ValueError,match='daily trade count'):
        storage.place_order(uid,'RELIANCE','BUY',1)
    storage.place_order(uid,'RELIANCE','SELL',2)
    trade=risk_journal.list_trades(uid)['trades'][0]
    assert risk_journal.update_trade(uid,trade['id'],{'notes':'Used a simple pullback','setup':'pullback'})['notes']=='Used a simple pullback'
    with pytest.raises(ValueError,match='not found'):
        risk_journal.update_trade(other,trade['id'],{'notes':'hijacked'})
    assert risk_journal.list_trades(other)['trades']==[]
    assert risk_journal.risk_status(other,'equity')['settings']['enabled'] is False


def test_cost_basis_matches_account_realized(env):
    uid,prices=env
    storage.place_order(uid,'RELIANCE','BUY',3)
    prices['RELIANCE']=110
    storage.place_order(uid,'RELIANCE','BUY',3)
    prices['RELIANCE']=120
    storage.place_order(uid,'RELIANCE','SELL',2)
    trades=risk_journal.list_trades(uid)['trades']
    assert len(trades)==1
    assert abs(trades[0]['entry_price']-105)<1e-6
    assert abs(trades[0]['gross_pnl']-30)<1e-6
    assert storage.account_snapshot(uid)['realized_pnl']==30


def test_futures_risk_gate_records_fees_and_short(env,monkeypatch):
    uid,_=env
    monkeypatch.setattr(futures,'synthetic_quote',lambda symbol,**kw:{'ltp':100.,'stale':False,'source':'synthetic','symbol':symbol})
    contract=futures.demo_contracts()[0]
    risk_journal.update_settings(uid,'futures',{'enabled':True,'require_stop_loss':True})
    with pytest.raises(ValueError,match='requires an entry stop'):
        futures.trade(uid,contract['symbol'],'SELL',1)
    futures.trade(uid,contract['symbol'],'SELL',1,stop_loss=110)
    monkeypatch.setattr(futures,'synthetic_quote',lambda symbol,**kw:{'ltp':90.,'stale':False,'source':'synthetic','symbol':symbol})
    futures.trade(uid,contract['symbol'],'BUY',1)
    closed=risk_journal.list_trades(uid,'futures')['trades']
    assert len(closed)==1 and closed[0]['direction']=='SHORT'
    assert closed[0]['fees']>0 and closed[0]['net_pnl']>0


def test_api_risk_and_journal(env):
    uid,_=env
    token=storage.issue_session(uid)
    with TestClient(main.app) as client:
        headers={'Authorization':'Bearer '+token}
        assert client.get('/api/risk/equity',headers=headers).status_code==200
        assert client.put('/api/risk/equity',headers=headers,json={'enabled':True,'max_open_positions':3}).json()['settings']['max_open_positions']==3
        assert client.put('/api/risk/equity',headers=headers,json={'max_daily_loss':-2}).status_code==400
        assert client.get('/api/journal',headers=headers).json()['trades']==[]
        assert client.get('/api/journal/analytics',headers=headers).json()['sample_size']==0
        assert client.get('/api/risk/equity').status_code==401

def test_pending_order_is_checked_at_fill_not_only_submission(env):
    uid,prices=env
    pending=storage.place_order(uid,'RELIANCE','BUY',2,'LIMIT',90)
    assert pending['status']=='PENDING'
    risk_journal.update_settings(uid,'equity',{'enabled':True,'max_order_notional':100})
    prices['RELIANCE']=89
    storage.process_pending()
    with storage.conn() as c:
        row=c.execute('SELECT status FROM orders WHERE id=?',(pending['id'],)).fetchone()
        assert row['status']=='REJECTED'
    assert risk_journal.list_trades(uid)['open_lots']==[]


def test_csv_export_is_authenticated_and_cannot_spreadsheet_inject(env):
    uid,prices=env
    storage.place_order(uid,'RELIANCE','BUY',1)
    prices['RELIANCE']=110
    storage.place_order(uid,'RELIANCE','SELL',1)
    trade=risk_journal.list_trades(uid)['trades'][0]
    risk_journal.update_trade(uid,trade['id'],{'notes':'=HYPERLINK("https://malicious.test")'})
    token=storage.issue_session(uid)
    with TestClient(main.app) as client:
        assert client.get('/api/journal/export.csv').status_code==401
        result=client.get('/api/journal/export.csv',headers={'Authorization':'Bearer '+token})
        assert result.status_code==200
        assert result.headers['content-type'].startswith('text/csv')
        assert "'=HYPERLINK" in result.text
