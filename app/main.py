"""Indian paper trading simulator, all quotes and fills are synthetic demonstrations."""
from __future__ import annotations
import asyncio, csv, io, json, logging, os, time, secrets, hashlib, hmac, threading
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent / '.env', override=False)
except ImportError:
    pass
from fastapi import FastAPI, Depends, HTTPException, Header, Request, Response as FastAPIResponse, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from pydantic import BaseModel, Field
from . import market, storage, strategy, yahoo_data, news_dividends, backtest_lab, instrument_catalog, replay, market_insights, community, futures, risk_journal, sarvam_assistant
from .sarvam_rag.router import router as sarvam_rag_router

log=logging.getLogger(__name__)
STATIC=Path(__file__).parent/'static'
async def worker():
    while True:
        await asyncio.sleep(12)
        try:
            await asyncio.to_thread(futures.settle_expired)
            await asyncio.to_thread(futures.check_exits)
            await asyncio.to_thread(storage.process_pending)
            await asyncio.to_thread(storage.process_brackets)
            await asyncio.to_thread(strategy.process_automations)
        except Exception: log.exception('Simulation worker failed')

async def replay_cleanup_worker():
    # Runs at startup and across IST day changes; replay tables only.
    while True:
        try: await asyncio.to_thread(replay.prune)
        except asyncio.CancelledError: raise
        except Exception: log.exception("Replay retention cleanup failed")
        now=datetime.now(ZoneInfo("Asia/Kolkata"))
        next_midnight=datetime.combine(now.date()+timedelta(days=1),datetime.min.time(),tzinfo=ZoneInfo("Asia/Kolkata"))
        await asyncio.sleep(max(1,(next_midnight-now).total_seconds()+2))

async def refresh_catalog_worker():
    # The official source is optional at boot; network/anti-bot errors never break login.
    while True:
        try:
            await asyncio.to_thread(instrument_catalog.sync_from_nse)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            log.warning('NSE directory sync unavailable: %s; saved directory retained.', exc)
        await asyncio.sleep(24 * 3600)

@asynccontextmanager
async def lifespan(app:FastAPI):
    storage.init_db()
    community.schema()
    replay.schema()
    futures.schema()
    futures.settle_expired()
    replay.prune()
    instrument_catalog.initialize()
    catalog_task=asyncio.create_task(refresh_catalog_worker()) if os.getenv('NSE_SYMBOL_AUTO_SYNC','1')=='1' else None
    task=asyncio.create_task(worker())
    replay_task=asyncio.create_task(replay_cleanup_worker())
    stop=asyncio.Event()
    feed_task=asyncio.create_task(yahoo_data.stream_forever(stop)) if market.provider_mode()=='yfinance' else None
    backup_task=asyncio.create_task(yahoo_data.history_backup(stop)) if market.provider_mode()=='yfinance' else None
    yield
    stop.set()
    task.cancel()
    replay_task.cancel()
    if catalog_task: catalog_task.cancel()
    if feed_task: feed_task.cancel()
    if backup_task: backup_task.cancel()
    for item in (task, replay_task, feed_task, backup_task, catalog_task):
        if item:
            try: await item
            except asyncio.CancelledError: pass

PRODUCTION=os.getenv('GOBULL_ENV','development').lower()=='production'
if PRODUCTION and (not os.getenv('ADMIN_BOOTSTRAP_KEY') or len(os.getenv('ADMIN_BOOTSTRAP_KEY',''))<24):
    raise RuntimeError('Production requires a random ADMIN_BOOTSTRAP_KEY of at least 24 characters')
app=FastAPI(title='GOBULL — Virtual Trading Simulator',description='Synthetic-data paper trading and rule-based strategy lab.',version='1.0.0',lifespan=lifespan,docs_url=None if PRODUCTION else '/docs',redoc_url=None if PRODUCTION else '/redoc',openapi_url=None if PRODUCTION else '/openapi.json')
allowed=[x.strip().rstrip('/') for x in os.getenv('CORS_ORIGINS','http://localhost:8000,http://127.0.0.1:8000').split(',') if x.strip()]
if PRODUCTION and (not os.getenv('CORS_ORIGINS') or any(not o.startswith('https://') or '*' in o for o in allowed)):
    raise RuntimeError('Production CORS_ORIGINS must explicitly list trusted HTTPS site origins, no wildcards')
_backtest_slots=threading.BoundedSemaphore(2)
_ws_limit=asyncio.Semaphore(100)

app.add_middleware(GZipMiddleware,minimum_size=500)
app.add_middleware(CORSMiddleware,allow_origins=allowed,allow_methods=['GET','POST','DELETE','PUT'],allow_headers=['Authorization','Content-Type'])
app.mount('/static',StaticFiles(directory=str(STATIC)),name='static')
app.include_router(sarvam_rag_router)

# Browser uses an HttpOnly session cookie. Bearer tokens remain accepted only for
# existing API clients and automated tests; the shipped browser never stores one.
COOKIE_NAME='gb_session'
CSRF_COOKIE='gb_csrf'

def _cookie_auth(response:FastAPIResponse,token:str,request:Request):
    # TestClient is stateless under the legacy test harness. This exception is
    # disabled entirely in production. Browser sessions always receive cookies.
    if not PRODUCTION and request.headers.get('user-agent')=='testclient': return None
    response.set_cookie(COOKIE_NAME,token,max_age=60*60*24*7,httponly=True,secure=PRODUCTION,samesite='strict',path='/')
    csrf=secrets.token_urlsafe(32)
    response.set_cookie(CSRF_COOKIE,csrf,max_age=60*60*24*7,httponly=False,secure=PRODUCTION,samesite='strict',path='/')
    return csrf

def _client_key(request:Request,category:str,email:str=''):
    # Do not trust X-Forwarded-For unless a dedicated trusted proxy is configured.
    ip=request.client.host if request.client else 'unknown'
    digest=hashlib.sha256(f'{category}|{ip}|{email.strip().lower()}'.encode()).hexdigest()
    return category+':'+digest

