"""Run with: python -m pytest -q"""
import os, tempfile
from pathlib import Path
os.environ['DATABASE_PATH']=str(Path(tempfile.mkdtemp())/'test.db')
from fastapi.testclient import TestClient
from app.main import app


def register(client,email='demo@example.com'):
    r=client.post('/api/auth/register',json={'email':email,'name':'Demo Trader','password':'safePassword123'})
    assert r.status_code==200,r.text
    return {'Authorization':'Bearer '+r.json()['token']}

def test_complete_user_journey():
    with TestClient(app) as c:
        h=register(c)
        assert c.get('/api/account',headers=h).json()['balance']==1000000
        assert c.get('/api/market/overview',headers=h).json()['simulated'] is True
        q=c.get('/api/market/quote/RELIANCE',headers=h).json()['ltp']
        buy=c.post('/api/orders',headers=h,json={'symbol':'RELIANCE','side':'BUY','qty':2})
        assert buy.status_code==200,buy.text
        assert buy.json()['status']=='FILLED'
        account=c.get('/api/account',headers=h).json()
        assert len(account['positions'])==1
        assert account['margin_used']==2*q
        sell=c.post('/api/orders',headers=h,json={'symbol':'RELIANCE','side':'SELL','qty':2})
        assert sell.status_code==200,sell.text
        assert not c.get('/api/account',headers=h).json()['positions']
        pending=c.post('/api/orders',headers=h,json={'symbol':'RELIANCE','side':'BUY','qty':1,'order_type':'LIMIT','limit_price':1})
        assert pending.status_code==200 and pending.json()['status']=='PENDING'
        assert c.post('/api/orders/'+str(pending.json()['id'])+'/cancel',headers=h).status_code==200
        assert c.post('/api/orders',headers=h,json={'symbol':'NIFTY50','side':'BUY','qty':1}).status_code==400
        assert c.post('/api/orders',headers=h,json={'symbol':'RELIANCE','side':'SELL','qty':5}).status_code==400
        parsed=c.post('/api/strategies/interpret',headers=h,json={'prompt':'Create a TCS strategy with 9 EMA and 21 EMA, RSI above 55, stop loss 1% and target 2% on 5 min charts'})
        assert parsed.status_code==200,parsed.text
        rules=parsed.json()
        assert (rules['fast'],rules['slow'],rules['rsi_threshold'],rules['symbol'])==(9,21,55,'TCS')
        save=c.post('/api/strategies',headers=h,json=rules)
        assert save.status_code==200,save.text
        sid=save.json()['id']
        assert c.post(f'/api/strategies/{sid}/backtest',headers=h).status_code==403
        assert c.post('/api/subscriptions/demo-upgrade',headers=h).status_code==200
        a=c.get('/api/account',headers=h).json()
        assert a['starting_balance']==10000000
        bt=c.post(f'/api/strategies/{sid}/backtest',headers=h)
        assert bt.status_code==200,bt.text
        result=bt.json()
        assert len(result['equity_curve'])>50
        assert result['simulated']
        assert c.post(f'/api/strategies/{sid}/automate',headers=h,json={'enabled':True}).status_code==200
        h2=register(c,'second@example.com')
        assert c.get('/api/orders',headers=h2).json()==[]
        assert c.get(f'/api/backtests/{result["id"]}',headers=h2).status_code==404
        assert c.get('/api/admin/stats',headers=h2).status_code==403
        assert c.get('/api/account').status_code==401
        assert c.get('/').status_code==200
        assert c.head('/').status_code==200
        assert c.head('/api/health').status_code==200

def test_options_and_lot_rules():
    with TestClient(app) as c:
        h=register(c,'option@example.com')
        chain=c.get('/api/market/options/NIFTY50',headers=h)
        assert chain.status_code==200
        opt=chain.json()['rows'][7]['ce']['symbol']
        invalid=c.post('/api/orders',headers=h,json={'symbol':opt,'side':'BUY','qty':1})
        assert invalid.status_code==400
        valid=c.post('/api/orders',headers=h,json={'symbol':opt,'side':'BUY','qty':65})
        assert valid.status_code==200,valid.text
