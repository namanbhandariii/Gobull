from fastapi.testclient import TestClient
from app import main, storage
import pytest

@pytest.fixture
def client(monkeypatch,tmp_path):
    monkeypatch.setattr(storage,'DATABASE_PATH',str(tmp_path/'web.db'))
    with TestClient(main.app) as c:
        r=c.post('/api/auth/register',json={'email':'futuresweb@example.com','name':'Futures Test','password':'SecureDemoPass42'})
        assert r.status_code==200, r.text
        token=r.json()['token']
        c.headers.update({'Authorization':f'Bearer {token}'})
        yield c

def test_futures_routes_and_ownership(client):
    resp=client.get('/api/futures/contracts')
    assert resp.status_code==200
    sym=resp.json()['contracts'][0]['symbol']
    assert 'synthetic' in resp.json()['source']
    assert client.get('/api/futures/quote/'+sym).status_code==200
    assert client.get('/api/futures/account').json()['cash']==1000000.0
    response=client.post('/api/futures/orders',json={'symbol':sym,'side':'BUY','lots':1})
    assert response.status_code==200, response.text
    assert client.get('/api/futures/account').json()['positions'][0]['lots']==1
    assert client.post('/api/futures/orders',json={'symbol':sym,'side':'SELL','lots':1}).status_code==200
    assert not client.get('/api/futures/account').json()['positions']
    assert client.post('/api/futures/orders',json={'symbol':'NOT-A-FUTURES','side':'BUY','lots':1}).status_code==400

def test_futures_routes_require_login(client):
    client.headers.pop('Authorization')
    assert client.get('/api/futures/account').status_code==401
    assert client.get('/api/futures/contracts').status_code==401
    assert client.post('/api/futures/orders',json={'symbol':'NOT-A-FUTURES','side':'BUY','lots':1}).status_code==401
