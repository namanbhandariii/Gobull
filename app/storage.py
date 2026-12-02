"""SQLite & PostgreSQL (Supabase) persistence and virtual trading invariants."""
from __future__ import annotations
import hashlib, hmac, math, os, queue, re, secrets, sqlite3, threading, time
from contextlib import contextmanager
from pathlib import Path
from . import market
from .market import instrument

DATABASE_PATH=os.environ.get('DATABASE_PATH',str(Path(__file__).resolve().parent.parent/'data'/'papertrade.db'))

_SERIAL_TABLES={'users','positions','orders','ledger','strategies','backtests','audit','brackets','journal_lots','journal_trades','community_posts','futures_orders','replay_sessions','replay_orders'}
_INSERT_ID_RE=re.compile(r'^\s*INSERT\s+INTO\s+([A-Za-z_][A-Za-z0-9_]*)\b',re.IGNORECASE)

def database_url():
    url=(os.environ.get('DATABASE_URL') or '').strip()
    if url.startswith('postgres://'):
        url='postgresql://'+url[len('postgres://'):]
    return url

def is_postgres():
    return database_url().startswith('postgresql://')

def _translate_sql(sql: str) -> str:
    s=sql.strip()
    up=s.upper()
    if up=='BEGIN IMMEDIATE': return 'BEGIN'
    if up.startswith('PRAGMA '): return ''
    s=re.sub(r'\bINTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT\b','SERIAL PRIMARY KEY',s,flags=re.IGNORECASE)
    s=re.sub(r'\bREAL\b','DOUBLE PRECISION',s,flags=re.IGNORECASE)
    s=re.sub(r'\bORDER\s+BY\s+rowid\b','ORDER BY ctid',s,flags=re.IGNORECASE)
    if re.match(r'^\s*INSERT\s+OR\s+IGNORE\s+INTO\b',s,flags=re.IGNORECASE):
        s=re.sub(r'^\s*INSERT\s+OR\s+IGNORE\s+INTO\b','INSERT INTO',s,count=1,flags=re.IGNORECASE)+' ON CONFLICT DO NOTHING'
    # Replace SQLite '?' placeholders outside single-quoted string literals with '%s'.
    out=[]; in_str=False; i=0; n=len(s)
    while i<n:
        ch=s[i]
        if ch=="'":
            out.append(ch)
            if in_str and i+1<n and s[i+1]=="'":
                out.append("'"); i+=2; continue
            in_str=not in_str
        elif ch=='?' and not in_str:
            out.append('%s')
        else:
            out.append(ch)
        i+=1
    return ''.join(out)

def _needs_returning_id(pg_sql: str) -> bool:
    if 'RETURNING' in pg_sql.upper() or 'ON CONFLICT' in pg_sql.upper(): return False
    m=_INSERT_ID_RE.match(pg_sql)
    return bool(m and m.group(1).lower() in _SERIAL_TABLES)

class _PgCursor:
    def __init__(self,cur,lastrowid=None):
        self._cur=cur; self.lastrowid=lastrowid
    @property
    def rowcount(self): return self._cur.rowcount
    def fetchone(self):
        r=self._cur.fetchone()
        return _PgRow(r) if isinstance(r,dict) else r
    def fetchall(self):
        return [_PgRow(r) if isinstance(r,dict) else r for r in self._cur.fetchall()]
    def __iter__(self):
        return iter(self.fetchall())

class _PgRow(dict):
    def __getitem__(self,key):
        if isinstance(key,int): return list(self.values())[key]
        return super().__getitem__(key)

_pg_pool_lock=threading.Lock()
_pg_pools:dict[str,queue.LifoQueue]={}

def _pg_pool(url:str)->queue.LifoQueue:
    with _pg_pool_lock:
        pool=_pg_pools.get(url)
        if pool is None:
            pool=queue.LifoQueue(maxsize=8)
            _pg_pools[url]=pool
        return pool

def _open_pg(url:str):
    import psycopg
    from psycopg.rows import dict_row
    kw={'autocommit':True,'row_factory':dict_row,'connect_timeout':15}
    if 'sslmode=' not in url and 'localhost' not in url and '127.0.0.1' not in url:
        kw['sslmode']='require'
    return psycopg.connect(url,**kw)