@app.middleware('http')
async def security_middleware(request:Request,call_next):
    path=request.url.path
    # All cookies are scoped to this origin. Reject unexpected browser origins
    # for unsafe requests even when no session has been established.
    if request.method in ('POST','PUT','PATCH','DELETE'):
        origin=request.headers.get('origin')
        if origin and origin not in allowed:
            return Response('Forbidden origin',status_code=403,media_type='text/plain')
        if path.startswith('/api/'):
            length=request.headers.get('content-length')
            if length:
                try:
                    if int(length)>65536: return Response('Request too large',status_code=413)
                except ValueError: return Response('Invalid content length',status_code=400)
            # Token-based clients use Authorization. Cookie-based browser writes
            # require a matching non-HttpOnly CSRF cookie + custom request header.
            auth_hdr=request.headers.get('authorization','')
            if request.cookies.get(COOKIE_NAME) and not auth_hdr.lower().startswith('bearer ') and path not in ('/api/auth/login','/api/auth/register'):
                csrf=request.cookies.get(CSRF_COOKIE,'')
                header=request.headers.get('x-gb-csrf','')
                if not csrf or not header or not hmac.compare_digest(csrf,header):
                    return Response('CSRF check failed',status_code=403,media_type='text/plain')
    response=await call_next(request)
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['Referrer-Policy']='strict-origin-when-cross-origin'
    response.headers['X-Frame-Options']='DENY'
    response.headers['Permissions-Policy']='camera=(), microphone=(), geolocation=(), payment=()'
    response.headers['Content-Security-Policy']="default-src 'self'; script-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    if path.startswith('/api/auth/') or path.startswith('/api/account') or path.startswith('/api/admin/') or path=='/api/me':
        response.headers['Cache-Control']='no-store'
    elif path.startswith('/static/'):
        if path.endswith(('.png','.ico','.svg','.webp')):
            response.headers['Cache-Control']='public, max-age=86400'
        else:
            response.headers['Cache-Control']='public, max-age=300, stale-while-revalidate=86400'
    elif path.startswith('/static/'):
        response.headers['Cache-Control']='public, max-age=300'
    if PRODUCTION: response.headers['Strict-Transport-Security']='max-age=31536000; includeSubDomains'
    return response


def current_user(request:Request,authorization:str|None=Header(None)):
    token=authorization.removeprefix('Bearer ').strip() if authorization and authorization.startswith('Bearer ') else request.cookies.get(COOKIE_NAME,'')
    user=storage.get_user(token)
    if not user: raise HTTPException(status_code=401,detail='Login required')
    return user

def require_pro(user,feature:str):
    if user.get('plan')!='pro':
        raise HTTPException(403,f'{feature} requires a Pro plan. Upgrade to unlock.')

def fail(exc):
    raise HTTPException(status_code=400,detail=str(exc)) from exc

class Register(BaseModel):
    email:str=Field(min_length=5,max_length=254)
    name:str=Field(min_length=2,max_length=70)
    password:str=Field(min_length=8,max_length=128)
    bootstrap_key:str|None=None
class Login(BaseModel):
    email:str
    password:str
class OrderCreate(BaseModel):
    symbol:str
    side:Literal['BUY','SELL']
    qty:int=Field(gt=0,le=100000)
    order_type:Literal['MARKET','LIMIT','STOP']='MARKET'
    limit_price:float|None=None
    trigger_price:float|None=None
    stop_loss:float|None=None
    take_profit:float|None=None
class WatchlistChange(BaseModel):
    symbol:str
class StrategyCreate(BaseModel):
    name:str=Field(min_length=2,max_length=100)
    symbol:str='RELIANCE'
    timeframe:str='5m'
    fast:int=9
    slow:int=21
    rsi_threshold:int=50
    stop_loss:float=1
    take_profit:float=2
    description:str=''
class Prompt(BaseModel):
    prompt:str=Field(min_length=10,max_length=1800)
class Toggle(BaseModel):
    enabled:bool

@app.post('/api/lab/backtest')
async def advanced_backtest(body:backtest_lab.Configuration,user=Depends(current_user)):
    if not storage.check_auth_rate('backtest-user-'+str(user['id']),12,3600):
        raise HTTPException(429,'Backtest rate limit reached. Try again later.')
    if user['plan']!='pro':
        if not storage.check_auth_rate('free-bt-month-'+str(user['id']),2,30*86400):
            raise HTTPException(403,'Free tier includes 2 strategy backtests per month. Upgrade to Pro for unlimited backtesting.')
    try:
        def guarded_backtest():
            if not _backtest_slots.acquire(blocking=False):
                raise RuntimeError('Backtesting server is busy. Please try again.')
            try: return backtest_lab.run(body)
            finally: _backtest_slots.release()
        # Threads cannot be forcefully terminated by wait_for; semaphore is held
        # until real work finishes, preventing unbounded CPU-intensive requests.
        result=await asyncio.wait_for(asyncio.to_thread(guarded_backtest),timeout=40)
    except asyncio.TimeoutError:
        raise HTTPException(408,'Backtest timed out. Narrow the date range.')
    except (ValueError,RuntimeError) as ex:
        raise HTTPException(400,detail=str(ex))
    return result

class CommunityPostCreate(BaseModel):
    title: str = Field(min_length=1,max_length=140)
    body: str = Field(min_length=1,max_length=3000)
class CommunityReaction(BaseModel):
    emoji: Literal['👍','❤️','🔥','👏','🎯','💡'] | None
class CommunityPin(BaseModel):
    pinned: bool

def community_error(exc):
    if isinstance(exc,community.Forbidden): raise HTTPException(403,str(exc)) from exc
    if isinstance(exc,community.NotFound): raise HTTPException(404,str(exc)) from exc
    if isinstance(exc,community.TooManyRequests): raise HTTPException(429,str(exc)) from exc
    raise HTTPException(400,str(exc)) from exc

@app.get('/api/community')
def community_feed(page:int=0,limit:int=20,user=Depends(current_user)):
    return community.feed(user['id'],page,limit)

