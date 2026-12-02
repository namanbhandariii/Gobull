"""Tests for Free vs Pro (Paid) tier separation, limits, and admin plan management."""
import tempfile
import time
from pathlib import Path
from fastapi.testclient import TestClient
from app import backtest_lab, main as app_main, storage
from app.ai_providers import gemini_provider
from app.main import app


def _register(client, email, name='Trader'):
    r = client.post('/api/auth/register', json={'email': email, 'name': name, 'password': 'safePassword123'})
    assert r.status_code == 200, r.text
    return {'Authorization': 'Bearer ' + r.json()['token']}, r.json()['user']


def test_free_vs_pro_entitlements_and_admin_management(monkeypatch):
    monkeypatch.setenv('MARKET_DATA_MODE', 'demo')
    monkeypatch.setenv('GOBULL_AI_PROVIDER', 'gemini')
    monkeypatch.setenv('GOBULL_AI_ENABLED', 'true')
    monkeypatch.setenv('GEMINI_API_KEY', 'mock-key')

    gemini_calls = []
    monkeypatch.setattr(
        gemini_provider,
        'generate_educational_answer',
        lambda q: (gemini_calls.append(q) or 'Gemini educational answer on RSI.', 'gemini-3-flash-preview'),
    )

    with tempfile.TemporaryDirectory() as td:
        monkeypatch.setattr(storage, 'DATABASE_PATH', str(Path(td) / 'tiers.db'))
        with TestClient(app) as client:
            h_admin, u_admin = _register(client, 'admin@tiers.test', 'Admin')
            h_user, u_user = _register(client, 'free@tiers.test', 'Free User')

            assert u_admin['role'] == 'admin'
            assert u_user['role'] == 'user'
            assert u_user['plan'] == 'free'
            assert client.get('/api/account', headers=h_user).json()['starting_balance'] == 1_000_000

            # Free user CAN access Futures Terminal
            assert client.get('/api/futures/contracts', headers=h_user).status_code == 200

            # Free user is blocked from 7-Day Market Replay
            assert client.get('/api/replay/status', headers=h_user).status_code == 403

            # Free user Sarvam is Offline Education only (never calls Gemini) and limited to 5/hour
            st_free = client.get('/api/sarvam/status', headers=h_user).json()
            assert st_free['mode'] == 'offline_education'
            assert st_free['rate_limit_per_hour'] == 5
            for _ in range(5):
                r = client.post('/api/sarvam/ask', headers=h_user, json={'question': 'What is RSI?'})
                assert r.status_code == 200 and r.json()['mode'] == 'offline_education'
            assert not gemini_calls
            assert client.post('/api/sarvam/ask', headers=h_user, json={'question': 'What is RSI?'}).status_code == 429

            # Free user gets 2 backtests/month on /api/lab/backtest; 3rd is 403
            monkeypatch.setattr(backtest_lab, 'run', lambda cfg: {'symbol': cfg.symbol, 'candles': 100, 'equity_curve': [], 'trades': []})
            bt_payload = {'symbol': 'RELIANCE', 'timeframe': '1d', 'start': '2023-01-01', 'end': '2024-01-01'}
            assert client.post('/api/lab/backtest', headers=h_user, json=bt_payload).status_code == 200
            assert client.post('/api/lab/backtest', headers=h_user, json=bt_payload).status_code == 200
            assert client.post('/api/lab/backtest', headers=h_user, json=bt_payload).status_code == 403

            # Non-admin cannot access admin user management
            assert client.get('/api/admin/users', headers=h_user).status_code == 403
            assert client.put(f"/api/admin/users/{u_user['id']}/plan", headers=h_user, json={'plan': 'pro'}).status_code == 403

            # Admin lists users and upgrades free user to Pro (30 days)
            users_list = client.get('/api/admin/users', headers=h_admin).json()
            assert len(users_list) == 2
            up = client.put(f"/api/admin/users/{u_user['id']}/plan", headers=h_admin, json={'plan': 'pro', 'days': 30})
            assert up.status_code == 200
            assert up.json()['plan'] == 'pro'
            assert up.json()['plan_expires_at'] > int(time.time())

            # Pro user now has 1 Cr capital, Market Replay, unlimited Backtesting, and Gemini Sarvam (30/hr)
            assert client.get('/api/account', headers=h_user).json()['starting_balance'] == 10_000_000
            assert client.get('/api/replay/status', headers=h_user).status_code == 200
            assert client.post('/api/lab/backtest', headers=h_user, json=bt_payload).status_code == 200

            st_pro = client.get('/api/sarvam/status', headers=h_user).json()
            assert st_pro['mode'] == 'gemini_education'
            assert st_pro['rate_limit_per_hour'] == 5
            r_gem = client.post('/api/sarvam/ask', headers=h_user, json={'question': 'What is RSI?'})
            assert r_gem.status_code == 200 and r_gem.json()['mode'] == 'gemini_education'
            assert len(gemini_calls) == 1

            # Expired Pro plan automatically reverts to Free
            with storage.transaction() as c:
                c.execute('UPDATE users SET plan_expires_at=? WHERE id=?', (int(time.time()) - 10, u_user['id']))
            assert client.get('/api/me', headers=h_user).json()['plan'] == 'free'
            assert client.get('/api/replay/status', headers=h_user).status_code == 403

            # Production disables self-service demo-upgrade
            monkeypatch.setattr(app_main, 'PRODUCTION', True)
            assert client.post('/api/subscriptions/demo-upgrade', headers=h_user).status_code == 403


def test_forgot_reset_password_delete_account_and_pro_price(monkeypatch):
    monkeypatch.setenv('MARKET_DATA_MODE', 'demo')
    with tempfile.TemporaryDirectory() as tmp:
        monkeypatch.setattr(storage, 'DATABASE_PATH', str(Path(tmp) / 'account_flows.db'))
        storage.init_db()
        with TestClient(app) as client:
            plans = client.get('/api/plans').json()
            pro = next(p for p in plans if p['id'] == 'pro')
            assert pro['price'] is None
            assert pro['price_label'] == 'Coming Soon'

            _register(client, 'admin_keep@example.com', 'Admin')
            hdr, _ = _register(client, 'user_del@example.com', 'User')

            # Forgot password -> reset password -> login with new password
            fp = client.post('/api/auth/forgot-password', json={'email': 'user_del@example.com'})
            assert fp.status_code == 200
            tok = fp.json()['dev_reset_token']
            assert tok

            rp = client.post('/api/auth/reset-password', json={'token': tok, 'new_password': 'newSafePassword999'})
            assert rp.status_code == 200

            # Old password rejected, new password succeeds
            assert client.post('/api/auth/login', json={'email': 'user_del@example.com', 'password': 'safePassword123'}).status_code == 401
            lg = client.post('/api/auth/login', json={'email': 'user_del@example.com', 'password': 'newSafePassword999'})
            assert lg.status_code == 200
            new_hdr = {'Authorization': 'Bearer ' + lg.json()['token']}

            # Delete account requires correct password
            assert client.request('DELETE', '/api/account', headers=new_hdr, json={'password': 'wrong'}).status_code == 403
            del_r = client.request('DELETE', '/api/account', headers=new_hdr, json={'password': 'newSafePassword999'})
            assert del_r.status_code == 200
            assert client.get('/api/me', headers=new_hdr).status_code == 401