class _PgConnection:
    def __init__(self,url:str):
        self._url=url
        self._pool=_pg_pool(url)
        self._conn=None
        while True:
            try:
                cand=self._pool.get_nowait()
            except queue.Empty:
                cand=_open_pg(url)
                break
            if getattr(cand,'closed',True) or getattr(cand,'broken',False):
                try: cand.close()
                except Exception: pass
                continue
            self._conn=cand
            break
        if self._conn is None:
            self._conn=cand
    def execute(self,sql:str,params=()):
        pg_sql=_translate_sql(sql)
        if not pg_sql: return _PgCursor(None)
        lastrowid=None
        if _needs_returning_id(pg_sql):
            pg_sql_ret=pg_sql.rstrip().rstrip(';')+' RETURNING id'
            cur=self._conn.execute(pg_sql_ret,tuple(params) if params is not None else ())
            r=cur.fetchone()
            if isinstance(r,dict): lastrowid=r.get('id')
            return _PgCursor(cur,lastrowid=lastrowid)
        cur=self._conn.execute(pg_sql,tuple(params) if params is not None else ())
        return _PgCursor(cur)
    def executemany(self,sql:str,seq):
        pg_sql=_translate_sql(sql)
        if not pg_sql: return
        rows_list=list(seq)
        if not rows_list: return
        m=re.match(r'^\s*INSERT\s+INTO\s+([A-Za-z_][A-Za-z0-9_]*\s*\([^)]+\))\s*VALUES\s*\(([^)]+)\)\s*(ON\s+CONFLICT.*)?$',pg_sql,re.IGNORECASE|re.S)
        if m:
            head,placeholders,tail=m.group(1),m.group(2),m.group(3) or ''
            row_tpl='('+placeholders+')'
            with self._conn.cursor() as cur:
                for i in range(0,len(rows_list),500):
                    chunk=rows_list[i:i+500]
                    flat=[val for r in chunk for val in r]
                    stmt=f'INSERT INTO {head} VALUES '+','.join([row_tpl]*len(chunk))+(' '+tail if tail else '')
                    cur.execute(stmt,flat)
            return
        with self._conn.cursor() as cur:
            cur.executemany(pg_sql,rows_list)
    def executescript(self,script:str):
        for stmt in script.split(';'):
            pg_sql=_translate_sql(stmt)
            if pg_sql: self._conn.execute(pg_sql)
    def close(self):
        c=self._conn
        if c is None: return
        self._conn=None
        try:
            if getattr(c,'closed',True) or getattr(c,'broken',False):
                c.close()
                return
            try:
                if getattr(c,'info',None) and c.info.transaction_status!=0:
                    c.rollback()
            except Exception:
                c.close()
                return
            self._pool.put_nowait(c)
        except queue.Full:
            try: c.close()
            except Exception: pass
        except Exception:
            try: c.close()
            except Exception: pass
    def __enter__(self): return self
    def __exit__(self,exc_type,exc_val,exc_tb):
        self.close()

class _ClosingConnection(sqlite3.Connection):
    """Close SQLite handle when exiting a `with` block so Windows file locks release promptly."""
    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            return super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()

def conn():
    if is_postgres():
        return _PgConnection(database_url())
    db=sqlite3.connect(DATABASE_PATH,timeout=15,isolation_level=None,check_same_thread=False,factory=_ClosingConnection)
    db.row_factory=sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    db.execute('PRAGMA busy_timeout=15000')
    return db

@contextmanager
def transaction():
    c=conn()
    begun=False
    try:
        c.execute('BEGIN IMMEDIATE')
        begun=True
        yield c
        c.execute('COMMIT')
    except Exception:
        if begun:
            try: c.execute('ROLLBACK')
            except Exception: pass
        raise
    finally: c.close()

def rows(result): return [dict(r) for r in result.fetchall()]
def row(result):
    r=result.fetchone()
    return dict(r) if r is not None else None

def init_db():
    if not is_postgres():
        Path(DATABASE_PATH).parent.mkdir(parents=True,exist_ok=True)
    with conn() as c:
        c.executescript('''
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password_hash TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free',role TEXT NOT NULL DEFAULT 'user',created_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS auth_attempts(key TEXT NOT NULL, occurred_at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS idx_auth_attempts ON auth_attempts(key,occurred_at);
        CREATE TABLE IF NOT EXISTS accounts(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,balance REAL NOT NULL DEFAULT 1000000,starting_balance REAL NOT NULL DEFAULT 1000000,realized_pnl REAL NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS positions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id),symbol TEXT NOT NULL,qty INTEGER NOT NULL,avg_price REAL NOT NULL,margin REAL NOT NULL DEFAULT 0,realized_pnl REAL NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL,UNIQUE(user_id,symbol));
        CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id),symbol TEXT NOT NULL,side TEXT NOT NULL,qty INTEGER NOT NULL,order_type TEXT NOT NULL,limit_price REAL,trigger_price REAL,status TEXT NOT NULL DEFAULT 'PENDING',fill_price REAL,source TEXT DEFAULT 'manual',created_at INTEGER NOT NULL,filled_at INTEGER);
        CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id),amount REAL NOT NULL,kind TEXT NOT NULL,details TEXT,created_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS watchlists(user_id INTEGER NOT NULL REFERENCES users(id),symbol TEXT NOT NULL,PRIMARY KEY(user_id,symbol));
        CREATE TABLE IF NOT EXISTS strategies(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id),name TEXT NOT NULL,symbol TEXT NOT NULL,timeframe TEXT NOT NULL,fast INTEGER NOT NULL,slow INTEGER NOT NULL,rsi_threshold INTEGER NOT NULL,stop_loss REAL NOT NULL,take_profit REAL NOT NULL,description TEXT NOT NULL DEFAULT '',enabled INTEGER NOT NULL DEFAULT 0,last_signal_time INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS backtests(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id),strategy_id INTEGER NOT NULL REFERENCES strategies(id),result_json TEXT NOT NULL,created_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,action TEXT NOT NULL,details TEXT,created_at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id,created_at);
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_strategies_user ON strategies(user_id);
        CREATE TABLE IF NOT EXISTS brackets(
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id),
          entry_order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id),
          exit_order_id INTEGER REFERENCES orders(id),
          symbol TEXT NOT NULL,
          entry_side TEXT NOT NULL CHECK(entry_side IN ('BUY','SELL')),
          qty INTEGER NOT NULL CHECK(qty>0),
          remaining_qty INTEGER NOT NULL CHECK(remaining_qty>=0),
          stop_loss REAL,
          take_profit REAL,
          status TEXT NOT NULL CHECK(status IN ('WAITING','ACTIVE','CLOSED','CANCELLED','REJECTED')),
          exit_reason TEXT,
          created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,
          CHECK(stop_loss IS NOT NULL OR take_profit IS NOT NULL)
        );
        CREATE INDEX IF NOT EXISTS idx_brackets_active ON brackets(status,symbol);
        CREATE INDEX IF NOT EXISTS idx_brackets_user ON brackets(user_id,id);
        CREATE TABLE IF NOT EXISTS academy_progress(
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          scenario_id TEXT NOT NULL,
          explored INTEGER NOT NULL DEFAULT 1,
          completed INTEGER NOT NULL DEFAULT 0,
          last_candle INTEGER NOT NULL DEFAULT 0,
          challenge_answered TEXT,
          mode TEXT NOT NULL DEFAULT 'guided',
          updated_at INTEGER NOT NULL,
          PRIMARY KEY(user_id,scenario_id)
        );
        CREATE TABLE IF NOT EXISTS password_resets(
          token_hash TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at INTEGER NOT NULL,
          used INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );
        ''')
        # executescript may auto-commit: future writes still work on c.
        for ddl in (
            'ALTER TABLE users ADD COLUMN plan_expires_at INTEGER',
        ):
            try:
                c.execute(ddl)
            except Exception:
                pass
    # Admin is assigned to the first registrant, not seeded from environment.
    # Existing databases and roles are left unchanged.
    from . import risk_journal
    risk_journal.schema()