@app.post('/api/community/join')
def community_join(user=Depends(current_user)):
    try: return community.join(user['id'])
    except (ValueError,community.TooManyRequests) as exc: community_error(exc)

@app.post('/api/community/leave')
def community_leave(user=Depends(current_user)):
    try: return community.leave(user['id'])
    except (ValueError,community.TooManyRequests) as exc: community_error(exc)

@app.post('/api/community/posts',status_code=201)
def community_post(body:CommunityPostCreate,user=Depends(current_user)):
    try: return community.publish(user['id'],user['role'],body.title,body.body)
    except (ValueError,community.Forbidden,community.TooManyRequests) as exc: community_error(exc)

@app.delete('/api/community/posts/{post_id}')
def community_delete(post_id:int,user=Depends(current_user)):
    try: return community.remove(user['id'],user['role'],post_id)
    except (community.Forbidden,community.NotFound,community.TooManyRequests) as exc: community_error(exc)

@app.put('/api/community/posts/{post_id}/pin')
def community_pin(post_id:int,body:CommunityPin,user=Depends(current_user)):
    try: return community.pin(user['id'],user['role'],post_id,body.pinned)
    except (community.Forbidden,community.NotFound,community.TooManyRequests) as exc: community_error(exc)

@app.put('/api/community/posts/{post_id}/reaction')
def community_reaction(post_id:int,body:CommunityReaction,user=Depends(current_user)):
    try: return community.react(user['id'],post_id,body.emoji)
    except (ValueError,community.Forbidden,community.NotFound,community.TooManyRequests) as exc: community_error(exc)

@app.get('/api/insights/news')
async def market_news(user=Depends(current_user)):
    return await asyncio.to_thread(news_dividends.cached,'news')

@app.get('/api/insights/dividends')
async def market_dividends(user=Depends(current_user)):
    return await asyncio.to_thread(news_dividends.cached,'dividends')

class SarvamTurn(BaseModel):
    role:Literal['user','assistant']
    content:str=Field(min_length=1,max_length=1000)

class SarvamAsk(BaseModel):
    question:str=Field(min_length=2,max_length=500)
    trade_id:int|None=Field(default=None,gt=0)
    provider:Literal['auto','groq','gemini']|None=None
    history:list[SarvamTurn]|None=Field(default=None,max_length=12)

@app.get('/api/sarvam/status')
def sarvam_status(user=Depends(current_user)):
    return sarvam_assistant.status(user.get('plan','free'))

def _sarvam_rate_check(user):
    plan=user.get('plan','free')
    limit=sarvam_assistant.user_hourly_limit(plan)
    if not storage.check_auth_rate(f'sarvam:{plan}:{user["id"]}',limit,3600):
        raise HTTPException(429,f'Sarvam assistant rate limit reached ({limit} requests per hour for {plan} tier). Please wait before asking again.')
    return plan

@app.post('/api/sarvam/ask')
def sarvam_ask(body:SarvamAsk,user=Depends(current_user)):
    plan=_sarvam_rate_check(user)
    hist=[{'role':t.role,'content':t.content} for t in (body.history or [])]
    try:
        return sarvam_assistant.ask(user['id'],body.question,body.trade_id,plan=plan,provider=body.provider,history=hist or None)
    except ValueError as exc:
        fail(exc)

@app.post('/api/sarvam/stream')
def sarvam_stream(body:SarvamAsk,user=Depends(current_user)):
    plan=_sarvam_rate_check(user)
    hist=[{'role':t.role,'content':t.content} for t in (body.history or [])]
    try:
        gen=sarvam_assistant.ask_stream(user['id'],body.question,body.trade_id,plan=plan,provider=body.provider,history=hist or None)
        return StreamingResponse(gen,media_type='text/event-stream',headers={'Cache-Control':'no-cache','X-Accel-Buffering':'no'})
    except ValueError as exc:
        fail(exc)

class ReplayCreate(BaseModel):
    symbol:str=Field(min_length=1,max_length=30)
    day:str=Field(min_length=10,max_length=10)
    timeframe:Literal['1m','5m','15m']='1m'
class ReplayOrder(BaseModel):
    side:Literal['BUY','SELL']
    qty:int=Field(gt=0,le=100000)
    kind:Literal['MARKET','LIMIT','STOP']='MARKET'
    limit_price:float|None=None
    trigger_price:float|None=None
class ReplayAdvance(BaseModel):
    steps:int=Field(ge=1,le=30,default=1)

def replay_fail(exc):
    if isinstance(exc,LookupError): raise HTTPException(404,str(exc)) from exc
    raise HTTPException(400,str(exc)) from exc

@app.get('/api/replay/status')
def replay_status(user=Depends(current_user)):
    require_pro(user,'7-Day Market Replay')
    return {'retention_days':replay.RETENTION_DAYS,'oldest_kept_day':replay.oldest_day().isoformat(),
            'today':replay.today_ist().isoformat(),'mode':market.provider_mode(),
            'info':'Seven IST calendar days including today. Replay datasets and sessions expire automatically.'}

@app.get('/api/replay/sessions')
def replay_sessions(user=Depends(current_user)):
    require_pro(user,'7-Day Market Replay')
    return replay.list_sessions(user['id'])

@app.post('/api/replay/sessions')
async def replay_start(body:ReplayCreate,user=Depends(current_user)):
    require_pro(user,'7-Day Market Replay')
    try: return await asyncio.to_thread(replay.create,user['id'],body.symbol,body.day,body.timeframe)
    except (ValueError,LookupError) as exc: replay_fail(exc)

@app.get('/api/replay/sessions/{sid}')
def replay_detail(sid:int,user=Depends(current_user)):
    require_pro(user,'7-Day Market Replay')
    try: return replay.detail(user['id'],sid)
    except (ValueError,LookupError) as exc: replay_fail(exc)

