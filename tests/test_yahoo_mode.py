"""Offline tests: no network access or third-party API required."""
import time
from fastapi.testclient import TestClient
from app import yahoo_data, market
from app.main import app


def test_symbol_mapping_and_quote_cache(monkeypatch):
    monkeypatch.setenv('MARKET_DATA_MODE', 'yfinance')
    with yahoo_data._lock:
        yahoo_data._quotes.clear()
    assert yahoo_data.symbol_to_yahoo('RELIANCE') == 'RELIANCE.NS'
    assert yahoo_data.symbol_to_yahoo('NIFTY50') == '^NSEI'
    assert market.status()['mode'] == 'yfinance'
    try:
        market.quote('RELIANCE')
        assert False, 'Must never invent a synthetic quote'
    except yahoo_data.PriceUnavailable:
        pass
    assert yahoo_data.ingest('RELIANCE.NS', 1512.25, int(time.time()), prev_close=1500)
    quote = market.quote('RELIANCE')
    assert quote['simulated'] is False
    assert quote['ltp'] == 1512.25
    assert quote['change_pct'] == .82
    assert not quote['stale']
    assert market.price('RELIANCE') == 1512.25
    assert not yahoo_data.ingest('RELIANCE.NS', -99)
    with yahoo_data._lock:
        yahoo_data._quotes['RELIANCE']['as_of'] = int(time.time())-500
    assert market.quote('RELIANCE')['stale'] is True
    try:
        market.price('RELIANCE')
        assert False, 'Stale prices must never fill virtual orders'
    except yahoo_data.PriceUnavailable:
        pass
    try:
        market.option_chain('NIFTY50')
        assert False, 'Options must not silently use demo values'
    except ValueError:
        pass


def test_websocket_auth_and_market_status(monkeypatch):
    monkeypatch.setenv('MARKET_DATA_MODE', 'demo')
    with TestClient(app) as client:
        with client.websocket_connect('/ws/market') as ws:
            ws.send_json({'token':'invalid'})
            from starlette.websockets import WebSocketDisconnect
            try:
                ws.receive_json()
                assert False
            except WebSocketDisconnect as ex:
                assert ex.code == 1008
        response=client.post('/api/auth/register',json={'email':'websocket@example.com','name':'Web Socket','password':'SafePassword456'})
        assert response.status_code==200
        token=response.json()['token']
        assert client.get('/api/market/status',headers={'Authorization':'Bearer '+token}).json()['mode']=='demo'
        with client.websocket_connect('/ws/market') as ws:
            ws.send_json({'token': token,'symbols':['RELIANCE']})
            first=ws.receive_json()
            assert first['mode']=='demo'
            assert any(item['symbol']=='RELIANCE' for item in first['quotes'])