def hash_password(password):
    salt=os.urandom(16)
    derived=hashlib.pbkdf2_hmac('sha256',password.encode(),salt,260000)
    return salt.hex()+':'+derived.hex()

def verify_password(password, encoded):
    try:
        salt, expected=encoded.split(':')
        actual=hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),260000)
        return hmac.compare_digest(actual,bytes.fromhex(expected))
    except Exception: return False

def _create_user(c,email,name,password,role='user'):
    now=int(time.time())
    cursor=c.execute('INSERT INTO users(email,name,password_hash,role,created_at) VALUES(?,?,?,?,?)',(email,name,hash_password(password),role,now))
    uid=cursor.lastrowid
    c.execute('INSERT INTO accounts(user_id) VALUES(?)',(uid,))
    c.execute('INSERT INTO ledger(user_id,amount,kind,details,created_at) VALUES(?,?,?,?,?)',(uid,1000000,'opening_balance','Demo virtual credits',now))
    c.executemany('INSERT INTO watchlists(user_id,symbol) VALUES(?,?)',[(uid,s) for s in ('NIFTY50','BANKNIFTY','RELIANCE','TCS','INFY','HDFCBANK')])
    return uid

def check_auth_rate(key: str, limit: int, seconds: int):
    """Atomic DB-backed throttling, shared across app workers."""
    now=int(time.time())
    with transaction() as c:
        c.execute('DELETE FROM auth_attempts WHERE key=? AND occurred_at<?',(key,now-seconds))
        count=c.execute('SELECT COUNT(*) FROM auth_attempts WHERE key=? AND occurred_at>=?',(key,now-seconds)).fetchone()[0]
        if count >= limit:
            return False
        c.execute('INSERT INTO auth_attempts(key,occurred_at) VALUES(?,?)',(key,now))
    return True


def clear_auth_failures(key):
    with transaction() as c:
        c.execute('DELETE FROM auth_attempts WHERE key=?',(key,))


def register(email,name,password,bootstrap_key=None):
    email=email.strip().lower()
    with transaction() as c:
        if is_postgres():
            c.execute('SELECT pg_advisory_xact_lock(72819)')
        if row(c.execute('SELECT id FROM users WHERE email=?',(email,))): raise ValueError('Email already registered')
        # BEGIN IMMEDIATE in transaction() serializes concurrent signups so
        # exactly one first user receives admin access.
        first_user = c.execute('SELECT NOT EXISTS(SELECT 1 FROM users)').fetchone()[0]
        required_key=os.getenv('ADMIN_BOOTSTRAP_KEY','')
        if first_user and required_key and not hmac.compare_digest(str(bootstrap_key or ''), required_key):
            raise PermissionError('Administrator setup key required for first registration')
        if first_user and os.getenv('GOBULL_ENV','development').lower()=='production' and not required_key:
            raise PermissionError('Production requires ADMIN_BOOTSTRAP_KEY before first registration')
        role = 'admin' if first_user else 'user'
        uid=_create_user(c,email,name.strip(),password,role)
        audit(c,uid,'register',f'Created demo account as {role}')
    return issue_session(uid)