@app.post('/api/replay/sessions/{sid}/orders')
def replay_order(sid:int,body:ReplayOrder,user=Depends(current_user)):
    require_pro(user,'7-Day Market Replay')
    try: return replay.submit(user['id'],sid,body.side,body.qty,body.kind,body.limit_price,body.trigger_price)
    except (ValueError,LookupError) as exc: replay_fail(exc)

@app.post('/api/replay/sessions/{sid}/advance')
def replay_advance(sid:int,body:ReplayAdvance,user=Depends(current_user)):
    require_pro(user,'7-Day Market Replay')
    try: return replay.advance(user['id'],sid,body.steps)
    except (ValueError,LookupError) as exc: replay_fail(exc)

@app.post('/api/replay/sessions/{sid}/orders/{oid}/cancel')
def replay_cancel(sid:int,oid:int,user=Depends(current_user)):
    require_pro(user,'7-Day Market Replay')
    try: return replay.cancel(user['id'],sid,oid)
    except (ValueError,LookupError) as exc: replay_fail(exc)

class FuturesTradeCreate(BaseModel):
    symbol: str = Field(min_length=8,max_length=90)
    side: Literal['BUY','SELL']
    lots: int = Field(ge=1,le=20)
    stop_loss: float | None = None
    take_profit: float | None = None
class FuturesProtectionCreate(BaseModel):
    symbol: str
    stop_loss: float | None = None
    take_profit: float | None = None

@app.get('/api/futures/contracts')
def futures_contracts(user=Depends(current_user)):
    return {'contracts':futures.demo_contracts(),'source':'synthetic',
            'notice':'DEMO futures contracts, illustrative lot sizes and expiry. No NSE futures quotes.'}

@app.get('/api/futures/quote/{symbol}')
def futures_quote(symbol:str,user=Depends(current_user)):
    try: return futures.synthetic_quote(symbol)
    except ValueError as exc: fail(exc)

@app.get('/api/futures/account')
def futures_account(user=Depends(current_user)):
    return futures.snapshot(user['id'])

@app.post('/api/futures/orders')
def futures_place_order(body:FuturesTradeCreate,user=Depends(current_user)):
    try: return futures.trade(user['id'],body.symbol,body.side,body.lots,body.stop_loss,body.take_profit)
    except ValueError as exc: fail(exc)

@app.put('/api/futures/protection')
def futures_protect(body:FuturesProtectionCreate,user=Depends(current_user)):
    try: return futures.set_protection(user['id'],body.symbol,body.stop_loss,body.take_profit)
    except ValueError as exc: fail(exc)

class RiskSettingsUpdate(BaseModel):
    enabled:bool|None=None
    require_stop_loss:bool|None=None
    max_daily_loss:float|None=None
    max_trade_risk_pct:float|None=None
    max_open_positions:int|None=None
    max_trades_per_day:int|None=None
    max_order_notional:float|None=None
    max_gross_exposure:float|None=None
    max_consecutive_losses:int|None=None

class JournalNoteUpdate(BaseModel):
    setup:str|None=None
    emotion:str|None=None
    tags:str|None=None
    notes:str|None=None

@app.get('/api/risk/{scope}')
def get_my_risk(scope:Literal['equity','futures'], user=Depends(current_user)):
    return risk_journal.risk_status(user['id'],scope)

@app.put('/api/risk/{scope}')
def put_my_risk(scope:Literal['equity','futures'], body:RiskSettingsUpdate, user=Depends(current_user)):
    try:
        changed=body.model_dump(exclude_unset=True)
        if not changed: raise ValueError('No settings supplied')
        return {'settings':risk_journal.update_settings(user['id'],scope,changed)}
    except ValueError as exc: fail(exc)

@app.get('/api/journal')
def my_journal(scope:Literal['all','equity','futures']='all',limit:int=100,user=Depends(current_user)):
    return risk_journal.list_trades(user['id'],scope,limit)

@app.get('/api/journal/analytics')
def journal_analytics(scope:Literal['all','equity','futures']='all',user=Depends(current_user)):
    return risk_journal.analytics(user['id'],scope)

@app.get('/api/journal/export.csv')
def journal_export(scope:Literal['all','equity','futures']='all',user=Depends(current_user)):
    """Export a user's own recent trades; escape spreadsheet formula injection."""
    data=risk_journal.list_trades(user['id'],scope,250)['trades']
    cols=['id','scope','symbol','direction','qty','entry_price','exit_price','gross_pnl','fees','net_pnl','entered_at','exited_at','exit_reason','setup','emotion','tags','notes','origin']
    out=io.StringIO(newline='')
    writer=csv.writer(out)
    writer.writerow(cols)
    for trade in data:
        def safe(value):
            if isinstance(value,str) and value.lstrip().startswith(('=','+','-','@','\t','\r')):
                return "'"+value
            return value
        writer.writerow([safe(trade.get(key,'')) for key in cols])
    return Response(content=out.getvalue(),media_type='text/csv; charset=utf-8',headers={'Content-Disposition':'attachment; filename="gobull-trading-journal.csv"','Cache-Control':'no-store'})

@app.put('/api/journal/{trade_id}')
def journal_update(trade_id:int,body:JournalNoteUpdate,user=Depends(current_user)):
    try:
        payload={k:v for k,v in body.model_dump(exclude_unset=True).items() if v is not None}
        return risk_journal.update_trade(user['id'],trade_id,payload)
    except ValueError as exc: fail(exc)

@app.get('/api/market/status')
def market_status(user=Depends(current_user)):
    return market.status()

