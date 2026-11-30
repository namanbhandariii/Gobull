"""Tests for Market Academy progress persistence and static module serving."""
import tempfile
from pathlib import Path
from fastapi.testclient import TestClient
from app import storage
from app.main import app


def test_academy_progress_persistence_and_static_assets(monkeypatch):
    monkeypatch.setenv('MARKET_DATA_MODE', 'demo')
    with tempfile.TemporaryDirectory() as tmp:
        monkeypatch.setattr(storage, 'DATABASE_PATH', str(Path(tmp) / 'academy.db'))
        storage.init_db()
        with TestClient(app) as client:
            # Unauthenticated access is blocked
            assert client.get('/api/academy/progress').status_code == 401

            reg = client.post('/api/auth/register', json={
                'email': 'academy@example.com',
                'name': 'Learner',
                'password': 'safePassword123',
            })
            assert reg.status_code == 200, reg.text
            hdr = {'Authorization': 'Bearer ' + reg.json()['token']}

            # Initially empty
            r0 = client.get('/api/academy/progress', headers=hdr)
            assert r0.status_code == 200
            assert r0.json()['items'] == []

            # Save explored progress
            r1 = client.post('/api/academy/progress', headers=hdr, json={
                'scenario_id': 'rsi-bullish-divergence',
                'explored': True,
                'completed': False,
                'last_candle': 42,
                'mode': 'guided',
            })
            assert r1.status_code == 200, r1.text
            assert r1.json()['item']['explored'] == 1
            assert r1.json()['item']['completed'] == 0

            # Update to completed + challenge answer
            r2 = client.post('/api/academy/progress', headers=hdr, json={
                'scenario_id': 'rsi-bullish-divergence',
                'explored': True,
                'completed': True,
                'last_candle': 75,
                'challenge_answered': 'Bullish reversal develops as selling momentum fades',
                'mode': 'observation',
            })
            assert r2.status_code == 200, r2.text
            item = r2.json()['item']
            assert item['completed'] == 1
            assert item['last_candle'] == 75
            assert item['mode'] == 'observation'

            # Persisted on GET
            r3 = client.get('/api/academy/progress', headers=hdr)
            assert r3.status_code == 200
            assert len(r3.json()['items']) == 1
            assert r3.json()['items'][0]['scenario_id'] == 'rsi-bullish-divergence'

            # Verify Market Academy static assets are served
            for asset in (
                '/static/academy.css',
                '/static/academy-engine.js',
                '/static/academy-scenarios-1.js',
                '/static/academy-scenarios-2.js',
                '/static/academy-chart.js',
                '/static/academy.js',
            ):
                resp = client.get(asset)
                assert resp.status_code == 200, asset
