"""Security regression checks for cookie sessions, CSRF and admin isolation."""
import tempfile
from pathlib import Path
from fastapi.testclient import TestClient
from app import storage
from app.main import app

BROWSER={'user-agent':'Mozilla/5.0 Security Regression Browser'}

def test_secure_browser_session_and_csrf(monkeypatch):
    with tempfile.TemporaryDirectory() as td:
        monkeypatch.setattr(storage,'DATABASE_PATH',str(Path(td)/'secure.db'))
        with TestClient(app) as client:
            r=client.post('/api/auth/register',headers=BROWSER,json={'email':'alice@example.test','name':'Alice User','password':'a-different-password-123'})
            assert r.status_code==200,r.text
            assert r.json()['token'] is None or r.json()['token']
            assert 'httponly' in r.headers['set-cookie'].lower()
            assert 'gb_session' in client.cookies
            assert client.get('/api/me').json()['role']=='admin'
            blocked=client.post('/api/community/join',headers=BROWSER)
            assert blocked.status_code==403
            csrf=client.cookies.get('gb_csrf')
            permitted=client.post('/api/community/join',headers={**BROWSER,'X-GB-CSRF':csrf})
            assert permitted.status_code==200,permitted.text
            assert client.get('/api/health').headers['x-frame-options']=='DENY'
            assert "script-src 'self'" in client.get('/').headers['content-security-policy']
            assert client.post('/api/community/join',headers={**BROWSER,'Origin':'https://attacker.example','X-GB-CSRF':csrf}).status_code==403
            assert client.post('/api/auth/logout',headers={**BROWSER,'X-GB-CSRF':csrf}).status_code==200
            assert client.get('/api/me').status_code==401

def test_protected_first_admin_bootstrap(monkeypatch):
    with tempfile.TemporaryDirectory() as td:
        monkeypatch.setattr(storage,'DATABASE_PATH',str(Path(td)/'bootstrap.db'))
        monkeypatch.setenv('ADMIN_BOOTSTRAP_KEY','this-is-a-long-random-example-bootstrap-key')
        storage.init_db()
        try:
            storage.register('intruder@example.test','Intruder','password123456')
            assert False,'bootstrap registration without key succeeded'
        except PermissionError: pass
        with storage.conn() as c:
            assert c.execute('select count(*) from users').fetchone()[0]==0
        token=storage.register('owner@example.test','Owner','password123456',bootstrap_key='this-is-a-long-random-example-bootstrap-key')
        assert storage.get_user(token)['role']=='admin'
        token2=storage.register('member@example.test','Member','password123456')
        assert storage.get_user(token2)['role']=='user'