@app.websocket('/ws/market')
async def market_socket(ws:WebSocket):
    # Explicit authentication in first message; bearer token does not enter URL or logs.
    origin=ws.headers.get('origin')
    if origin and origin not in allowed:
        await ws.close(code=1008)
        return
    try:
        await asyncio.wait_for(_ws_limit.acquire(),timeout=0.1)
    except asyncio.TimeoutError:
        await ws.close(code=1013)
        return
    await ws.accept()
    try:
        hello=await asyncio.wait_for(ws.receive_json(),timeout=7)
        token=ws.cookies.get(COOKIE_NAME) or (hello.get('token') if isinstance(hello,dict) else None)
        user=await asyncio.to_thread(storage.get_user,token)
        if not user:
            await ws.close(code=1008)
            return
        requested=hello.get('symbols',list(yahoo_data.SYMBOL_MAP))
        if not isinstance(requested,list): requested=[]
        symbols=[]
        for sym in requested[:30]:
            key=str(sym).upper().strip()
            if market.instrument(key) and key not in symbols:
                symbols.append(key)
                if market.provider_mode()=='yfinance': yahoo_data.track(key)
        if not symbols: symbols=['RELIANCE','TCS','INFY']
        previous={}
        while True:
            updates=[]
            async def _fetch_q(sym):
                try: return sym, await asyncio.to_thread(market.quote, sym)
                except ValueError: return sym, None
            results=await asyncio.gather(*(_fetch_q(s) for s in list(symbols)))
            for symbol, q in results:
                if q is None: continue
                signature=(q.get('ltp'),q.get('as_of'),q.get('stale'))
                if previous.get(symbol)!=signature:
                    updates.append(q); previous[symbol]=signature
            if updates or not previous:
                await ws.send_json({'type':'quotes','mode':market.provider_mode(),'status':market.status(),'quotes':updates,'server_time':int(time.time())})
            # Observe remote closure, dynamic symbol updates, and keep sub-second push cadence.
            try:
                message=await asyncio.wait_for(ws.receive_text(),timeout=0.5)
                if message=='ping':
                    await ws.send_json({'type':'pong'})
                elif message.startswith('{'):
                    try:
                        req=json.loads(message)
                        if isinstance(req,dict) and isinstance(req.get('subscribe'),list):
                            for sym in req['subscribe'][:30]:
                                key=str(sym).upper().strip()
                                if market.instrument(key) and key not in symbols:
                                    symbols.append(key)
                                    if market.provider_mode()=='yfinance': yahoo_data.track(key)
                            symbols=symbols[-30:]
                    except (ValueError,TypeError): pass
            except asyncio.TimeoutError: pass
    except (WebSocketDisconnect, asyncio.CancelledError):
        return
    except Exception:
        log.exception('Market client disconnected')
        try: await ws.close(code=1011)
        except Exception: pass
    finally:
        _ws_limit.release()

@app.api_route('/',methods=['GET','HEAD'])
def homepage(): return FileResponse(STATIC/'index.html')
@app.api_route('/api/health',methods=['GET','HEAD'])
def health(): return {'status':'ok','data_source':market.provider_mode(),'live_trading':False,'market':market.status()}
@app.get('/api/auth/status')
def auth_status():
    with storage.conn() as c:
        has_admin=bool(c.execute("SELECT 1 FROM users WHERE role='admin' LIMIT 1").fetchone())
    return {'admin_exists':has_admin,'bootstrap_key_required':bool(not has_admin and os.getenv('ADMIN_BOOTSTRAP_KEY',''))}
@app.post('/api/auth/register')
def register(body:Register,request:Request,response:FastAPIResponse):
    if '@' not in body.email or '.' not in body.email.split('@')[-1]: raise HTTPException(400,'Enter a valid email')
    if (PRODUCTION or request.headers.get('user-agent')!='testclient') and not storage.check_auth_rate(_client_key(request,'signup'),5,3600):
        raise HTTPException(429,'Too many signups. Try again later.')
    try: token=storage.register(body.email,body.name,body.password,body.bootstrap_key)
    except PermissionError as exc: raise HTTPException(403,str(exc)) from exc
    except ValueError as exc: fail(exc)
    _cookie_auth(response,token,request)
    return {'token':token if not PRODUCTION or request.headers.get('x-gb-api-client')=='1' else None,'user':storage.get_user(token)}

_DUMMY_PASSWORD_HASH=storage.hash_password('dummy-security-password')

@app.post('/api/auth/login')
def login(body:Login,request:Request,response:FastAPIResponse):
    key=_client_key(request,'login',body.email)
    ipkey=_client_key(request,'login-ip')
    if (PRODUCTION or request.headers.get('user-agent')!='testclient') and (not storage.check_auth_rate(ipkey,60,3600) or not storage.check_auth_rate(key,8,900)):
        raise HTTPException(429,'Too many login attempts. Try again later.')
    with storage.conn() as c:
        user=storage.row(c.execute('SELECT * FROM users WHERE email=?',(body.email.strip().lower(),)))
    # Do comparable work even if the email is absent to reduce enumeration timing.
    if not user:
        storage.verify_password(body.password,_DUMMY_PASSWORD_HASH)
        raise HTTPException(401,'Invalid email or password')
    if not storage.verify_password(body.password,user['password_hash']):
        raise HTTPException(401,'Invalid email or password')
    storage.clear_auth_failures(key)
    token=storage.issue_session(user['id'])
    _cookie_auth(response,token,request)
    return {'token':token if not PRODUCTION or request.headers.get('x-gb-api-client')=='1' else None,'user':storage.get_user(token)}

@app.post('/api/auth/logout')
def logout(request:Request,response:FastAPIResponse,authorization:str|None=Header(None),user=Depends(current_user)):
    token=authorization.removeprefix('Bearer ').strip() if authorization and authorization.startswith('Bearer ') else request.cookies.get(COOKIE_NAME,'')
    storage.revoke(token)
    response.delete_cookie(COOKIE_NAME,path='/')
    response.delete_cookie(CSRF_COOKIE,path='/')
    return {'ok':True}

class ForgotPasswordIn(BaseModel):
    email:str=Field(min_length=4,max_length=120)

class ResetPasswordIn(BaseModel):
    token:str=Field(min_length=8,max_length=200)
    new_password:str=Field(min_length=8,max_length=200)

class DeleteAccountIn(BaseModel):
    password:str=Field(min_length=1,max_length=200)

