/* TradePilot — standalone synthetic-data trading laboratory. */
'use strict';
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
const INR = (v, dec = 2) => v == null ? '—' : '₹' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const pct = (v) => v == null ? '—' : `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(2)}%`;
const signed = (v) => `${Number(v) >= 0 ? '+' : ''}${INR(v)}`;
const pos = (v) => Number(v) >= 0 ? 'positive' : 'negative';
const date = (unix) => unix ? new Date(unix * 1000).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const state = { token: '', user: null, page: 'overview', account: null, market: null, watchlist: [], symbol: 'RELIANCE', timeframe: '5m', orderSide: 'BUY', orderType: 'MARKET', chartData: [], chartVisible: 150, strategies: [], backtest: null, authMode: 'login', refreshTimer: null, marketSocket: null, marketMode: 'demo', marketStatus: null, liveQuotes: {}, cache: { accountAt: 0, marketAt: 0, watchAt: 0, homeCurve: null, homeCurveAt: 0, dirStatus: null, sarvamStatus: null } };
async function api(path, opts = {}) { const csrf = (document.cookie.match(/(?:^|; )gb_csrf=([^;]+)/) || [])[1] || ''; const headers = { 'Content-Type': 'application/json', 'X-GB-CSRF': decodeURIComponent(csrf) }; const response = await fetch('/api' + path, { ...opts, headers: { ...headers, ...opts.headers } }); let body; try { body = await response.json() } catch { body = { detail: 'Unexpected server response' } } if (!response.ok) { if (response.status === 401 && state.user) { logoutLocal(); throw new Error('Session expired. Please sign in again.') } throw new Error(typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail || 'Request failed')) } return body }
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });

function applyMarketMode(mode, status) {
  state.marketMode = mode; state.marketStatus = status || state.marketStatus;
  const foot = $('.footer'); if (foot) foot.textContent = 'GOBULL • PAPER TRADING LAB • EDUCATIONAL USE ONLY';
  const marketchip = $('.market-chip'); if (marketchip) marketchip.textContent = 'NSE';
}
function currentSubscriptionSymbols() {
  return [...new Set([state.symbol, ...(state.watchlist || []).map(x => x.symbol), 'NIFTY50', 'BANKNIFTY', 'SENSEX', 'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 'SBIN'].filter(Boolean))].slice(0, 30);
}
function syncMarketSubscriptions() {
  const ws = state.marketSocket;
  if (ws && ws.readyState === WebSocket.OPEN) { ws.send(JSON.stringify({ subscribe: currentSubscriptionSymbols() })) }
}
function applyLiveQuotes(quotes) {
  for (const q of quotes) {
    if (!q || !q.symbol) continue;
    state.liveQuotes[q.symbol] = q;
    const chg = Number(q.change_pct || 0);
    $$(`[data-gb-stock="${CSS.escape(q.symbol)}"] .gb-stock-price`).forEach(box => {
      const p = box.querySelector('strong'), c = box.querySelector('small');
      if (p) p.textContent = INR(q.ltp);
      if (c) { c.textContent = pct(chg); c.className = pos(chg) }
    });
    $$(`[data-gb-index="${CSS.escape(q.symbol)}"]`).forEach(card => {
      const p = card.querySelector('strong'), c = card.querySelector('span');
      if (p) p.textContent = Number(q.ltp || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      if (c) {
        const chgVal = Number(q.change || 0);
        const arrow = chg >= 0 ? '↗' : '↘';
        const sc = (chgVal >= 0 ? '+' : '-') + Math.abs(chgVal).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        c.textContent = `${arrow} ${sc} (${pct(chg)})`;
        c.className = pos(chg);
      }
    });
    $$(`.watch-item[data-symbol="${CSS.escape(q.symbol)}"] .watch-item-price`).forEach(box => {
      const p = box.querySelector('strong'), c = box.querySelector('small');
      if (p) p.textContent = INR(q.ltp);
      if (c) { c.textContent = pct(chg); c.className = pos(chg) }
    });
    $$(`[data-gb-pos="${CSS.escape(q.symbol)}"]`).forEach(row => {
      const ltpEl = row.querySelector('[data-gb-pos-ltp]');
      if (ltpEl) ltpEl.textContent = INR(q.ltp);
    });
    if (q.symbol === state.symbol) {
      const big = $('.gb-stock-bigprice');
      if (big) {
        big.textContent = INR(q.ltp);
        const chgNode = big.nextElementSibling;
        if (chgNode) { chgNode.textContent = `${pct(chg)} today`; chgNode.className = pos(chg) }
      }
      const cur = $('.chart-current');
      if (cur) {
        cur.textContent = INR(q.ltp);
        const chgNode = cur.nextElementSibling;
        if (chgNode) { chgNode.textContent = pct(chg); chgNode.className = pos(chg) }
      }
      const oq = $('.order-quote strong');
      if (oq) oq.textContent = INR(q.ltp);
      const qty = $('#trade-qty'), est = $('#est-cost');
      if (qty && est) est.textContent = INR(q.ltp * Math.max(0, Number(qty.value || 0)));
    }
  }
  const ts = $('.gb-market-date');
  if (ts) ts.textContent = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST';
}
function connectMarketStream() {
  if (!state.user || state.marketSocket) return;
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/market`);
  state.marketSocket = ws;
  ws.onopen = () => ws.send(JSON.stringify({ symbols: currentSubscriptionSymbols() }));
  ws.onmessage = async e => {
    try {
      const payload = JSON.parse(e.data);
      if (payload.type !== 'quotes') return;
      applyMarketMode(payload.mode, payload.status);
      const quotes = payload.quotes || [];
      if (!quotes.length) return;
      applyLiveQuotes(quotes);
    } catch (error) { console.debug('Price stream message error', error) }
  };
  ws.onclose = () => { if (state.marketSocket === ws) state.marketSocket = null; if (state.user) setTimeout(connectMarketStream, 2000) };
  ws.onerror = () => ws.close();
}

function toast(message, error = false) { const node = document.createElement('div'); node.className = 'toast' + (error ? ' error' : ''); node.textContent = message; $('#toast').appendChild(node); setTimeout(() => node.remove(), 4300) }
function showAuth() { if (state.marketSocket) { state.marketSocket.close(); state.marketSocket = null; } $('#app-shell').classList.add('hidden'); $('#auth-screen').classList.remove('hidden'); clearInterval(state.refreshTimer); state.refreshTimer = null }
function showApp() { $('#auth-screen').classList.add('hidden'); $('#app-shell').classList.remove('hidden'); const first = state.user.name.split(' ')[0]; $('#header-username').textContent = state.user.role === 'admin' ? `${first} (Admin)` : first; $('#avatar').textContent = state.user.name.split(' ').slice(0, 2).map(s => s[0] || '').join('').toUpperCase(); $('#admin-nav').classList.toggle('hidden', state.user.role !== 'admin'); const isPro = state.user.plan === 'pro'; $$('[data-pro-pill]').forEach(el => el.classList.toggle('hidden', isPro)); const upBtn = $('#sidebar-upgrade'); if (upBtn) upBtn.classList.toggle('hidden', isPro); clock(); connectMarketStream(); if (!state.refreshTimer) state.refreshTimer = setInterval(() => { if (state.user && ['terminal', 'options', 'automations'].includes(state.page)) refreshPage(true) }, 22000) }
const safeUrl = (u) => { const s = String(u || '').trim(); return /^https?:\/\//i.test(s) ? s : '#'; };
function logoutLocal() {
  state.token = '';
  state.user = null;
  state.account = null;
  state.market = null;
  state.watchlist = [];
  state.liveQuotes = {};
  state.strategies = [];
  state.backtest = null;
  state.chartData = [];
  state.cache = { accountAt: 0, marketAt: 0, watchAt: 0, homeCurve: null, homeCurveAt: 0, dirStatus: null, sarvamStatus: null };
  newsItems = []; newsSources = {}; dividendItems = [];
  if (typeof window.resetAcademyState === 'function') window.resetAcademyState();
  if (typeof window.resetReplayState === 'function') window.resetReplayState();
  showAuth();
  refreshAuthStatus();
}
async function refreshAuthStatus() { try { state.authStatus = await api('/auth/status'); } catch { state.authStatus = { admin_exists: true, bootstrap_key_required: false }; } const isRegister = state.authMode === 'register'; $('#bootstrap-field').classList.toggle('hidden', !(isRegister && state.authStatus.bootstrap_key_required)); }
async function authSubmit(e) {
  e.preventDefault();
  const email = $('#auth-email').value.trim(), password = $('#auth-password').value;
  const btn = $('#auth-submit');
  btn.disabled = true; btn.textContent = 'Please wait...';
  try {
    if (state.authMode === 'forgot') {
      const res = await post('/auth/forgot-password', { email });
      toast(res.message || 'Reset request processed');
      setAuthMode('reset');
      if (res.dev_reset_token) {
        $('#auth-reset-token').value = res.dev_reset_token;
        toast('Dev reset token pre-filled (valid 15 min)');
      }
      return;
    }
    if (state.authMode === 'reset') {
      const token = $('#auth-reset-token').value.trim();
      const res = await post('/auth/reset-password', { token, new_password: password });
      toast(res.message || 'Password updated');
      $('#auth-reset-token').value = '';
      $('#auth-password').value = '';
      setAuthMode('login');
      return;
    }
    const body = { email, password, ...(state.authMode === 'register' ? { name: $('#auth-name').value.trim(), ...($('#auth-bootstrap').value ? { bootstrap_key: $('#auth-bootstrap').value } : {}) } : {}) };
    const result = await post(`/auth/${state.authMode === 'register' ? 'register' : 'login'}`, body);
    state.user = result.user; $('#auth-bootstrap').value = '';
    await refreshAuthStatus(); showApp(); await navigate('overview'); toast('Welcome to your trading lab');
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
    const labels = { login: 'Sign in', register: 'Create account', forgot: 'Request reset token', reset: 'Reset password' };
    btn.innerHTML = (labels[state.authMode] || 'Sign in') + ' <span>→</span>';
  }
}
function setAuthMode(mode) {
  state.authMode = mode;
  const isReg = mode === 'register', isForgot = mode === 'forgot', isReset = mode === 'reset';
  $('#name-field').classList.toggle('hidden', !isReg);
  $('#reset-token-field').classList.toggle('hidden', !isReset);
  $('#password-field').classList.toggle('hidden', isForgot);
  $('#auth-password').required = !isForgot;
  $('#auth-email').closest('.field').classList.toggle('hidden', isReset);
  $('#auth-email').required = !isReset;
  $('#auth-reset-token').required = isReset;
  $('#bootstrap-field').classList.toggle('hidden', !(isReg && state.authStatus && state.authStatus.bootstrap_key_required));
  if (isReg) refreshAuthStatus();
  const titles = { login: 'Welcome back', register: 'Create your account', forgot: 'Forgot password', reset: 'Set a new password' };
  const copies = {
    login: 'Sign in to continue to your workspace.',
    register: 'Start with ₹10,00,000 in paper credits.',
    forgot: 'Enter your registered email to request a 15-minute reset token (or contact gobullinfo@gmail.com).',
    reset: 'Enter your reset token and choose a new password (min 8 characters).'
  };
  const labels = { login: 'Sign in', register: 'Create account', forgot: 'Request reset token', reset: 'Reset password' };
  $('#auth-title').textContent = titles[mode];
  $('#auth-copy').textContent = copies[mode];
  $('#auth-password-label').textContent = isReset ? 'New password' : 'Password';
  $('#auth-submit').innerHTML = `${labels[mode]} <span>→</span>`;
  $('#switch-text').textContent = isReg || isForgot || isReset ? 'Already have an account?' : 'New to GoBull?';
  $('#switch-auth').textContent = isReg || isForgot || isReset ? 'Sign in' : 'Create an account';
  $('#forgot-auth-btn').classList.toggle('hidden', isForgot || isReset);
  $('#auth-password').autocomplete = (isReg || isReset) ? 'new-password' : 'current-password';
}
function toggleAuth() { setAuthMode(state.authMode === 'login' ? 'register' : 'login'); }
function clock() { $('#clock').textContent = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) + ' IST' }
function pageHeader(title, sub, actions = '') { return `<div class="page-header"><div><div class="eyebrow-line">TRADEPILOT / ${esc(state.page.toUpperCase())}</div><h1>${title}</h1><p>${sub}</p></div><div class="page-actions">${actions}</div></div>` }
function card(label, val, foot, icon = '↗', tone = '') { return `<div class="metric-card"><div class="metric-top"><span>${label}</span><span class="metric-symbol">${icon}</span></div><div class="metric-value mono ${tone}">${val}</div><div class="metric-foot">${foot}</div></div>` }
function empty(title = 'Nothing here yet', subtitle = 'Your activity will appear here.') { return `<div class="empty"><div class="empty-icon">◎</div><strong>${title}</strong><p>${subtitle}</p></div>` }
function badgeStatus(s) { return `<span class="pill ${s.toLowerCase()}">${esc(s)}</span>` }
async function loadAccount(force = false) { if (!force && state.account && Date.now() - state.cache.accountAt < 15000) return state.account; state.account = await api('/account'); state.cache.accountAt = Date.now(); return state.account }
async function loadMarket(force = false) { if (!force && state.market && Date.now() - state.cache.marketAt < 15000) return state.market; state.market = await api('/market/overview'); state.cache.marketAt = Date.now(); applyMarketMode(state.market.mode); return state.market }
async function loadWatchlist(force = false) { if (!force && state.watchlist.length && Date.now() - state.cache.watchAt < 15000) return state.watchlist; state.watchlist = await api('/watchlist'); state.cache.watchAt = Date.now(); return state.watchlist }
async function navigate(page) { state.page = page; const navSeq = (state._navSeq = (state._navSeq || 0) + 1); $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.page === page)); $('#breadcrumb').innerHTML = `Workspace <span>/</span> ${esc({ overview: 'Overview', terminal: 'Trading Terminal', options: 'Option Chain', futures: 'Futures Terminal', news: 'Market News', sarvam: 'SarvamGB Assistant', academy: 'Market Academy', dividends: 'Dividend Calendar', strategies: 'Strategy Builder', backtests: 'Backtesting', automations: 'Automations', history: 'Order History', billing: 'Plans & Billing', settings: 'Settings', legal: 'Terms & Privacy', admin: 'Admin Panel' }[page] || page)}`; $('.sidebar').classList.remove('open'); const content = $('#content'); const loadTimer = setTimeout(() => { if (state._navSeq === navSeq && state.page === page) content.innerHTML = '<div class="loading-panel">Loading workspace...</div>' }, 450); try { await renderPage(); if (state._navSeq === navSeq && state.page === page) { window.scrollTo({ top: 0, behavior: 'instant' }) } } catch (err) { if (state._navSeq === navSeq && state.page === page) { content.innerHTML = `<div class="panel panel-body"><h3>Could not load page</h3><p>${esc(err.message)}</p><button class="btn secondary" id="retry">Retry</button></div>`; $('#retry').onclick = () => navigate(page) } } finally { clearTimeout(loadTimer) } }
async function refreshPage(quiet = false) { if (!state.user) return; try { if (quiet && document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return; if (state.page === 'overview') await renderPage(); else if (state.page === 'terminal') await renderTerminal(); else if (state.page === 'options') await renderOptions(); else if (state.page === 'automations') await renderAutomations() } catch (e) { if (!quiet) toast(e.message, true) } }
async function renderPage() { switch (state.page) { case 'overview': return renderOverview(); case 'terminal': return renderTerminal(); case 'options': return renderOptions(); case 'futures': return renderFutures(); case 'news': return renderNews(); case 'dividends': return renderDividends(); case 'strategies': return renderStrategies(); case 'backtests': return renderResearchLab(); case 'automations': return renderAutomations(); case 'history': return renderHistory(); case 'billing': return renderBilling(); case 'settings': return renderSettings(); case 'legal': return renderLegal(); case 'admin': return renderAdmin() } }
function indicesHTML(indices) { return `<div class="indices">${indices.map(i => `<div class="index-card"><div><strong>${esc(i.name)}</strong><div class="index-price mono">${INR(i.ltp)}</div><div class="small ${pos(i.change_pct)}">${pct(i.change_pct)} <span class="muted">change</span></div></div><div><svg class="spark" viewBox="0 0 100 40"><polyline fill="none" stroke="${i.change_pct >= 0 ? '#3ce1bd' : '#fc6f86'}" stroke-width="2.5" points="0,28 12,22 21,27 34,16 45,20 58,10 70,17 81,9 92,13 100,4"/></svg></div></div>`).join('')}</div>` }
function positionTable(positions) { if (!positions.length) return empty('No open positions', 'Place an order to see your holdings here.'); return `<div class="table-scroll"><table><thead><tr><th>Instrument</th><th>Qty</th><th>Avg price</th><th>Last quote</th><th>Margin held</th><th>Unrealised P&L</th><th>Action</th></tr></thead><tbody>${positions.map(p => `<tr><td class="td-bold">${esc(p.symbol)}</td><td>${p.qty}</td><td class="mono">${INR(p.avg_price)}</td><td class="mono">${INR(p.ltp)}</td><td class="mono">${INR(p.margin)}</td><td class="mono ${pos(p.unrealized_pnl)}">${signed(p.unrealized_pnl)}</td><td><button class="link-btn" data-close="${esc(p.symbol)}" data-qty="${Math.abs(p.qty)}" data-side="${p.qty > 0 ? 'SELL' : 'BUY'}">Close ↗</button></td></tr>`).join('')}</tbody></table></div>` }
function orderTable(orders, limit = 100) { if (!orders.length) return empty('No orders yet', 'Your market, limit and stop orders will appear here.'); return `<div class="table-scroll"><table><thead><tr><th>ID</th><th>Date</th><th>Symbol</th><th>Side</th><th>Qty</th><th>Type</th><th>Price</th><th>Status</th><th>Source</th><th></th></tr></thead><tbody>${orders.slice(0, limit).map(o => `<tr><td>#${o.id}</td><td>${date(o.created_at)}</td><td class="td-bold">${esc(o.symbol)}</td><td><span class="pill ${o.side.toLowerCase()}">${o.side}</span></td><td>${o.qty}</td><td>${o.order_type}</td><td class="mono">${o.fill_price ? INR(o.fill_price) : o.limit_price ? INR(o.limit_price) : o.trigger_price ? INR(o.trigger_price) : '—'}</td><td>${badgeStatus(o.status)}</td><td>${esc(o.source)}</td><td>${o.status === 'PENDING' ? `<button class="link-btn" data-cancel="${o.id}">Cancel</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` }
function attachTradeActions() { $$('[data-close]').forEach(b => b.onclick = () => submitTrade({ symbol: b.dataset.close, side: b.dataset.side, qty: Number(b.dataset.qty), order_type: 'MARKET' })); $$('[data-cancel]').forEach(b => b.onclick = async () => { try { await post(`/orders/${b.dataset.cancel}/cancel`, {}); toast('Pending order cancelled'); navigate(state.page) } catch (e) { toast(e.message, true) } }) }
async function renderOverview() { const [a, m, orders] = await Promise.all([loadAccount(), loadMarket(), api('/orders')]); $('#content').innerHTML = pageHeader(`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${esc(state.user.name.split(' ')[0])} <span style="color:var(--teal)">↗</span>`, 'Here is your virtual trading workspace. Every value uses simulated market data.', `<button class="btn primary" id="go-terminal">+ New virtual trade</button>`) + `<div class="grid four">${card('PORTFOLIO EQUITY', INR(a.equity), `Starting ${INR(a.starting_balance, 0)}`, '◇')}${card('AVAILABLE FUNDS', INR(a.available), `Margin used ${INR(a.margin_used)}`, '◈')}${card('UNREALISED P&L', signed(a.unrealized_pnl), 'From current synthetic marks', '↗', pos(a.unrealized_pnl))}${card('TOTAL RETURN', pct(a.returns_pct), `Realised ${signed(a.realized_pnl)}`, '◉', pos(a.returns_pct))}</div><div class="section-label">MARKET SNAPSHOT <span class="muted">· SIMULATED, NOT LIVE</span></div>${indicesHTML(m.indices)}<div class="grid two"><section class="panel"><div class="panel-head"><div><h3>Market watch</h3><p>Sample equities · synthetic marks</p></div><button class="link-btn" id="watch-all">Open terminal →</button></div><div class="table-scroll"><table><thead><tr><th>Symbol</th><th>Demo Price</th><th>Change</th></tr></thead><tbody>${m.movers.map(i => `<tr><td class="td-bold">${esc(i.symbol)}<div class="muted small">${esc(i.name)}</div></td><td class="mono">${INR(i.ltp)}</td><td class="${pos(i.change_pct)}">${pct(i.change_pct)}</td></tr>`).join('')}</tbody></table></div></section><section class="panel"><div class="panel-head"><div><h3>Your open positions</h3><p>${a.positions.length} active · ${a.pending_orders} pending orders</p></div><button id="view-history" class="link-btn">Order history →</button></div>${a.positions.length ? positionTable(a.positions) : empty('Your portfolio is ready', 'Use your ₹10L demo balance to explore virtual trades.')}</section></div><div class="section-label">LATEST ORDERS</div><section class="panel">${orderTable(orders, 5)}</section><div class="block-note mt16"><strong>Educational simulation:</strong> Prices, option contracts, charts and fills are synthetic. This app never connects to a broker or places real trades. Results do not indicate actual market performance.</div>`; $('#go-terminal').onclick = () => navigate('terminal'); $('#watch-all').onclick = () => navigate('terminal'); $('#view-history').onclick = () => navigate('history'); attachTradeActions() }
async function renderTerminal() { const [a, watch, q, candles, orders] = await Promise.all([loadAccount(), api('/watchlist'), api('/market/quote/' + encodeURIComponent(state.symbol)), api(`/market/candles/${encodeURIComponent(state.symbol)}?timeframe=${state.timeframe}&count=240`), api('/orders')]); state.watchlist = watch; state.chartData = candles.candles; $('#content').innerHTML = pageHeader('Trading Terminal', 'Place stock and option orders.') + `<div class="terminal-layout"><section class="panel watchlist-panel"><div class="panel-head"><div><h3>Watchlist</h3><p>${watch.length} instruments</p></div><button class="link-btn" id="watch-add-btn">+</button></div><div style="padding:12px"><input class="search-input" id="watch-search" placeholder="Search symbols..."></div><div class="watchlist-items" id="watch-items">${watchItems(watch)}</div><div id="watch-search-results"></div></section><section class="panel chart-panel"><div class="panel-head"><div class="chart-meta"><span class="chart-symbol">${esc(state.symbol)}</span><span class="badge">${esc(q.exchange)}</span><span class="chart-current mono">${INR(q.ltp)}</span><span class="${pos(q.change_pct)}">${pct(q.change_pct)}</span></div><select id="timeframe" class="select-sm">${['1m', '5m', '15m', '1h', '1d'].map(tf => `<option ${tf === state.timeframe ? 'selected' : ''}>${tf}</option>`).join('')}</select></div><div class="chart-wrapper"><canvas id="price-chart"></canvas></div><div class="chart-legend">Candles: Open / High / Low / Close</div></section><section class="panel order-panel"><div class="panel-head"><h3>Place order</h3></div><div class="panel-body"><div class="side-toggle"><button id="side-buy" class="buy ${state.orderSide === 'BUY' ? 'selected' : ''}">BUY</button><button id="side-sell" class="sell ${state.orderSide === 'SELL' ? 'selected' : ''}">SELL</button></div><div class="order-quote"><div><small>Instrument</small><b>${esc(state.symbol)}</b></div><div><small>LTP</small><strong>${INR(q.ltp)}</strong></div><div><small>Contract</small><span>${esc(q.type)} ${q.type === 'OPTION' ? '· Lot ' + q.lot_size : ''}</span></div></div><form id="trade-form"><div class="field"><label>Order type</label><select id="order-type" class="control"><option value="MARKET">Market</option><option value="LIMIT">Limit</option><option value="STOP">Stop trigger</option></select></div><div class="form-row"><div class="field"><label>Quantity</label><input id="trade-qty" type="number" min="1" value="${q.lot_size || 1}" required></div><div class="field hidden" id="price-field"><label id="price-label">Limit price</label><input id="trade-price" type="number" min=".01" step=".01" value="${q.ltp}"></div></div><div class="balance-line"><span>Estimated notional</span><strong id="est-cost">${INR(q.ltp * (q.lot_size || 1))}</strong></div><div class="balance-line"><span>Available funds</span><strong>${INR(a.available)}</strong></div><button class="btn ${state.orderSide === 'BUY' ? 'buy' : 'sell'} w100" type="submit" id="order-submit">${state.orderSide} ${esc(state.symbol)} →</button><div class="form-note">Pending orders are checked periodically.</div></form></div></section></div><section class="panel terminal-below"><div class="panel-head"><div class="tab-row"><button class="tab active" id="tab-positions">Positions (${a.positions.length})</button><button class="tab" id="tab-orders">Orders (${orders.length})</button></div><div class="muted small">Automated refresh every 22 seconds</div></div><div id="terminal-table">${positionTable(a.positions)}</div></section>`; $('#timeframe').onchange = e => { state.timeframe = e.target.value; renderTerminal() }; $('#side-buy').onclick = () => { state.orderSide = 'BUY'; renderTerminal() }; $('#side-sell').onclick = () => { state.orderSide = 'SELL'; renderTerminal() }; $('#order-type').onchange = e => { $('#price-field').classList.toggle('hidden', e.target.value === 'MARKET'); $('#price-label').textContent = e.target.value === 'LIMIT' ? 'Limit price' : 'Trigger price' }; $('#trade-qty').oninput = () => $('#est-cost').textContent = INR(q.ltp * Math.max(0, Number($('#trade-qty').value || 0))); $('#trade-form').onsubmit = async e => { e.preventDefault(); const type = $('#order-type').value, p = Number($('#trade-price').value); await submitTrade({ symbol: state.symbol, side: state.orderSide, qty: Number($('#trade-qty').value), order_type: type, ...(type === 'LIMIT' ? { limit_price: p } : type === 'STOP' ? { trigger_price: p } : {}) }) }; $('#tab-positions').onclick = () => { switchTab('positions'); $('#terminal-table').innerHTML = positionTable(a.positions); attachTradeActions() }; $('#tab-orders').onclick = () => { switchTab('orders'); $('#terminal-table').innerHTML = orderTable(orders); attachTradeActions() }; $('#watch-search').oninput = e => searchWatch(e.target.value, watch); $('#watch-add-btn').onclick = () => { const sym = prompt('Enter a stock symbol (example: SBIN)'); if (sym) addWatch(sym) }; bindWatchItems(); attachTradeActions(); drawChart($('#price-chart'), state.chartData, 'candles') }
function switchTab(s) { $('#tab-positions').classList.toggle('active', s === 'positions'); $('#tab-orders').classList.toggle('active', s === 'orders') }
function watchItems(items) { return items.map(i => `<div class="watch-item ${state.symbol === i.symbol ? 'active' : ''}" data-symbol="${esc(i.symbol)}"><div><strong>${esc(i.symbol)}</strong><small>${esc(i.type)}</small></div><div class="watch-item-price"><strong class="mono">${INR(i.ltp)}</strong><small class="${pos(i.change_pct)}">${pct(i.change_pct)}</small></div></div>`).join('') }
function bindWatchItems() { $$('[data-symbol]').forEach(node => node.onclick = () => { state.symbol = node.dataset.symbol; navigate('terminal') }) }
async function searchWatch(v, watch) { $('#watch-items').innerHTML = watchItems(watch.filter(i => (i.symbol + i.name).toLowerCase().includes(v.toLowerCase()))); bindWatchItems(); const results = $('#watch-search-results'); if (!v.trim()) { results.innerHTML = ''; return } try { const all = await api('/market/instruments?q=' + encodeURIComponent(v.trim())); const newItems = all.filter(i => !watch.some(w => w.symbol === i.symbol)); results.innerHTML = newItems.length ? `<div style="padding:7px 12px;color:#718ba3;font-size:10px">ADD INSTRUMENT</div>` + newItems.slice(0, 5).map(i => `<div class="watch-item"><strong>${esc(i.symbol)}</strong><button class="link-btn" data-add="${esc(i.symbol)}">+ Add</button></div>`).join('') : ''; $$('[data-add]').forEach(b => b.onclick = () => addWatch(b.dataset.add)) } catch { } }
async function addWatch(symbol) { try { await post('/watchlist', { symbol }); state.cache.watchAt = 0; toast(symbol.toUpperCase() + ' added'); renderTerminal() } catch (e) { toast(e.message, true) } }
async function submitTrade(payload) { try { const order = await post('/orders', payload); state.cache.accountAt = 0; toast(order.status === 'FILLED' ? `Filled: ${payload.side} ${payload.qty} ${payload.symbol}` : `Order #${order.id} pending`); navigate(state.page) } catch (e) { toast(e.message, true) } }
function drawChart(canvas, data, mode = 'candles') { if (!canvas || !data || !data.length) return; const box = canvas.getBoundingClientRect(); const w = Math.max(250, box.width), h = Math.max(180, box.height), dpr = window.devicePixelRatio || 1; canvas.width = w * dpr; canvas.height = h * dpr; const ctx = canvas.getContext('2d'); ctx.scale(dpr, dpr); const left = 13, right = 77, top = 12, bottom = 28; const pw = w - left - right, ph = h - top - bottom; const vals = mode === 'candles' ? data.map(x => [x.low, x.high]).flat() : data.map(x => x.equity); const lo = Math.min(...vals) * .998, hi = Math.max(...vals) * 1.002, span = hi - lo || 1; const y = v => top + (hi - v) / span * ph; ctx.clearRect(0, 0, w, h); ctx.font = '10px Arial'; ctx.textAlign = 'left'; for (let i = 0; i <= 5; i++) { const yy = top + (ph * i / 5); ctx.strokeStyle = '#243146'; ctx.lineWidth = .7; ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(left + pw, yy); ctx.stroke(); ctx.fillStyle = '#8395aa'; const label = hi - (hi - lo) * i / 5; ctx.fillText(mode === 'candles' ? label.toFixed(2) : '₹' + Math.round(label).toLocaleString('en-IN'), left + pw + 7, yy + 3) } if (mode === 'candles') { const visible = data.slice(-Math.min(state.chartVisible, data.length)); const bar = pw / visible.length; visible.forEach((d, i) => { const x = left + i * bar + bar / 2; const green = d.close >= d.open; ctx.strokeStyle = green ? '#3be1bd' : '#f26c81'; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = Math.max(1, Math.min(2, bar * .3)); ctx.beginPath(); ctx.moveTo(x, y(d.high)); ctx.lineTo(x, y(d.low)); ctx.stroke(); const yy = Math.min(y(d.open), y(d.close)), height = Math.max(1, Math.abs(y(d.open) - y(d.close))); ctx.fillRect(x - Math.max(1, bar * .3), yy, Math.max(2, bar * .6), height) }) } else { ctx.strokeStyle = '#3ce1bd'; ctx.lineWidth = 2; ctx.beginPath(); data.forEach((d, i) => { const xx = left + pw * i / Math.max(1, data.length - 1), yy = y(d.equity); i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy) }); ctx.stroke(); ctx.lineTo(left + pw, top + ph); ctx.lineTo(left, top + ph); ctx.closePath(); ctx.fillStyle = '#3ce1bd10'; ctx.fill() } ctx.fillStyle = '#74879d'; ctx.textAlign = 'left'; ctx.fillText(date(data[0].time).split(',')[0], left, h - 7); ctx.textAlign = 'right'; ctx.fillText(date(data[data.length - 1].time).split(',')[0], left + pw, h - 7) }
async function renderOptions() { const underlying = state.optionUnderlying || 'NIFTY50'; const chain = await api('/market/options/' + underlying); $('#content').innerHTML = pageHeader('Synthetic Option Chain', 'Illustrative CE/PE contract premiums. No exchange option data or actual expiry.', `<select id="underlying" class="select-sm"><option value="NIFTY50">NIFTY 50</option><option value="BANKNIFTY" ${underlying === 'BANKNIFTY' ? 'selected' : ''}>BANK NIFTY</option></select>`) + `<div class="grid three mb16">${card('UNDERLYING (DEMO)', INR(chain.underlying_ltp), 'Generated price · not live', '◈')}${card('CONTRACT RANGE', `${chain.rows.length} strikes`, 'Synthetic calls and puts', '▤')}${card('EXPIRY', 'DEMO', 'Not exchange-tradeable', '◇')}</div><div class="panel"><div class="panel-head"><div><h3>${esc(underlying)} · Option Chain</h3><p>Click a contract to open it in the trading terminal. Lot sizes are illustrative.</p></div><span class="badge">NO LIVE PRICES</span></div><div class="table-scroll"><table class="option-table"><thead><tr><th>CE action</th><th>CE premium</th><th>CE change</th><th style="text-align:center">STRIKE</th><th>PE change</th><th>PE premium</th><th>PE action</th></tr></thead><tbody>${chain.rows.map(r => `<tr><td class="ce"><button data-option="${esc(r.ce.symbol)}">Trade CE ↗</button></td><td class="mono ce">${INR(r.ce.ltp)}</td><td class="ce ${pos(r.ce.change_pct)}">${pct(r.ce.change_pct)}</td><td class="strike ${Math.abs(chain.underlying_ltp - r.strike) < (underlying === 'NIFTY50' ? 25 : 50) ? 'atm' : ''}">${INR(r.strike, 0)}</td><td class="pe ${pos(r.pe.change_pct)}">${pct(r.pe.change_pct)}</td><td class="mono pe">${INR(r.pe.ltp)}</td><td class="pe"><button data-option="${esc(r.pe.symbol)}">Trade PE ↗</button></td></tr>`).join('')}</tbody></table></div></div><div class="block-note mt16"><b>Important:</b> These options have no real expiry, settlement, implied volatility, open interest or contract master. They are educational placeholders. Never use displayed premiums for financial decisions.</div>`; $('#underlying').onchange = e => { state.optionUnderlying = e.target.value; renderOptions() }; $$('[data-option]').forEach(b => b.onclick = () => { state.symbol = b.dataset.option; navigate('terminal') }) }
async function renderStrategies() { state.strategies = await api('/strategies'); const s = state.strategies; $('#content').innerHTML = pageHeader('Strategy Builder', 'Convert plain-English ideas into editable, rule-based EMA/RSI strategies.', `<span class="badge">LOCAL RULE PARSER</span>`) + `<div class="strategy-layout"><section class="panel"><div class="panel-head"><div><h3>Describe your trading idea</h3><p>Natural-language parser · defaults to 9/21 EMA and RSI 50</p></div><span class="badge">✧ BUILDER</span></div><div class="panel-body"><div class="field"><label>Strategy description</label><textarea id="strategy-prompt" placeholder="Create a RELIANCE strategy with 9 EMA and 21 EMA, RSI above 55, 1% stop loss and 2% target on 5 min candles."></textarea></div><div class="prompt-samples"><button class="sample" data-prompt="Create a RELIANCE 9 EMA and 21 EMA strategy with RSI above 55, stop loss 1% and target 2% on 5 min charts">9/21 EMA crossover</button><button class="sample" data-prompt="Build a TCS 5 EMA and 20 EMA strategy with RSI above 50, stop loss 1.5% and target 3% on 15 min charts">TCS momentum</button><button class="sample" data-prompt="Create an INFY 10 EMA and 30 EMA strategy with RSI above 60, stop loss 2% and target 4% on daily charts">INFY swing</button></div><button id="interpret-btn" class="btn primary w100">✳ Generate strategy rules →</button><div class="tagline mt16">ⓘ The local parser recognises a limited set of fields. It is not an LLM or personalised investment advice. Always review the rules.</div><div id="strategy-result"></div></div></section><section class="panel"><div class="panel-head"><div><h3>My strategies</h3><p>${s.length} saved strategies</p></div><button class="link-btn" id="strategies-refresh">Refresh ↻</button></div><div class="panel-body" id="strategy-cards">${s.length ? s.map(strategyCard).join('') : empty('No strategies saved', 'Describe your first strategy and save it here.')}</div></section></div>`; $$('.sample').forEach(b => b.onclick = () => { $('#strategy-prompt').value = b.dataset.prompt }); $('#interpret-btn').onclick = async () => { try { const result = await post('/strategies/interpret', { prompt: $('#strategy-prompt').value }); renderStrategyForm(result); toast('Rules generated — please review') } catch (e) { toast(e.message, true) } }; $('#strategies-refresh').onclick = renderStrategies; attachStrategyActions() }
function renderStrategyForm(s) { $('#strategy-result').innerHTML = `<div class="result-box"><h4>✓ Generated rules — edit before saving</h4><form id="strategy-form"><div class="field"><label>Strategy name</label><input id="s-name" value="${esc(s.name)}" maxlength="100" required></div><div class="rule-grid"><div class="field"><label>Stock</label><input id="s-symbol" value="${esc(s.symbol)}" required></div><div class="field"><label>Timeframe</label><select id="s-timeframe">${['1m', '5m', '15m', '1h', '1d'].map(x => `<option ${x === s.timeframe ? 'selected' : ''}>${x}</option>`).join('')}</select></div><div class="field"><label>Fast EMA</label><input id="s-fast" type="number" min="2" max="149" value="${s.fast}"></div><div class="field"><label>Slow EMA</label><input id="s-slow" type="number" min="3" max="150" value="${s.slow}"></div><div class="field"><label>RSI above</label><input id="s-rsi" type="number" min="5" max="95" value="${s.rsi_threshold}"></div><div class="field"><label>Stop loss %</label><input id="s-sl" type="number" min=".1" max="30" step=".1" value="${s.stop_loss}"></div><div class="field"><label>Take profit %</label><input id="s-tp" type="number" min=".1" max="100" step=".1" value="${s.take_profit}"></div></div><button class="btn primary w100" type="submit">Save strategy →</button></form></div>`; $('#strategy-form').onsubmit = async e => { e.preventDefault(); const obj = { name: $('#s-name').value, symbol: $('#s-symbol').value.toUpperCase(), timeframe: $('#s-timeframe').value, fast: Number($('#s-fast').value), slow: Number($('#s-slow').value), rsi_threshold: Number($('#s-rsi').value), stop_loss: Number($('#s-sl').value), take_profit: Number($('#s-tp').value), description: $('#strategy-prompt').value }; try { await post('/strategies', obj); toast('Strategy saved'); renderStrategies() } catch (err) { toast(err.message, true) } } }
function strategyCard(s) { return `<article class="strategy-card"><div class="strategy-card-top"><h4>${esc(s.name)}</h4>${badgeStatus(s.enabled ? 'ACTIVE' : 'PENDING')}</div><p>${esc(s.symbol)} · ${esc(s.timeframe)} · EMA ${s.fast}/${s.slow} · RSI ${s.rsi_threshold} · SL ${s.stop_loss}% · TP ${s.take_profit}%</p><div class="buttons"><button class="btn btn-sm secondary" data-backtest="${s.id}">◴ Backtest</button><button class="btn btn-sm ${s.enabled ? 'danger' : 'primary'}" data-auto="${s.id}" data-enabled="${s.enabled}">${s.enabled ? '■ Stop' : '▶ Automate'}</button><button class="btn btn-sm secondary" data-delete-strategy="${s.id}">Delete</button></div></article>` }
function attachStrategyActions() { $$('[data-backtest]').forEach(b => b.onclick = () => runBacktest(Number(b.dataset.backtest))); $$('[data-auto]').forEach(b => b.onclick = () => toggleAutomation(Number(b.dataset.auto), b.dataset.enabled !== '1')); $$('[data-delete-strategy]').forEach(b => b.onclick = async () => { if (!confirm('Delete this strategy and its backtests?')) return; try { await api(`/strategies/${b.dataset.deleteStrategy}`, { method: 'DELETE' }); toast('Strategy deleted'); renderPage() } catch (e) { toast(e.message, true) } }) }
async function toggleAutomation(id, enabled) { try { await post(`/strategies/${id}/automate`, { enabled }); toast(enabled ? 'Automation enabled for synthetic prices' : 'Automation stopped'); renderPage() } catch (e) { toast(e.message, true) } }
async function runBacktest(id) { try { toast('Running historical simulation...'); const result = await post(`/strategies/${id}/backtest`, {}); state.backtest = result; await navigate('backtests') } catch (e) { toast(e.message, true) } }
async function renderBacktests() { const [strats, history] = await Promise.all([api('/strategies'), api('/backtests')]); let current = state.backtest; if (!current && history.length) { try { current = await api(`/backtests/${history[0].id}`) } catch { } } $('#content').innerHTML = pageHeader('Backtesting Lab', 'Test EMA crossover strategies on synthetic candle history.', `<span class="badge">NO HISTORICAL EXCHANGE DATA</span>`) + `<section class="panel mb16"><div class="panel-head"><div><h3>Run a strategy</h3><p>Tests up to 850 available candles with slippage and fees. Historical availability varies by provider.</p></div></div><div class="panel-body"><div class="toolbar"><select class="select-sm" id="bt-select">${strats.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select><button class="btn primary" id="bt-run" ${strats.length ? '' : 'disabled'}>▶ Run backtest</button><button class="btn secondary" id="bt-build">+ Create strategy</button></div>${state.user.plan === 'pro' ? '' : '<div class="tagline mt16">Backtests are in the Pro Demo tier. Upgrade for free in this prototype; no payment collected.</div>'}</div></section><div id="bt-output">${current ? backtestHTML(current) : empty('Run your first backtest', 'Create a strategy and test it against available historical candles.')}</div>${history.length ? `<section class="panel mt16"><div class="panel-head"><h3>Saved runs</h3></div><div class="table-scroll"><table><thead><tr><th>Run</th><th>Strategy</th><th>Return</th><th>Trades</th><th>Win rate</th><th>Date</th><th></th></tr></thead><tbody>${history.map(h => `<tr><td>#${h.id}</td><td class="td-bold">${esc(h.strategy_name)}</td><td class="${pos(h.return_pct)}">${pct(h.return_pct)}</td><td>${h.total_trades}</td><td>${h.win_rate}%</td><td>${date(h.created_at)}</td><td><button class="link-btn" data-open-bt="${h.id}">View →</button></td></tr>`).join('')}</tbody></table></div></section>` : ''}`; $('#bt-run').onclick = () => runBacktest(Number($('#bt-select').value)); $('#bt-build').onclick = () => navigate('strategies'); $$('[data-open-bt]').forEach(b => b.onclick = async () => { state.backtest = await api(`/backtests/${b.dataset.openBt}`); renderBacktests() }); if (current) drawChart($('#equity-chart'), current.equity_curve, 'equity') }
function backtestHTML(r) { return `<div class="grid four mb16">${card('TOTAL RETURN', pct(r.return_pct), `${INR(r.start_capital, 0)} starting capital`, '↗', pos(r.return_pct))}${card('WIN RATE', `${r.win_rate}%`, `${r.wins} wins · ${r.losses} losses`, '◎')}${card('MAX DRAWDOWN', `${r.max_drawdown_pct}%`, 'Historical simulated peak-to-trough', '◢')}${card('TRADES', r.total_trades, `Profit factor ${r.profit_factor ?? 'N/A'}`, '▥')}</div><section class="panel mb16"><div class="panel-head"><div><h3>Simulated equity curve · ${esc(r.symbol)}</h3><p>Ending capital ${INR(r.end_capital)} · ${esc(r.timeframe)} candles</p></div></div><div class="panel-body equity-box"><canvas id="equity-chart" style="width:100%;height:100%"></canvas></div></section><section class="panel"><div class="panel-head"><h3>Backtest trade log</h3><span class="badge">${r.total_trades} TRADES</span></div>${r.trades.length ? `<div class="table-scroll"><table><thead><tr><th>Entry time</th><th>Exit time</th><th>Qty</th><th>Entry</th><th>Exit</th><th>Net P&L</th><th>Exit reason</th></tr></thead><tbody>${r.trades.slice(-50).reverse().map(t => `<tr><td>${date(t.entry_time)}</td><td>${date(t.exit_time)}</td><td>${t.qty}</td><td>${INR(t.entry)}</td><td>${INR(t.exit)}</td><td class="${pos(t.pnl)}">${signed(t.pnl)}</td><td>${esc(t.reason)}</td></tr>`).join('')}</tbody></table></div>` : empty('No trades triggered', 'Try changing the EMA periods or RSI threshold.')}</section><div class="tagline mt16">${esc(r.assumptions)}</div>` }
async function renderAutomations() { const s = await api('/strategies'); const enabled = s.filter(x => x.enabled); $('#content').innerHTML = pageHeader('Automation Centre', 'Run virtual strategies on the server while your computer is off.', `<button class="btn primary" id="auto-create">+ Create strategy</button>`) + `<div class="grid three mb16">${card('ACTIVE STRATEGIES', enabled.length, `${s.length} saved total`, '⌁')}${card('EXECUTION MODE', 'Virtual only', 'No broker API connected', '◎')}${card('MONITORING', 'Every 12 sec', 'Checks available candles', '◴')}</div><div class="panel"><div class="panel-head"><div><h3>Automation controls</h3><p>Strategies evaluate completed historical candles, then may create virtual orders.</p></div><span class="badge">PAPER ONLY</span></div><div class="panel-body">${s.length ? s.map(strategyCard).join('') : empty('No automations configured', 'Create a strategy to enable scheduled strategy evaluation.')}</div></div><div class="block-note mt16"><strong>Execution limitations:</strong> Strategy signals are polled every 12 seconds; stop-loss and target apply in backtests, not as continuously managed live automation exits. A strategy may have no trigger for a long time. This is a demo, not a production-grade automated trading service.</div>`; $('#auto-create').onclick = () => navigate('strategies'); attachStrategyActions() }
async function renderHistory() { const [orders, ledger, a] = await Promise.all([api('/orders'), api('/ledger'), loadAccount()]); $('#content').innerHTML = pageHeader('Order History', 'Review every virtual order, trade fill and simulated wallet movement.', `<button id="new-order" class="btn primary">+ New order</button>`) + `<div class="grid three mb16">${card('TOTAL ORDERS', orders.length, 'Last 200 orders shown', '▥')}${card('FILLED ORDERS', orders.filter(o => o.status === 'FILLED').length, 'Simulation execution history', '◉')}${card('REALISED P&L', signed(a.realized_pnl), 'Booked virtual profit and loss', '↗', pos(a.realized_pnl))}</div><section class="panel mb16"><div class="panel-head"><h3>All orders</h3><span class="badge">${orders.length} RECORDS</span></div>${orderTable(orders)}</section><section class="panel"><div class="panel-head"><h3>Virtual funds ledger</h3></div><div class="table-scroll"><table><thead><tr><th>Date</th><th>Type</th><th>Details</th><th>Amount</th></tr></thead><tbody>${ledger.map(l => `<tr><td>${date(l.created_at)}</td><td>${esc(l.kind.replace('_', ' '))}</td><td>${esc(l.details || '—')}</td><td class="${pos(l.amount)}">${signed(l.amount)}</td></tr>`).join('')}</tbody></table></div></section>`; $('#new-order').onclick = () => navigate('terminal'); attachTradeActions() }
async function renderBilling() {
  const plans = await api('/plans');
  const uName = state.user?.name || '';
  const uEmail = state.user?.email || '';
  const mailBody = `Hello GoBull Team,\n\nPlease activate Pro tier access for my GoBull account.\n\nRegistered Name: ${uName}\nRegistered Email: ${uEmail}\nRequested Plan: Pro (30 Days / Lifetime)\n\nThank you!`;
  const mailtoHref = `mailto:gobullinfo@gmail.com?subject=${encodeURIComponent('Request for GoBull Pro Tier Access')}&body=${encodeURIComponent(mailBody)}`;
  const copyText = async (txt, msg) => {
    try { await navigator.clipboard.writeText(txt); toast(msg); }
    catch { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(msg); }
  };
  $('#content').innerHTML = pageHeader('Plans & Billing', 'Compare Free and Pro tiers.') + `
    <div class="grid two">
      ${plans.map(p => `<article class="plan-card ${p.id === 'pro' ? 'featured' : ''}" ${p.id === 'pro' && state.user.plan !== 'pro' ? 'id="pro-plan-card" style="cursor:pointer"' : ''}>
        <span class="badge">${p.id === 'pro' ? 'PRO TIER' : 'FREE TIER'}</span>
        <h3>${esc(p.name)}</h3>
        <div class="plan-price">${p.id === 'pro' ? '<span style="font-size:22px">Admin-Activated</span><small> · Coming Soon</small>' : `${INR(0, 0)}<small> / forever</small>`}</div>
        <p class="muted">Paper capital: ${INR(p.capital, 0)}</p>
        <ul class="plan-features">${(p.id === 'pro'
      ? ['Everything in Free tier', '₹1,00,00,000 (1 Cr) paper balance', 'Unlimited Advanced Backtesting Lab', 'Strategy Automations', '7-Day Historical Market Replay', 'Futures Terminal', 'SarvamGB AI Assistant (5 questions/hr)']
      : ['Home, Watchlist & Equity Trading', '₹10,00,000 (10L) paper balance', 'Futures Terminal & Trading Journal', 'Market News, Dividends & Community', '2 strategy backtests per month', 'SarvamGB Assistant (5 questions/hr)']
    ).map(x => `<li>${x}</li>`).join('')}</ul>
        ${p.id === state.user.plan
      ? '<button class="btn secondary w100" disabled>Current plan</button>'
      : p.id === 'pro'
        ? '<button id="request-pro-access" class="btn primary w100">Request Access</button>'
        : '<button class="btn secondary w100" disabled>Free tier</button>'}
      </article>`).join('')}
    </div>
    <section id="pro-request-panel" class="panel mt16 hidden">
      <div class="panel-head">
        <div>
          <h3>How to Activate Pro Tier (Manual Access)</h3>
          <p>Send us an email from your registered address and our team will activate Pro on your account.</p>
        </div>
        <span class="badge">MANUAL ACTIVATION</span>
      </div>
      <div class="panel-body">
        <div class="setting-box mb16">
          <h4>Step 1 · Send email to</h4>
          <p style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:6px">
            <strong id="pro-support-email">gobullinfo@gmail.com</strong>
            <button type="button" id="copy-pro-email" class="btn secondary">Copy Email</button>
            <a href="${mailtoHref}" class="btn primary">Open Mail App</a>
          </p>
        </div>
        <div class="setting-box mb16">
          <h4>Step 2 · Ready-to-copy email format</h4>
          <p class="muted" style="margin:4px 0 8px">Include your registered GoBull name and email so we can upgrade your account from the Admin Dashboard.</p>
          <textarea id="pro-email-template" class="input" rows="8" readonly style="width:100%;font-family:monospace;font-size:13px;line-height:1.45">${esc(`Subject: Request for GoBull Pro Tier Access\n\n${mailBody}`)}</textarea>
          <div style="margin-top:10px;display:flex;gap:10px;flex-wrap:wrap">
            <button type="button" id="copy-pro-template" class="btn primary">Copy Email Format</button>
          </div>
        </div>
        <div class="tagline">Step 3 · No payment or verification is required currently. Pro promotion is done manually by our admin team and takes up to 3 business days.</div>
      </div>
    </section>`;
  const reqPanel = $('#pro-request-panel');
  const openReq = () => {
    if (!reqPanel) return;
    reqPanel.classList.remove('hidden');
    reqPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const reqBtn = $('#request-pro-access');
  if (reqBtn) reqBtn.onclick = e => { e.stopPropagation(); openReq(); };
  const proCard = $('#pro-plan-card');
  if (proCard) proCard.onclick = () => openReq();
  const copyEmailBtn = $('#copy-pro-email');
  if (copyEmailBtn) copyEmailBtn.onclick = () => copyText('gobullinfo@gmail.com', 'Email address copied');
  const copyTplBtn = $('#copy-pro-template');
  if (copyTplBtn) copyTplBtn.onclick = () => copyText($('#pro-email-template').value, 'Email format copied');
}
async function renderSettings() {
  $('#content').innerHTML = pageHeader('Account Settings', 'Your simulation account, legal policies, and account deletion.') + `
    <div class="grid two">
      <section class="panel">
        <div class="panel-head"><h3>Trader profile</h3></div>
        <div class="panel-body">
          <div class="setting-box"><h4>Name</h4><p>${esc(state.user.name)}</p></div>
          <div class="setting-box"><h4>Email</h4><p>${esc(state.user.email)}</p></div>
          <div class="setting-box"><h4>Access tier</h4><p>${esc(state.user.plan.toUpperCase())} · ${state.user.role === 'admin' ? 'Administrator' : 'Trader'}</p></div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:18px">
            <button id="signout-settings" class="btn secondary">Sign out</button>
            <button id="open-legal-settings" class="btn secondary">Terms, Privacy &amp; Refund Policy</button>
          </div>
          <div class="setting-box" style="border-color:#6a3346">
            <h4 style="color:#ff9dad">Danger Zone · Delete Account</h4>
            <p class="small">Permanently deletes your GoBull account, virtual portfolios, orders, strategies, Trading Journal, and Academy progress. This cannot be undone.</p>
            <form id="delete-account-form" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
              <input id="delete-account-password" type="password" class="control" required placeholder="Enter current password" style="flex:1;min-width:180px">
              <button type="submit" class="btn danger" id="delete-account-btn">Delete Account</button>
            </form>
          </div>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h3>Platform safeguards</h3></div>
        <div class="panel-body">
          <div class="setting-box"><h4>Market data</h4><p>Configurable synthetic demo or personal yfinance research feed. Yahoo data may be delayed, stale or unavailable and is not licensed for public redistribution.</p></div>
          <div class="setting-box"><h4>Execution</h4><p>Entirely simulated backend orders. No connection to a real brokerage or deposit account.</p></div>
          <div class="setting-box"><h4>AI and backtesting</h4><p>Local keyword-based rule parsing, EMA/RSI strategy logic and historical paper simulation. Not an AI recommendation engine.</p></div>
          <div class="setting-box"><h4>Security &amp; Support</h4><p>Password hashes use PBKDF2. Session tokens expire in seven days. For support or bug reports, email <strong>gobullinfo@gmail.com</strong> (response within 24–48 hours).</p></div>
        </div>
      </section>
    </div>`;
  $('#signout-settings').onclick = async () => { try { await post('/auth/logout', {}) } catch { } logoutLocal() };
  $('#open-legal-settings').onclick = () => navigate('legal');
  $('#delete-account-form').onsubmit = async (e) => {
    e.preventDefault();
    const pwd = $('#delete-account-password').value;
    if (!confirm('Are you sure you want to permanently delete your GoBull account and all simulation records?')) return;
    const btn = $('#delete-account-btn'); btn.disabled = true;
    try {
      await api('/account', { method: 'DELETE', body: JSON.stringify({ password: pwd }) });
      toast('Account deleted permanently');
      logoutLocal();
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false;
    }
  };
}
function legalHTML() {
  return `
    <div class="grid two">
      <section class="panel"><div class="panel-head"><h3>Terms of Service</h3></div><div class="panel-body">
        <div class="setting-box"><h4>Educational Simulation Only</h4><p>GoBull is a virtual paper-trading and market-learning simulator. No real money, real brokerage execution, demat connectivity, or deposit/withdrawal service is provided.</p></div>
        <div class="setting-box"><h4>No Investment Advice</h4><p>Neither GoBull, SarvamGB Assistant, Strategy Builder, nor Market Academy provides SEBI-registered investment advice, stock tips, or guaranteed returns. Users are solely responsible for independent financial decisions.</p></div>
        <div class="setting-box"><h4>Acceptable Use</h4><p>Do not attempt to bypass rate limits, scrape endpoints, or misuse community/admin features. Accounts may be suspended for abuse.</p></div>
      </div></section>
      <section class="panel"><div class="panel-head"><h3>Privacy Policy</h3></div><div class="panel-body">
        <div class="setting-box"><h4>Data We Collect</h4><p>We store your registered name, email address, PBKDF2-hashed password, and virtual simulator records (orders, portfolios, journal notes, strategies, and Market Academy progress).</p></div>
        <div class="setting-box"><h4>AI &amp; Data Privacy</h4><p>Your private virtual portfolio, Trading Journal entries, email, and credentials are never sent to external AI providers. We do not sell user data.</p></div>
        <div class="setting-box"><h4>Data Deletion</h4><p>You can permanently delete your account and personal simulator data anytime from <strong>Settings → Delete Account</strong> or by emailing <strong>gobullinfo@gmail.com</strong>.</p></div>
      </div></section>
      <section class="panel"><div class="panel-head"><h3>Refund &amp; Cancellation Policy</h3></div><div class="panel-body">
        <div class="setting-box"><h4>Current Free / Manual Pro Access</h4><p>GoBull currently does not collect online payments. Pro tier upgrades are granted manually by administrators at no charge (taking up to 3 business days).</p></div>
        <div class="setting-box"><h4>Future Paid Plans</h4><p>When paid subscriptions launch, full billing, cancellation, and refund terms will be published on this page prior to checkout.</p></div>
      </div></section>
      <section class="panel"><div class="panel-head"><h3>Support &amp; Contact</h3></div><div class="panel-body">
        <div class="setting-box"><h4>Contact Email</h4><p>For bug reports, general help, password assistance, account deletion, or Pro access requests, write to <strong>gobullinfo@gmail.com</strong>.</p></div>
        <div class="setting-box"><h4>Response Time</h4><p>Support requests are answered within <strong>24–48 hours</strong>. Manual Pro tier promotions take up to <strong>3 business days</strong>.</p></div>
      </div></section>
    </div>`;
}
async function renderLegal() {
  $('#content').innerHTML = pageHeader('Terms, Privacy & Refund Policy', 'GoBull legal disclosures, data handling, and support policy.') + legalHTML();
}
function openPublicLegalModal() {
  $('#gb-legal-modal')?.remove();
  const dlg = document.createElement('div');
  dlg.id = 'gb-legal-modal';
  dlg.className = 'gb-modal-backdrop';
  dlg.innerHTML = `<div class="panel" role="dialog" aria-modal="true" style="max-width:860px;width:94vw;max-height:86vh;overflow:auto"><div class="panel-head"><div><h3>GoBull Terms, Privacy &amp; Refund Policy</h3><p>Educational paper-trading simulator disclosures</p></div><button id="gb-legal-close" class="btn btn-sm secondary">✕ Close</button></div><div class="panel-body">${legalHTML()}</div></div>`;
  document.body.appendChild(dlg);
  dlg.onclick = e => { if (e.target === dlg) dlg.remove(); };
  $('#gb-legal-close').onclick = () => dlg.remove();
}
async function renderAdmin() {
  const [stats, users, ragOps] = await Promise.all([
    api('/admin/stats'),
    api('/admin/users'),
    api('/admin/sarvam-rag').catch(() => ({ unanswered_questions: [], thumbs_down: [], daily_usage: [] }))
  ]);
  const renderRows = list => list.map(u => `<tr><td class="td-bold">${esc(u.name)}</td><td>${esc(u.email)}</td><td><span class="pill ${u.role === 'admin' ? 'buy' : ''}">${esc(u.role)}</span></td><td><span class="pill ${u.plan === 'pro' ? 'buy' : ''}">${esc(u.plan.toUpperCase())}</span></td><td>${u.plan_expires_at ? date(u.plan_expires_at) : '—'}</td><td style="white-space:nowrap">${u.plan === 'pro' ? `<button class="link-btn" data-set-plan="${u.id}" data-plan="free">Set Free</button>` : `<button class="link-btn" data-set-plan="${u.id}" data-plan="pro" data-days="30">Pro 30d</button> · <button class="link-btn" data-set-plan="${u.id}" data-plan="pro">Pro Lifetime</button>`}</td></tr>`).join('');
  const usageRows = (ragOps.daily_usage || []).map(d => `<tr><td class="td-bold">${esc(d.day)}</td><td>${d.requests}</td><td>${d.prompt_tokens + d.completion_tokens}</td><td>$${Number(d.estimated_cost_usd || 0).toFixed(6)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No usage logged yet.</td></tr>';
  const unansRows = (ragOps.unanswered_questions || []).map(q => `<tr><td>${esc(q.question)}</td><td>${esc(q.language || '—')}</td><td>${date(q.created_at)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No unanswered questions.</td></tr>';
  const downRows = (ragOps.thumbs_down || []).map(f => `<tr><td>${esc(f.question)}</td><td>${esc(f.intent || '—')}</td><td>${date(f.created_at)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No thumbs-down feedback.</td></tr>';
  $('#content').innerHTML = pageHeader('Admin Dashboard', 'Operational metrics and user plan management.') + `<div class="grid four mb16">${card('REGISTERED USERS', stats.users, 'Total accounts', '♧')}${card('ORDERS', stats.orders, 'All orders', '▥')}${card('STRATEGIES', stats.strategies, 'Saved configurations', '✳')}${card('AUTOMATIONS', stats.automations, 'Currently enabled', '⌁')}</div><section class="panel mb16"><div class="panel-head"><div><h3>User &amp; Plan Management</h3><p>Upgrade or downgrade users between Free and Pro tiers.</p></div><input class="search-input" id="admin-user-search" placeholder="Filter by email or name..." style="max-width:240px"></div><div class="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Plan</th><th>Expires</th><th>Action</th></tr></thead><tbody id="admin-users-body">${renderRows(users)}</tbody></table></div></section><section class="panel mb16"><div class="panel-head"><div><h3>SarvamGB RAG Ops</h3><p>Daily AI usage/cost, unanswered questions, and thumbs-down feedback (PII masked).</p></div></div><div class="panel-body"><h4 class="small muted">Daily Usage &amp; Estimated Cost</h4><div class="table-scroll mb16"><table><thead><tr><th>Day (UTC)</th><th>Requests</th><th>Tokens</th><th>Est. Cost (USD)</th></tr></thead><tbody>${usageRows}</tbody></table></div><div class="grid two"><div><h4 class="small muted">Unanswered Questions</h4><div class="table-scroll"><table><thead><tr><th>Question</th><th>Language</th><th>Time</th></tr></thead><tbody>${unansRows}</tbody></table></div></div><div><h4 class="small muted">Thumbs-Down Feedback</h4><div class="table-scroll"><table><thead><tr><th>Question</th><th>Intent</th><th>Time</th></tr></thead><tbody>${downRows}</tbody></table></div></div></div></div></section><section class="panel"><div class="panel-head"><h3>Recent audit activity</h3></div><div class="table-scroll"><table><thead><tr><th>Time</th><th>Action</th><th>Detail</th></tr></thead><tbody>${stats.recent_audit.map(a => `<tr><td>${date(a.created_at)}</td><td>${esc(a.action)}</td><td>${esc(a.details || '')}</td></tr>`).join('')}</tbody></table></div></section>`;
  const bindPlanBtns = () => $$('[data-set-plan]').forEach(b => b.onclick = async () => {
    const plan = b.dataset.plan, days = b.dataset.days ? Number(b.dataset.days) : null;
    try { await api(`/admin/users/${b.dataset.setPlan}/plan`, { method: 'PUT', body: JSON.stringify({ plan, ...(days ? { days } : {}) }) }); toast(`Updated user plan to ${plan.toUpperCase()}`); renderAdmin() } catch (e) { toast(e.message, true) }
  });
  bindPlanBtns();
  const sInput = $('#admin-user-search');
  if (sInput) sInput.oninput = () => {
    const q = sInput.value.trim().toLowerCase();
    $('#admin-users-body').innerHTML = renderRows(users.filter(u => (u.email + ' ' + u.name).toLowerCase().includes(q)));
    bindPlanBtns();
  };
}
async function init() { $('#auth-form').addEventListener('submit', authSubmit); $('#switch-auth').onclick = toggleAuth; const fBtn = $('#forgot-auth-btn'); if (fBtn) fBtn.onclick = () => setAuthMode('forgot'); const lBtn = $('#auth-legal-btn'); if (lBtn) lBtn.onclick = openPublicLegalModal; $$('.nav-item').forEach(b => b.onclick = () => navigate(b.dataset.page)); $('#logout').onclick = async () => { try { await post('/auth/logout', {}) } catch { } logoutLocal() }; $('#sidebar-upgrade').onclick = () => navigate('billing'); $('#mobile-menu').onclick = () => $('.sidebar').classList.add('open'); $('#sidebar-close').onclick = () => $('.sidebar').classList.remove('open'); setInterval(clock, 30000); window.addEventListener('resize', () => { if (state.page === 'terminal') drawChart($('#price-chart'), state.chartData); if (state.page === 'backtests' && state.backtest) drawChart($('#equity-chart'), state.backtest.equity_curve, 'equity') }); try { state.user = await api('/me'); showApp(); navigate('overview') } catch { logoutLocal() } }
document.addEventListener('DOMContentLoaded', init);

// Market intelligence: read-only headline previews, direct publisher links.
let newsItems = [], newsSources = {}, dividendItems = [];
const newsSourceNames = ['All sources', 'NSE', 'BSE', 'Moneycontrol', 'Livemint', 'Economic Times'];
function sourceChip(label) { const css = { 'NSE': 'nse', 'BSE': 'bse', 'Moneycontrol': 'moneycontrol', 'Livemint': 'livemint', 'Economic Times': 'et' }[label] || ''; return `<span class="source-chip ${css}">${esc(label)}</span>` }
function newsCard(n) { const href = esc(safeUrl(n.url)); return `<article class="insight-card"><div class="insight-meta">${sourceChip(n.source)}<time>${n.published_at ? date(n.published_at) : 'Date unavailable'}</time></div><a class="insight-title" href="${href}" target="_blank" rel="noopener noreferrer">${esc(n.title)} <span aria-hidden="true">↗</span></a>${n.description ? `<p>${esc(n.description)}</p>` : ''}<a class="insight-open" href="${href}" target="_blank" rel="noopener noreferrer">Read on ${esc(n.source)} ↗</a></article>` }
function filterNews() { const q = ($('#news-search')?.value || '').trim().toLowerCase(), source = $('#news-source')?.value || 'All sources'; const items = newsItems.filter(n => (source === 'All sources' || n.source === source) && (!q || (n.title + ' ' + n.description).toLowerCase().includes(q))); const node = $('#news-results'); if (!node) return; node.innerHTML = items.length ? items.slice(0, 75).map(newsCard).join('') : empty('No matching headlines', 'Try another source or keyword, or refresh later.'); $('#news-count').textContent = `${items.length} headlines` }
async function renderNews() { const response = await api('/insights/news'); newsItems = response.items || []; newsSources = response.source_status || {}; const unavailable = Object.entries(newsSources).filter(([, v]) => v !== 'ok').map(([k]) => k); $('#content').innerHTML = pageHeader('Market News', 'Latest headline previews from financial publishers and exchange filings. Open the original article for full details.', `<button id="news-refresh" class="btn secondary">↻ Refresh</button>`) + `<div class="insights-toolbar"><div class="insights-tabs"><button class="insights-tab active" data-insight="news">▤ News Feed</button><button class="insights-tab" data-insight="dividends">▦ Dividend Calendar</button></div><span class="muted small" id="news-count"></span></div><div class="news-controls"><input class="search-input" id="news-search" placeholder="Search headlines..." aria-label="Search headlines"><select class="select-sm" id="news-source" aria-label="Filter news by source">${newsSourceNames.map(x => `<option>${esc(x)}</option>`).join('')}</select></div>${unavailable.length ? `<div class="insight-warning">Feeds temporarily unavailable: ${esc(unavailable.join(', '))}. Only sources successfully retrieved are shown.</div>` : ''}<section id="news-results" class="insight-list"></section><div class="insight-footer">Publisher headlines and short feed excerpts are shown for research. Click any story to read it on the original website. Feed availability varies; commercial use requires publisher permissions.</div>`; filterNews(); $('#news-search').oninput = filterNews; $('#news-source').onchange = filterNews; $('#news-refresh').onclick = () => navigate('news'); $$('[data-insight]').forEach(b => b.onclick = () => navigate(b.dataset.insight)) }
function divCard(d) { const href = esc(safeUrl(d.url)); return `<article class="dividend-card"><div><div class="dividend-symbol">${esc(d.symbol || d.company)} ${sourceChip(d.source)}</div><div class="muted small">${esc(d.company || '')}</div><p>${esc(d.purpose || 'Dividend')}</p></div><div class="dividend-dates"><div><span>Ex-date</span><strong>${esc(d.ex_date || 'Not disclosed')}</strong></div><div><span>Record date</span><strong>${esc(d.record_date || 'Not disclosed')}</strong></div><div><span>Payment / payout</span><strong>${esc(d.payment_date || 'Not disclosed')}</strong></div></div><a href="${href}" target="_blank" rel="noopener noreferrer" class="insight-open">NSE filing ↗</a></article>` }
function filterDividends() { const q = ($('#dividend-search')?.value || '').trim().toLowerCase(); const rows = dividendItems.filter(d => (d.company + ' ' + d.symbol + ' ' + d.purpose).toLowerCase().includes(q)); const node = $('#dividend-results'); if (!node) return; node.innerHTML = rows.length ? rows.slice(0, 150).map(divCard).join('') : empty('No confirmed dividend dates to show', 'The exchange feed may be unavailable or may not have declarations for the current quarter. No dates have been invented.'); $('#dividend-count').textContent = `${rows.length} verified records` }
async function renderDividends() { const response = await api('/insights/dividends'); dividendItems = response.items || []; $('#content').innerHTML = pageHeader('Dividend Calendar', `Declared corporate-action dates for ${esc(response.quarter)} · ${esc(response.start)} to ${esc(response.end)}.`, `<button class="btn secondary" id="dividend-refresh">↻ Refresh</button>`) + `<div class="insights-toolbar"><div class="insights-tabs"><button class="insights-tab" data-insight="news">▤ News Feed</button><button class="insights-tab active" data-insight="dividends">▦ Dividend Calendar</button></div><span class="muted small" id="dividend-count"></span></div><div class="news-controls"><input id="dividend-search" class="search-input" placeholder="Search company or symbol..." aria-label="Search dividend calendar"><div class="dividend-source-links"><a href="${esc(response.source_links.NSE)}" target="_blank" rel="noopener noreferrer">NSE filings ↗</a><a href="${esc(response.source_links.BSE)}" target="_blank" rel="noopener noreferrer">BSE corporate actions ↗</a></div></div><div class="insight-warning">Ex-date, record date and payment date are different. Payment dates are shown only when explicitly provided. NSE corporate-action access: <b>${response.status === 'ok' ? 'Connected' : 'Unavailable'}</b>. BSE listings are linked for verification but are not automatically imported in this version.</div><section class="insight-list" id="dividend-results"></section><div class="insight-footer">Data from official exchange filings where accessible. Results can be incomplete or delayed; always verify with NSE/BSE before acting.</div>`; filterDividends(); $('#dividend-search').oninput = filterDividends; $('#dividend-refresh').onclick = () => navigate('dividends'); $$('[data-insight]').forEach(b => b.onclick = () => navigate(b.dataset.insight)) }
