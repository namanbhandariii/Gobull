"""Offline regression tests for replay boundaries and seven-day deletion."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from app import replay, storage


def test_retention_boundary_and_prune(tmp_path,monkeypatch):
    monkeypatch.setattr(storage,'DATABASE_PATH',str(tmp_path/'replay_test.db'))
    storage.init_db();replay.schema()
    now=datetime(2026,11,25,12,0,tzinfo=ZoneInfo('Asia/Kolkata'))
    assert replay.oldest_day(now).isoformat()=='2026-11-19'
    assert replay.validate_day('2026-11-19',now).isoformat()=='2026-11-19'
    for bad in ('2026-11-18','2026-11-26'):
        try: replay.validate_day(bad,now)
        except ValueError: pass
        else: assert False,'Expected invalid replay date'
    with storage.transaction() as c:
        c.execute("INSERT INTO users(email,name,password_hash,created_at) VALUES('u@sample.io','Test','hash',0)")
        c.execute('INSERT INTO accounts(user_id) VALUES(1)')
        c.execute("INSERT INTO replay_sessions(user_id,symbol,replay_day,timeframe,source,created_at,updated_at) VALUES(1,'RELIANCE','2026-11-18','1m','DEMO',1,1)")
        c.execute("INSERT INTO replay_orders(session_id,side,qty,kind,submitted_cursor,created_at) VALUES(1,'BUY',2,'MARKET',0,1)")
        c.execute("INSERT INTO replay_candles(symbol,session_day,timeframe,bar_time,open,high,low,close,volume,source,stored_at) VALUES('RELIANCE','2026-11-18','1m',1,1,1,1,1,0,'DEMO',1)")
        c.execute("INSERT INTO replay_candles(symbol,session_day,timeframe,bar_time,open,high,low,close,volume,source,stored_at) VALUES('RELIANCE','2026-11-19','1m',2,1,1,1,1,0,'DEMO',2)")
    p=replay.prune(now)
    assert p['removed_sessions']==1 and p['removed_candles']==1
    with storage.conn() as c:
        assert c.execute('SELECT COUNT(*) FROM replay_orders').fetchone()[0]==0
        assert c.execute('SELECT COUNT(*) FROM replay_candles').fetchone()[0]==1
        assert c.execute('SELECT COUNT(*) FROM users').fetchone()[0]==1
        assert c.execute('SELECT COUNT(*) FROM accounts').fetchone()[0]==1


def test_replay_order_next_bar_and_isolation(tmp_path,monkeypatch):
    monkeypatch.setattr(storage,'DATABASE_PATH',str(tmp_path/'replay_test.db'))
    storage.init_db();replay.schema()
    token1=storage.register('one@sample.io','First','safePassword123')
    token2=storage.register('two@sample.io','Second','safePassword123')
    uid1=storage.get_user(token1)['id'];uid2=storage.get_user(token2)['id']
    d=replay.today_ist()-timedelta(days=1)
    # Select an exchange weekday within the 7-day window.
    while d.weekday()>4: d-=timedelta(days=1)
    start=replay.create(uid1,'RELIANCE',d.isoformat(),'1m')
    sid=start['id']
    assert len(start['visible_candles'])==1 and start['qty']==0
    queued=replay.submit(uid1,sid,'BUY',1)
    assert queued['qty']==0 and queued['orders'][0]['status']=='PENDING'
    after=replay.advance(uid1,sid,1)
    assert after['qty']==1 and after['orders'][0]['status']=='FILLED'
    assert after['orders'][0]['filled_bar_time']==after['visible_candles'][-1]['time']
    assert after['visible_candles'][0]['time'] == start['visible_candles'][0]['time']
    assert after['cash'] < after['starting_balance']
    try: replay.detail(uid2,sid)
    except LookupError: pass
    else: assert False,'Another user accessed replay session'
    with storage.conn() as c:
        assert c.execute('SELECT COUNT(*) FROM orders').fetchone()[0]==0
        assert c.execute('SELECT balance FROM accounts WHERE user_id=?',(uid1,)).fetchone()[0]==1_000_000