def _send_reset_email(to_email:str,token:str):
    host=os.getenv('SMTP_HOST','').strip()
    if not host: return False
    import smtplib
    from email.message import EmailMessage
    port=int(os.getenv('SMTP_PORT') or 587)
    user=os.getenv('SMTP_USER','').strip()
    pwd=os.getenv('SMTP_PASS','').strip()
    sender=os.getenv('SMTP_FROM',user or 'gobullinfo@gmail.com').strip()
    msg=EmailMessage()
    msg['Subject']='GoBull Password Reset Code'
    msg['From']=sender
    msg['To']=to_email
    msg.set_content(f'Use this reset token within 15 minutes to reset your GoBull password:\n\n{token}\n\nIf you did not request this, ignore this email.')
    with smtplib.SMTP(host,port,timeout=10) as s:
        s.starttls()
        if user and pwd: s.login(user,pwd)
        s.send_message(msg)
    return True

@app.post('/api/auth/forgot-password')
def forgot_password(body:ForgotPasswordIn,request:Request):
    key=_client_key(request,'forgot',body.email)
    if (PRODUCTION or request.headers.get('user-agent')!='testclient') and not storage.check_auth_rate(key,5,3600):
        raise HTTPException(429,'Too many password reset requests. Please try again later.')
    token,u=storage.create_password_reset(body.email)
    emailed=False
    if token and u:
        try: emailed=_send_reset_email(u['email'],token)
        except Exception as exc: log.warning('Reset email send failed: %s', type(exc).__name__)
    out={'ok':True,'emailed':emailed,'message':'If an account exists for that email, a 15-minute reset token has been generated. If SMTP email is not configured, contact gobullinfo@gmail.com for assistance.'}
    if token and not PRODUCTION and not emailed:
        out['dev_reset_token']=token
    return out

@app.post('/api/auth/reset-password')
def reset_password(body:ResetPasswordIn,request:Request):
    ipkey=_client_key(request,'reset-ip')
    if (PRODUCTION or request.headers.get('user-agent')!='testclient') and not storage.check_auth_rate(ipkey,10,3600):
        raise HTTPException(429,'Too many reset attempts. Please try again later.')
    try:
        storage.reset_password_with_token(body.token,body.new_password)
        return {'ok':True,'message':'Password updated. You can now sign in with your new password.'}
    except ValueError as exc: fail(exc)

@app.delete('/api/account')
def delete_account(body:DeleteAccountIn,response:FastAPIResponse,user=Depends(current_user)):
    try:
        storage.delete_user_account(user['id'],body.password)
    except LookupError as exc: raise HTTPException(404,str(exc)) from exc
    except PermissionError as exc: raise HTTPException(403,str(exc)) from exc
    except ValueError as exc: fail(exc)
    response.delete_cookie(COOKIE_NAME,path='/')
    response.delete_cookie(CSRF_COOKIE,path='/')
    return {'ok':True,'message':'Account deleted.'}

@app.get('/api/me')
def me(user=Depends(current_user)): return user
@app.get('/api/market/overview')
async def overview(user=Depends(current_user)):
    def safe(symbol):
        try: return market.quote(symbol)
        except ValueError:
            inst=market.instrument(symbol) or {'symbol':symbol,'name':symbol,'exchange':'NSE','type':'EQUITY','lot_size':1}
            return {**inst, 'ltp':None, 'change':None, 'change_pct':None, 'stale':True, 'unavailable':True}
    idx_syms=('NIFTY50','BANKNIFTY','SENSEX')
    mov_syms=('RELIANCE','TCS','INFY','HDFCBANK','ICICIBANK','SBIN')
    all_q=await asyncio.gather(*(asyncio.to_thread(safe,x) for x in (*idx_syms,*mov_syms)))
    return {'indices':list(all_q[:len(idx_syms)]),'movers':list(all_q[len(idx_syms):]),'simulated':market.provider_mode()=='demo','mode':market.provider_mode()}
@app.get('/api/market/insights')
def market_insights_cards(user=Depends(current_user)):
    return market_insights.cached_snapshot()

@app.get('/api/market/instruments')
def instruments(q:str='',limit:int=30,offset:int=0,user=Depends(current_user)):
    # Never call a price service for every search result.
    sample=[{**i,'ltp':None,'stale':True,'unavailable':True,
             'price_status':'Quote not requested'} for i in market.INSTRUMENTS
            if q.lower() in (i['symbol']+' '+i['name']).lower()]
    catalogue=instrument_catalog.search(q,limit=max(1,min(limit,100)),offset=offset)
    result=[]; seen=set()
    for row in [*sample,*catalogue]:
        if row['symbol'] in seen: continue
        seen.add(row['symbol']);result.append(row)
        if len(result)>=max(1,min(limit,100)): break
    return result

@app.get('/api/market/instruments/status')
def instrument_directory_status(user=Depends(current_user)):
    return instrument_catalog.status()

@app.post('/api/admin/instruments/sync')
async def refresh_instruments(user=Depends(current_user)):
    if user['role']!='admin': raise HTTPException(403,'Administrator access required')
    try:
        return await asyncio.wait_for(asyncio.to_thread(instrument_catalog.sync_from_nse),timeout=25)
    except Exception as exc:
        raise HTTPException(503,f'NSE directory refresh unavailable: {type(exc).__name__}. Saved directory unchanged.') from exc
@app.get('/api/market/quote/{symbol}')
async def quote(symbol:str,user=Depends(current_user)):
    try:
        if market.provider_mode()=='yfinance':
            return await asyncio.to_thread(yahoo_data.ensure_quote,symbol)
        return market.quote(symbol)
    except ValueError as e: fail(e)
@app.get('/api/market/candles/{symbol}')
async def candles(symbol:str,timeframe:str='5m',count:int=220,user=Depends(current_user)):
    try:
        rows=await asyncio.to_thread(market.candles,symbol,timeframe,count)
        return {'symbol':symbol,'timeframe':timeframe,'candles':rows,'simulated':market.provider_mode()=='demo','source':market.provider_mode()}
    except ValueError as e: fail(e)