def issue_session(uid):
    token=secrets.token_urlsafe(32)
    with transaction() as c:
        c.execute('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),uid,int(time.time())+60*60*24*7))
    return token

def get_user(token):
    if not token: return None
    now=int(time.time())
    with conn() as c:
        u=row(c.execute('SELECT u.id,u.email,u.name,u.plan,u.plan_expires_at,u.role,u.created_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?',(hashlib.sha256(token.encode()).hexdigest(),now)))
    if u and u.get('plan')=='pro' and u.get('plan_expires_at') and int(u['plan_expires_at'])<=now:
        u['plan']='free'
        u['plan_expired']=True
    return u

def admin_list_users(q='',limit=100):
    term='%'+(q or '').strip()[:80].lower()+'%'
    limit=max(1,min(int(limit),200))
    with conn() as c:
        return rows(c.execute('''SELECT u.id,u.email,u.name,u.plan,u.plan_expires_at,u.role,u.created_at,
            COALESCE(a.balance,0) AS balance,COALESCE(a.starting_balance,1000000) AS starting_balance
            FROM users u LEFT JOIN accounts a ON a.user_id=u.id
            WHERE LOWER(u.email) LIKE ? OR LOWER(u.name) LIKE ?
            ORDER BY u.id DESC LIMIT ?''',(term,term,limit)))

def admin_set_user_plan(admin_uid,target_uid,plan,days=None):
    if plan not in ('free','pro'):
        raise ValueError('Plan must be free or pro')
    expires_at=None
    if plan=='pro' and days is not None:
        d=int(days)
        if d<1 or d>3650: raise ValueError('days must be between 1 and 3650')
        expires_at=int(time.time())+d*86400
    with transaction() as c:
        target=row(c.execute('SELECT id,email,plan FROM users WHERE id=?',(target_uid,)))
        if not target: raise LookupError('User not found')
        c.execute('UPDATE users SET plan=?,plan_expires_at=? WHERE id=?',(plan,expires_at,target_uid))
        acc=row(c.execute('SELECT balance,starting_balance FROM accounts WHERE user_id=?',(target_uid,)))
        if acc:
            if plan=='pro' and acc['starting_balance']<10_000_000:
                delta=10_000_000-acc['starting_balance']
                c.execute('UPDATE accounts SET balance=balance+?,starting_balance=10000000 WHERE user_id=?',(delta,target_uid))
            elif plan=='free' and acc['starting_balance']>1_000_000:
                delta=acc['starting_balance']-1_000_000
                new_bal=max(0.0,acc['balance']-delta)
                c.execute('UPDATE accounts SET balance=?,starting_balance=1000000 WHERE user_id=?',(new_bal,target_uid))
        audit(c,admin_uid,'admin_plan_change',f'user={target_uid} plan={plan} days={days}')
        return row(c.execute('SELECT id,email,name,plan,plan_expires_at,role,created_at FROM users WHERE id=?',(target_uid,)))

def create_password_reset(email):
    email=(email or '').strip().lower()
    if not email: return None, None
    now=int(time.time())
    with transaction() as c:
        u=row(c.execute('SELECT id,email,name FROM users WHERE email=?',(email,)))
        if not u: return None, None
        c.execute('DELETE FROM password_resets WHERE user_id=? OR expires_at<?',(u['id'],now))
        token=secrets.token_urlsafe(24)
        th=hashlib.sha256(token.encode()).hexdigest()
        c.execute('INSERT INTO password_resets(token_hash,user_id,expires_at,used,created_at) VALUES(?,?,?,0,?)',(th,u['id'],now+900,now))
        audit(c,u['id'],'password_reset_requested','Reset token issued')
        return token, u

def reset_password_with_token(token,new_password):
    raw=(token or '').strip()
    if not raw or len(new_password or '')<8:
        raise ValueError('Valid reset token and password (at least 8 characters) required')
    now=int(time.time())
    th=hashlib.sha256(raw.encode()).hexdigest()
    with transaction() as c:
        rec=row(c.execute('SELECT * FROM password_resets WHERE token_hash=?',(th,)))
        if not rec or rec['used'] or rec['expires_at']<now:
            raise ValueError('Reset token is invalid or has expired')
        c.execute('UPDATE users SET password_hash=? WHERE id=?',(hash_password(new_password),rec['user_id']))
        c.execute('UPDATE password_resets SET used=1 WHERE token_hash=?',(th,))
        c.execute('DELETE FROM sessions WHERE user_id=?',(rec['user_id'],))
        audit(c,rec['user_id'],'password_reset_completed','Password updated via reset token')
    return True

def delete_user_account(uid,password):
    with transaction() as c:
        u=row(c.execute('SELECT id,email,role,password_hash FROM users WHERE id=?',(uid,)))
        if not u: raise LookupError('User not found')
        if not verify_password(password or '', u['password_hash']):
            raise PermissionError('Current password is incorrect')
        if u['role']=='admin':
            other_admins=c.execute("SELECT COUNT(*) FROM users WHERE role='admin' AND id!=?",(uid,)).fetchone()[0]
            total_users=c.execute('SELECT COUNT(*) FROM users').fetchone()[0]
            if other_admins==0 and total_users>1:
                raise ValueError('Promote another administrator before deleting the sole admin account')
        # Delete user-owned rows in child tables safely before deleting user
        for tbl in (
            'community_reactions','community_members','academy_progress',
            'replay_orders','replay_sessions','futures_orders','futures_positions',
            'futures_protection','futures_wallets','journal_trades','journal_lots',
            'risk_policies','brackets','backtests','strategies','watchlists',
            'ledger','orders','positions','accounts','password_resets','sessions',
        ):
            try: c.execute(f'DELETE FROM {tbl} WHERE user_id=?',(uid,))
            except Exception: pass
        c.execute('DELETE FROM users WHERE id=?',(uid,))
        audit(c,None,'account_deleted',f'Deleted user #{uid}')
    return True

def academy_get_progress(uid):
    with conn() as c:
        return rows(c.execute(
            'SELECT scenario_id,explored,completed,last_candle,challenge_answered,mode,updated_at '
            'FROM academy_progress WHERE user_id=? ORDER BY updated_at DESC',
            (uid,),
        ))

def academy_save_progress(uid,scenario_id,explored=True,completed=False,last_candle=0,challenge_answered=None,mode='guided'):
    sid=str(scenario_id or '').strip()[:80]
    if not sid: raise ValueError('Invalid scenario_id')
    if mode not in ('guided','observation'): mode='guided'
    now=int(time.time())
    with transaction() as c:
        existing=row(c.execute('SELECT explored,completed,challenge_answered FROM academy_progress WHERE user_id=? AND scenario_id=?',(uid,sid)))
        exp=1 if (explored or (existing and existing['explored'])) else 0
        comp=1 if (completed or (existing and existing['completed'])) else 0
        chal=challenge_answered if challenge_answered is not None else (existing['challenge_answered'] if existing else None)
        lc=max(0,int(last_candle or 0))
        if existing:
            c.execute(
                'UPDATE academy_progress SET explored=?,completed=?,last_candle=?,challenge_answered=?,mode=?,updated_at=? WHERE user_id=? AND scenario_id=?',
                (exp,comp,lc,chal,mode,now,uid,sid),
            )
        else:
            c.execute(
                'INSERT INTO academy_progress(user_id,scenario_id,explored,completed,last_candle,challenge_answered,mode,updated_at) VALUES(?,?,?,?,?,?,?,?)',
                (uid,sid,exp,comp,lc,chal,mode,now),
            )
    return {'scenario_id':sid,'explored':exp,'completed':comp,'last_candle':lc,'challenge_answered':chal,'mode':mode,'updated_at':now}

def revoke(token):
    with transaction() as c: c.execute('DELETE FROM sessions WHERE token_hash=?',(hashlib.sha256(token.encode()).hexdigest(),))

def audit(c,uid,action,details=''):
    c.execute('INSERT INTO audit(user_id,action,details,created_at) VALUES(?,?,?,?)',(uid,action,details,int(time.time())))

def account_snapshot(uid):
    with conn() as c:
        acc=row(c.execute('SELECT * FROM accounts WHERE user_id=?',(uid,)))
        positions=rows(c.execute('SELECT * FROM positions WHERE user_id=? AND qty!=0 ORDER BY updated_at DESC',(uid,)))
        pending=row(c.execute("SELECT COUNT(*) AS n FROM orders WHERE user_id=? AND status='PENDING'",(uid,)))['n']
    margin=sum(p['margin'] for p in positions)
    unrealized=0.0
    for p in positions:
        try:
            q = market.quote(p['symbol'])
            ltp = q['ltp']; p['stale'] = q.get('stale', False); p['price_source'] = q.get('source', 'synthetic')
        except ValueError:
            ltp = p['avg_price']; p['stale'] = True; p['price_source'] = 'unavailable'
        p['ltp']=ltp
        p['unrealized_pnl']=round((ltp-p['avg_price'])*p['qty'],2)
        unrealized+=p['unrealized_pnl']
        p['market_value']=round(abs(p['qty'])*ltp,2)
    return {"balance":round(acc['balance'],2),"starting_balance":acc['starting_balance'],"available":round(acc['balance']-margin,2),"margin_used":round(margin,2),"unrealized_pnl":round(unrealized,2),"realized_pnl":round(acc['realized_pnl'],2),"equity":round(acc['balance']+unrealized,2),"returns_pct":round(((acc['balance']+unrealized)/acc['starting_balance']-1)*100,3),"positions":positions,"pending_orders":pending,"simulated":True}

def calc_margin(inst,qty,price):
    notional=abs(qty)*price
    if inst['type'] in ('EQUITY','OPTION'): return notional if inst['type']=='EQUITY' or qty>0 else notional*3
    return notional*.2

def execute_order(c,order,price,*,closing_bracket_id=None):
    """Fill order atomically. Allows positions to decrease, close or reverse; no naked short equities."""
    uid=order['user_id']; symbol=order['symbol']; inst=instrument(symbol)
    if not inst: raise ValueError('Unknown instrument')
    # Reject an entry altogether if the protective levels became invalid before fill.
    # Never fill an entry silently without the requested stop or target protection.
    waiting=row(c.execute("SELECT * FROM brackets WHERE entry_order_id=? AND status='WAITING'",(order['id'],)))
    if waiting and not _valid_exit_levels(waiting['entry_side'],price,waiting['stop_loss'],waiting['take_profit']):
        raise ValueError('Entry price moved beyond automatic SL/target levels; order not filled')
    direction=1 if order['side']=='BUY' else -1
    delta=direction*order['qty']; now=int(time.time())
    pos=row(c.execute('SELECT * FROM positions WHERE user_id=? AND symbol=?',(uid,symbol)))
    oldqty=pos['qty'] if pos else 0
    newqty=oldqty+delta
    if inst['type']=='INDEX': raise ValueError('Trade an equity or synthetic option, not a cash index')
    if inst['type']=='EQUITY' and newqty<0: raise ValueError('Equity short selling is disabled in this demo')
    from . import risk_journal
    risk_journal.before_equity_fill(c,uid,symbol,oldqty,delta,price,waiting['stop_loss'] if waiting else None)
    oldmargin=pos['margin'] if pos else 0
    oldavg=pos['avg_price'] if pos else 0
    closing_qty=min(abs(oldqty),abs(delta)) if oldqty*delta<0 else 0
    realized=(price-oldavg)*closing_qty*(1 if oldqty>0 else -1)
    if newqty==0: newavg=0
    elif oldqty==0 or oldqty*delta>0: newavg=(abs(oldqty)*oldavg+abs(delta)*price)/abs(newqty)
    elif abs(delta)<abs(oldqty): newavg=oldavg
    else: newavg=price
    newmargin=calc_margin(inst,newqty,newavg) if newqty else 0
    balance=row(c.execute('SELECT balance FROM accounts WHERE user_id=?',(uid,)))['balance']
    blocked=row(c.execute('SELECT COALESCE(SUM(margin),0) AS total FROM positions WHERE user_id=?',(uid,)))['total']
    is_reducing=oldqty!=0 and oldqty*delta<0 and abs(newqty)<abs(oldqty)
    if not is_reducing and balance + realized - (blocked-oldmargin+newmargin) < -.00001:
        raise ValueError('Insufficient virtual buying power')
    c.execute('UPDATE accounts SET balance=balance+?,realized_pnl=realized_pnl+? WHERE user_id=?',(realized,realized,uid))
    if pos:
        if newqty: c.execute('UPDATE positions SET qty=?,avg_price=?,margin=?,realized_pnl=realized_pnl+?,updated_at=? WHERE id=?',(newqty,newavg,newmargin,realized,now,pos['id']))
        else: c.execute('DELETE FROM positions WHERE id=?',(pos['id'],))
    elif newqty:
        c.execute('INSERT INTO positions(user_id,symbol,qty,avg_price,margin,realized_pnl,updated_at) VALUES(?,?,?,?,?,?,?)',(uid,symbol,newqty,newavg,newmargin,realized,now))
    if realized:
        c.execute('INSERT INTO ledger(user_id,amount,kind,details,created_at) VALUES(?,?,?,?,?)',(uid,realized,'realized_pnl',f'{order["side"]} {order["qty"]} {symbol}',now))
    c.execute("UPDATE orders SET status='FILLED',fill_price=?,filled_at=? WHERE id=?",(price,now,order['id']))
    audit(c,uid,'order_fill',f'#{order["id"]} {order["side"]} {order["qty"]} {symbol} @ {price}')
    risk_journal.record_fill(c,uid,'equity',symbol,oldqty,delta,price,order['id'],order.get('source') or 'manual',legacy_avg=oldavg)
    # A bracket becomes live only after its entry order has actually filled.
    bracket=row(c.execute("SELECT * FROM brackets WHERE entry_order_id=? AND status='WAITING'",(order['id'],)))
    if bracket:
        if not _valid_exit_levels(bracket['entry_side'], price, bracket['stop_loss'], bracket['take_profit']):
            c.execute("UPDATE brackets SET status='REJECTED',remaining_qty=0,updated_at=? WHERE id=?",(now,bracket['id']))
            audit(c,uid,'bracket_rejected',f'#{bracket["id"]} exit levels invalid at actual fill price')
        else:
            c.execute("UPDATE brackets SET status='ACTIVE',updated_at=? WHERE id=?",(now,bracket['id']))
            audit(c,uid,'bracket_armed',f'#{bracket["id"]} qty={bracket["qty"]}')
    _reconcile_brackets(c,uid,symbol,exclude_bracket_id=closing_bracket_id)


def _valid_exit_levels(side, entry, sl, tp):
    return ((sl is None or (sl < entry if side=='BUY' else sl > entry)) and
            (tp is None or (tp > entry if side=='BUY' else tp < entry)))


def _reconcile_brackets(c, uid, symbol, *, exclude_bracket_id=None):
    """Protect against externally closed/reversed positions and multiple active brackets."""
    pos=row(c.execute('SELECT qty FROM positions WHERE user_id=? AND symbol=?',(uid,symbol)))
    net=pos['qty'] if pos else 0
    now=int(time.time())
    # Oldest armed entries reserve units first; newer entries shrink as necessary.
    for side in ('BUY','SELL'):
        capacity=max(0,net if side=='BUY' else -net)
        active=rows(c.execute("SELECT * FROM brackets WHERE user_id=? AND symbol=? AND entry_side=? AND status='ACTIVE' ORDER BY id",(uid,symbol,side)))
        for b in active:
            if exclude_bracket_id is not None and b['id']==exclude_bracket_id:
                continue
            allowed=min(capacity,b['remaining_qty'])
            capacity-=allowed
            if allowed!=b['remaining_qty']:
                c.execute('UPDATE brackets SET remaining_qty=?,status=?,updated_at=? WHERE id=?',
                    (allowed,'ACTIVE' if allowed else 'CANCELLED',now,b['id']))
                audit(c,uid,'bracket_adjusted',f'#{b["id"]} remaining={allowed} due to position change')


def process_brackets():
    """Tick-observed, simulated OCO exits. The two exit conditions compete for ONE exit."""
    # Obtain a price only if the source has a valid quote. Never use stale Yahoo data.
    with conn() as c:
        active=rows(c.execute("SELECT id,symbol FROM brackets WHERE status='ACTIVE' ORDER BY id LIMIT 1000"))
    cache={}
    for item in active:
        symbol=item['symbol']
        if symbol not in cache:
            try:
                quote=market.quote(symbol)
                if quote.get('stale') or (market.provider_mode()=='yfinance' and quote.get('ltp') is None):
                    cache[symbol]=None
                else:
                    price=float(quote['ltp'])
                    cache[symbol]=price if math.isfinite(price) and price>0 else None
            except (ValueError, KeyError, TypeError, OverflowError): cache[symbol]=None
        price=cache[symbol]
        if price is None: continue
        with transaction() as c:
            b=row(c.execute("SELECT * FROM brackets WHERE id=? AND status='ACTIVE'",(item['id'],)))
            if not b: continue
            _reconcile_brackets(c,b['user_id'],b['symbol'])
            b=row(c.execute("SELECT * FROM brackets WHERE id=? AND status='ACTIVE'",(item['id'],)))
            if not b or not b['remaining_qty']: continue
            is_long=b['entry_side']=='BUY'
            sl_hit=b['stop_loss'] is not None and (price<=b['stop_loss'] if is_long else price>=b['stop_loss'])
            tp_hit=b['take_profit'] is not None and (price>=b['take_profit'] if is_long else price<=b['take_profit'])
            if not (sl_hit or tp_hit): continue
            reason='STOP_LOSS' if sl_hit else 'TAKE_PROFIT'  # conservative precedence
            exit_side='SELL' if is_long else 'BUY'
            now=int(time.time())
            cursor=c.execute("INSERT INTO orders(user_id,symbol,side,qty,order_type,status,source,created_at) VALUES(?,?,?,?,'MARKET','PENDING',?,?)",
                   (b['user_id'],b['symbol'],exit_side,b['remaining_qty'],'bracket_'+reason.lower(),now))
            exit_order=row(c.execute('SELECT * FROM orders WHERE id=?',(cursor.lastrowid,)))
            try:
                execute_order(c,exit_order,price,closing_bracket_id=b['id'])
            except ValueError as exc:
                c.execute("UPDATE orders SET status='REJECTED' WHERE id=?",(exit_order['id'],))
                audit(c,b['user_id'],'bracket_exit_failed',f'#{b["id"]} {exc}')
                continue
            c.execute("UPDATE brackets SET status='CLOSED',remaining_qty=0,exit_order_id=?,exit_reason=?,updated_at=? WHERE id=?",
                      (exit_order['id'],reason,now,b['id']))
            audit(c,b['user_id'],'bracket_exited',f'#{b["id"]} {reason} price={price}')


def brackets_for_user(uid):
    with conn() as c:
        return rows(c.execute('SELECT * FROM brackets WHERE user_id=? ORDER BY id DESC LIMIT 200',(uid,)))


def cancel_bracket(uid,bid):
    with transaction() as c:
        b=row(c.execute('SELECT * FROM brackets WHERE id=? AND user_id=?',(bid,uid)))
        if not b or b['status'] not in ('ACTIVE','WAITING'): raise ValueError('Active bracket not found')
        c.execute("UPDATE brackets SET status='CANCELLED',remaining_qty=0,updated_at=? WHERE id=?",(int(time.time()),bid))
        audit(c,uid,'bracket_cancelled',f'#{bid}')
        return {'ok':True}


def _check_bracket_order(c,uid,symbol,side,qty,price,stop_loss,take_profit):
    if not _valid_exit_levels(side,price,stop_loss,take_profit):
        raise ValueError('Stop-loss and target must be on the correct side of the current entry price')
    pos=row(c.execute('SELECT qty FROM positions WHERE user_id=? AND symbol=?',(uid,symbol)))
    oldqty=pos['qty'] if pos else 0
    # Don't attach an auto-exit to a reducing trade; it could open an unwanted reversal.
    if (side=='BUY' and oldqty<0) or (side=='SELL' and oldqty>0):
        raise ValueError('Attach automatic SL/target only to a trade that opens or adds to a position, not a closing trade')


def _positive_optional(value,label):
    if value is None: return None
    try: value=float(value)
    except (ValueError,TypeError): raise ValueError(f'{label} must be a positive price')
    if not math.isfinite(value) or value<=0: raise ValueError(f'{label} must be a positive finite price')
    return value


def place_order(uid,symbol,side,qty,order_type='MARKET',limit_price=None,trigger_price=None,source='manual',stop_loss=None,take_profit=None):
    inst=instrument(symbol)
    if not inst: raise ValueError('Unknown instrument')
    if inst['type']=='INDEX': raise ValueError('You cannot trade a cash index. Choose an equity or option.')
    if market.provider_mode()=='yfinance' and inst['type']=='OPTION': raise ValueError('Option trading is disabled in Yahoo research mode: no verified F&O prices.')
    if qty<=0 or qty>100000: raise ValueError('Invalid quantity')
    if inst['type']=='OPTION' and qty%inst['lot_size']!=0: raise ValueError(f'Options quantity must be a multiple of {inst["lot_size"]}')
    if side not in ('BUY','SELL'): raise ValueError('Invalid side')
    if order_type not in ('MARKET','LIMIT','STOP'): raise ValueError('Invalid order type')
    if order_type=='LIMIT' and (limit_price is None or not math.isfinite(limit_price) or limit_price<=0): raise ValueError('Positive limit price required')
    if order_type=='STOP' and (trigger_price is None or not math.isfinite(trigger_price) or trigger_price<=0): raise ValueError('Positive trigger price required')
    stop_loss=_positive_optional(stop_loss,'Stop-loss')
    take_profit=_positive_optional(take_profit,'Target')
    if (stop_loss is not None or take_profit is not None) and source!='manual':
        raise ValueError('Automatic exits are currently supported for manual entries only')
    with transaction() as c:
        # Read the current price before creating a bracket. Validation also runs on actual fill.
        reference=market.price(symbol)
        if stop_loss is not None or take_profit is not None:
            if side=='SELL' and inst['type']=='EQUITY':
                raise ValueError('Equity short positions are unavailable; automatic exits may only accompany opening BUY orders')
            _check_bracket_order(c,uid,symbol,side,qty,reference,stop_loss,take_profit)
        now=int(time.time())
        cursor=c.execute('INSERT INTO orders(user_id,symbol,side,qty,order_type,limit_price,trigger_price,status,source,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',(uid,symbol,side,qty,order_type,limit_price,trigger_price,'PENDING',source,now))
        order=row(c.execute('SELECT * FROM orders WHERE id=?',(cursor.lastrowid,)))
        if stop_loss is not None or take_profit is not None:
            c.execute('INSERT INTO brackets(user_id,entry_order_id,symbol,entry_side,qty,remaining_qty,stop_loss,take_profit,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                      (uid,order['id'],symbol,side,qty,qty,stop_loss,take_profit,'WAITING',now,now))
        price=reference
        should_fill=(order_type=='MARKET' or (order_type=='LIMIT' and ((side=='BUY' and price<=limit_price) or (side=='SELL' and price>=limit_price))) or (order_type=='STOP' and ((side=='BUY' and price>=trigger_price) or (side=='SELL' and price<=trigger_price))))
        if should_fill:
            try: execute_order(c,order,price)
            except ValueError:
                if order_type=='MARKET': raise
                c.execute("UPDATE orders SET status='REJECTED' WHERE id=?",(order['id'],))
                c.execute("UPDATE brackets SET status='REJECTED',remaining_qty=0,updated_at=? WHERE entry_order_id=? AND status='WAITING'",(int(time.time()),order['id']))
        else: audit(c,uid,'order_pending',f'#{order["id"]}')
        response=row(c.execute('SELECT * FROM orders WHERE id=?',(order['id'],)))
        b=row(c.execute('SELECT id,status,stop_loss,take_profit FROM brackets WHERE entry_order_id=?',(order['id'],)))
        if b: response['bracket']=b
        return response

def process_pending():
    with transaction() as c:
        pending=rows(c.execute("SELECT * FROM orders WHERE status='PENDING' ORDER BY id ASC LIMIT 300"))
        for order in pending:
            try: price=market.price(order['symbol'])
            except ValueError: continue
            side=order['side']
            eligible=((order['order_type']=='LIMIT' and ((side=='BUY' and price<=order['limit_price']) or (side=='SELL' and price>=order['limit_price']))) or (order['order_type']=='STOP' and ((side=='BUY' and price>=order['trigger_price']) or (side=='SELL' and price<=order['trigger_price']))))
            if eligible:
                try: execute_order(c,order,price)
                except ValueError:
                    c.execute("UPDATE orders SET status='REJECTED' WHERE id=?",(order['id'],))
                    c.execute("UPDATE brackets SET status='REJECTED',remaining_qty=0,updated_at=? WHERE entry_order_id=? AND status='WAITING'",(int(time.time()),order['id']))