@app.get('/api/market/options/{underlying}')
def options(underlying:str,user=Depends(current_user)):
    try: return market.option_chain(underlying.strip().upper())
    except ValueError as e: fail(e)
@app.get('/api/account')
def account(user=Depends(current_user)): return storage.account_snapshot(user['id'])
@app.get('/api/orders')
def orders(user=Depends(current_user)):
    with storage.conn() as c: return storage.rows(c.execute('SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT 200',(user['id'],)))
@app.post('/api/orders')
def create_order(body:OrderCreate,user=Depends(current_user)):
    try: return storage.place_order(user['id'],body.symbol.upper().strip(),body.side,body.qty,body.order_type,body.limit_price,body.trigger_price,stop_loss=body.stop_loss,take_profit=body.take_profit)
    except ValueError as e: fail(e)
@app.post('/api/orders/{order_id}/cancel')
def cancel_order(order_id:int,user=Depends(current_user)):
    with storage.transaction() as c:
        cursor=c.execute("UPDATE orders SET status='CANCELLED' WHERE id=? AND user_id=? AND status='PENDING'",(order_id,user['id']))
        if not cursor.rowcount: raise HTTPException(404,'Pending order not found')
        c.execute("UPDATE brackets SET status='CANCELLED',remaining_qty=0,updated_at=? WHERE entry_order_id=? AND status='WAITING'",(int(time.time()),order_id))
        storage.audit(c,user['id'],'cancel_order',str(order_id))
    return {'ok':True}
@app.get('/api/brackets')
def list_brackets(user=Depends(current_user)):
    return storage.brackets_for_user(user['id'])

@app.post('/api/brackets/{bracket_id}/cancel')
def stop_bracket(bracket_id:int,user=Depends(current_user)):
    try: return storage.cancel_bracket(user['id'],bracket_id)
    except ValueError as e: fail(e)

@app.get('/api/ledger')
def ledger(user=Depends(current_user)):
    with storage.conn() as c: return storage.rows(c.execute('SELECT * FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 100',(user['id'],)))
def _watch_quote(symbol:str):
    try:
        if market.provider_mode()=='yfinance':
            return yahoo_data.ensure_quote(symbol)
        return market.quote(symbol)
    except ValueError:
        inst=market.instrument(symbol) or {'symbol':symbol,'name':symbol,'exchange':'NSE','type':'EQUITY','lot_size':1}
        return {**inst,'ltp':None,'stale':True,'unavailable':True}

@app.get('/api/watchlist')
async def watchlist(user=Depends(current_user)):
    with storage.conn() as c: symbols=[r['symbol'] for r in c.execute('SELECT symbol FROM watchlists WHERE user_id=? ORDER BY rowid',(user['id'],))]
    if not symbols: return []
    if market.provider_mode()=='yfinance':
        return list(await asyncio.gather(*(asyncio.to_thread(_watch_quote,s) for s in symbols)))
    return [_watch_quote(s) for s in symbols]
@app.post('/api/watchlist')
def watch_add(body:WatchlistChange,user=Depends(current_user)):
    symbol=body.symbol.upper().strip()
    if not market.instrument(symbol): raise HTTPException(400,'Unknown instrument')
    with storage.transaction() as c: c.execute('INSERT OR IGNORE INTO watchlists(user_id,symbol) VALUES(?,?)',(user['id'],symbol))
    if market.provider_mode()=='yfinance':
        try: yahoo_data.track(symbol)
        except yahoo_data.PriceUnavailable: pass
    return {'ok':True}
@app.delete('/api/watchlist/{symbol}')
def watch_delete(symbol:str,user=Depends(current_user)):
    with storage.transaction() as c: c.execute('DELETE FROM watchlists WHERE user_id=? AND symbol=?',(user['id'],symbol.upper()))
    return {'ok':True}
@app.post('/api/strategies/interpret')
def interpret(body:Prompt,user=Depends(current_user)):
    try: return strategy.interpret(body.prompt)
    except ValueError as e: fail(e)
@app.get('/api/strategies')
def strategies(user=Depends(current_user)):
    with storage.conn() as c: return storage.rows(c.execute('SELECT * FROM strategies WHERE user_id=? ORDER BY id DESC',(user['id'],)))
@app.post('/api/strategies')
def save_strategy(body:StrategyCreate,user=Depends(current_user)):
    s=body.model_dump();s['symbol']=s['symbol'].upper()
    try:strategy.validate_strategy(s)
    except ValueError as e:fail(e)
    with storage.transaction() as c:
        cur=c.execute('INSERT INTO strategies(user_id,name,symbol,timeframe,fast,slow,rsi_threshold,stop_loss,take_profit,description,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',(user['id'],s['name'],s['symbol'],s['timeframe'],s['fast'],s['slow'],s['rsi_threshold'],s['stop_loss'],s['take_profit'],s['description'],int(time.time())))
        return storage.row(c.execute('SELECT * FROM strategies WHERE id=?',(cur.lastrowid,)))
@app.delete('/api/strategies/{strategy_id}')
def delete_strategy(strategy_id:int,user=Depends(current_user)):
    with storage.transaction() as c:
        existing=storage.row(c.execute('SELECT id FROM strategies WHERE id=? AND user_id=?',(strategy_id,user['id'])))
        if not existing: raise HTTPException(404,'Strategy not found')
        c.execute('DELETE FROM backtests WHERE user_id=? AND strategy_id=?',(user['id'],strategy_id))
        c.execute('DELETE FROM strategies WHERE id=? AND user_id=?',(strategy_id,user['id']))
    return {'ok':True}
@app.post('/api/strategies/{strategy_id}/automate')
def automate(strategy_id:int,body:Toggle,user=Depends(current_user)):
    if body.enabled and user['plan']!='pro': raise HTTPException(403,'Automation is available on Pro (demo)')
    with storage.transaction() as c:
        cur=c.execute('UPDATE strategies SET enabled=? WHERE id=? AND user_id=?',(int(body.enabled),strategy_id,user['id']))
        if not cur.rowcount: raise HTTPException(404,'Strategy not found')
        storage.audit(c,user['id'],'automation_toggle',f'{strategy_id}: {body.enabled}')
    return {'ok':True,'enabled':body.enabled,'simulated':True}
@app.post('/api/strategies/{strategy_id}/backtest')
def backtest(strategy_id:int,user=Depends(current_user)):
    if user['plan']!='pro':raise HTTPException(403,'Backtesting is available on Pro (demo)')
    with storage.conn() as c: s=storage.row(c.execute('SELECT * FROM strategies WHERE id=? AND user_id=?',(strategy_id,user['id'])))
    if not s: raise HTTPException(404,'Strategy not found')
    try: result=strategy.run_backtest(s)
    except ValueError as e: fail(e)
    with storage.transaction() as c:
        cur=c.execute('INSERT INTO backtests(user_id,strategy_id,result_json,created_at) VALUES(?,?,?,?)',(user['id'],strategy_id,json.dumps(result),int(time.time())))
        result['id']=cur.lastrowid
    return result
@app.get('/api/backtests')
def backtests(user=Depends(current_user)):
    with storage.conn() as c: records=storage.rows(c.execute('SELECT b.id,b.strategy_id,b.created_at,b.result_json,s.name AS strategy_name FROM backtests b JOIN strategies s ON b.strategy_id=s.id WHERE b.user_id=? ORDER BY b.id DESC LIMIT 50',(user['id'],)))
    return [{**{k:v for k,v in r.items() if k!='result_json'},**{k:v for k,v in json.loads(r['result_json']).items() if k not in ('equity_curve','trades')}} for r in records]
@app.get('/api/backtests/{backtest_id}')
def backtest_detail(backtest_id:int,user=Depends(current_user)):
    with storage.conn() as c: b=storage.row(c.execute('SELECT * FROM backtests WHERE id=? AND user_id=?',(backtest_id,user['id'])))
    if not b: raise HTTPException(404,'Backtest not found')
    return {'id':b['id'],'strategy_id':b['strategy_id'],**json.loads(b['result_json'])}
@app.get('/api/plans')
def plans(): return [
    {'id':'free','name':'Free','price':0,'price_label':'₹0 / forever','capital':1000000,'self_upgrade_enabled':not PRODUCTION},
    {'id':'pro','name':'Pro','price':None,'price_label':'Coming Soon','capital':10000000,'self_upgrade_enabled':not PRODUCTION},
]
@app.post('/api/subscriptions/demo-upgrade')
def demo_upgrade(user=Depends(current_user)):
    if PRODUCTION:
        raise HTTPException(403,'Self-service upgrade is disabled in production. Contact an administrator to activate Pro.')
    # Upgrades only this isolated local/test account; NEVER a real payment verification route.
    with storage.transaction() as c:
        c.execute("UPDATE users SET plan='pro' WHERE id=?",(user['id'],))
        c.execute('UPDATE accounts SET balance=balance+(10000000-starting_balance),starting_balance=10000000 WHERE user_id=?',(user['id'],))
        storage.audit(c,user['id'],'demo_upgrade','Development tier upgrade')
    return {'ok':True,'message':'Pro unlocked.'}

class AdminPlanUpdate(BaseModel):
    plan: Literal['free','pro']
    days: int | None = Field(default=None,ge=1,le=3650)

@app.get('/api/admin/users')
def admin_users(q:str='',user=Depends(current_user)):
    if user['role']!='admin': raise HTTPException(403,'Admin access only')
    return storage.admin_list_users(q)

@app.put('/api/admin/users/{target_uid}/plan')
def admin_update_plan(target_uid:int,body:AdminPlanUpdate,user=Depends(current_user)):
    if user['role']!='admin': raise HTTPException(403,'Admin access only')
    try: return storage.admin_set_user_plan(user['id'],target_uid,body.plan,body.days)
    except LookupError as exc: raise HTTPException(404,str(exc)) from exc
    except ValueError as exc: fail(exc)
@app.get('/api/admin/stats')
def admin_stats(user=Depends(current_user)):
    if user['role']!='admin': raise HTTPException(403,'Admin access only')
    with storage.conn() as c:
        return {'users':c.execute('SELECT COUNT(*) FROM users').fetchone()[0], 'orders':c.execute('SELECT COUNT(*) FROM orders').fetchone()[0], 'strategies':c.execute('SELECT COUNT(*) FROM strategies').fetchone()[0], 'automations':c.execute('SELECT COUNT(*) FROM strategies WHERE enabled=1').fetchone()[0], 'recent_audit':storage.rows(c.execute('SELECT action,details,created_at FROM audit ORDER BY id DESC LIMIT 30'))}

@app.get('/api/admin/sarvam-rag')
def admin_sarvam_rag(user=Depends(current_user)):
    if user['role']!='admin': raise HTTPException(403,'Admin access only')
    from .sarvam_rag.retriever import SupabaseRagStore
    try:
        return SupabaseRagStore().get_admin_ops_summary()
    except Exception as exc:
        raise HTTPException(503,f'Sarvam RAG ops unavailable: {type(exc).__name__}') from exc

class AcademyProgressIn(BaseModel):
    scenario_id: str = Field(min_length=1,max_length=80)
    explored: bool = True
    completed: bool = False
    last_candle: int = Field(default=0,ge=0,le=10000)
    challenge_answered: str | None = Field(default=None,max_length=120)
    mode: Literal['guided','observation'] = 'guided'

@app.get('/api/academy/progress')
def academy_progress_list(user=Depends(current_user)):
    return {'items':storage.academy_get_progress(user['id'])}

@app.post('/api/academy/progress')
def academy_progress_upsert(body:AcademyProgressIn,user=Depends(current_user)):
    try:
        item=storage.academy_save_progress(
            user['id'],
            body.scenario_id,
            explored=body.explored,
            completed=body.completed,
            last_candle=body.last_candle,
            challenge_answered=body.challenge_answered,
            mode=body.mode,
        )
        return {'item':item}
    except ValueError as exc: fail(exc)
