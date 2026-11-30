/* GOBULL design system / responsive presentation layer. Existing server-side trading kept intact. */
'use strict';
const gobullNavigate = navigate;
const gobullRenderPage = renderPage;
const gobullSettings = renderSettings;
const gbLoading = '<div class="gb-loading" role="status">Loading market information…</div>';
const gbMoney = v => INR(v);
const gbPercent = v => pct(v);
const gbStatus = () => 'NSE Market';
function gbMarketBadge() { return '' }
function gbHeader(title, sub = '') { return `<div class="gb-page-heading"><div><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>${gbMarketBadge()}</div>` }
function gbStockRow(item) { const change = Number(item.change_pct || 0); return `<button type="button" class="gb-stock-row" data-gb-stock="${esc(item.symbol)}"><span class="gb-monogram">${esc(item.symbol.slice(0, 2))}</span><span class="gb-stock-identity"><strong>${esc(item.symbol)}</strong><small>${esc(item.name || item.exchange || 'Indian market')}</small></span><span class="gb-stock-price"><strong>${gbMoney(item.ltp)}</strong><small class="${pos(change)}">${gbPercent(change)}</small></span><span class="gb-arrow" aria-hidden="true">›</span></button>` }
function gbBindStocks() { $$('[data-gb-stock]').forEach(el => el.onclick = () => { state.symbol = el.dataset.gbStock; if (typeof syncMarketSubscriptions === 'function') syncMarketSubscriptions(); navigate('stock') }) }
function gbIndexChangeText(chg, chgPct) { const c = Number(chg || 0), p = Number(chgPct || 0); const arrow = p >= 0 ? '↗' : '↘'; const sc = (c >= 0 ? '+' : '-') + Math.abs(c).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return `${arrow} ${sc} (${gbPercent(p)})` }
function gbIndexSpark(up) { const col = up ? '#3ce1bd' : '#fc6f86'; const pts = up ? '0,30 12,29 22,25 32,20 42,13 54,11 66,12 76,6 84,8 92,3' : '0,6 12,8 22,11 32,16 42,15 54,22 66,24 76,27 84,26 92,31'; return `<svg class="gb-index-spark" viewBox="0 0 92 34" preserveAspectRatio="none" aria-hidden="true"><polygon fill="${col}1f" points="0,34 ${pts} 92,34"/><polyline fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}"/></svg>` }
function gbIndexTiles(items) { return `<div class="gb-index-scroller">${items.map(i => { const up = Number(i.change_pct || 0) >= 0; const pts = Number(i.ltp || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return `<div class="gb-index" data-gb-index="${esc(i.symbol || '')}"><div><div class="gb-index-name">${esc(i.name)}</div><strong>${pts}</strong><span class="${pos(i.change_pct)}">${gbIndexChangeText(i.change, i.change_pct)}</span></div>${gbIndexSpark(up)}</div>` }).join('')}</div>` }
function gbMiniCurve(c) { let values = (c || []).slice(-80).map(x => Number(x.close)).filter(Number.isFinite); if (values.length < 2) return ''; let low = Math.min(...values), high = Math.max(...values), span = high - low || 1; return `<svg class="gb-hero-curve" viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label="Illustrative market-reference trend, not portfolio performance"><defs><linearGradient id="gb-goldfade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#E3B04B" stop-opacity=".26"/><stop offset="1" stop-color="#E3B04B" stop-opacity="0"/></linearGradient></defs><path fill="url(#gb-goldfade)" d="M0 120 L${values.map((v, i) => `${(i / (values.length - 1) * 600).toFixed(1)} ${(108 - (v - low) / span * 88).toFixed(1)}`).join(' L')} L600 120 Z"/><polyline fill="none" stroke="#E3B04B" stroke-width="2.5" points="${values.map((v, i) => `${(i / (values.length - 1) * 600).toFixed(1)},${(108 - (v - low) / span * 88).toFixed(1)}`).join(' ')}"/></svg>` }
async function gbHome() { const needCurve = !(state.cache.homeCurve && Date.now() - state.cache.homeCurveAt < 120000); const [a, m, watch, curveResp] = await Promise.all([loadAccount(), loadMarket(), loadWatchlist(), needCurve ? api('/market/candles/RELIANCE?timeframe=1d&count=70').catch(() => null) : Promise.resolve(null)]); if (curveResp && curveResp.candles) { state.cache.homeCurve = curveResp.candles; state.cache.homeCurveAt = Date.now() } const curves = state.cache.homeCurve || []; const movers = m.movers || []; $('#content').innerHTML = `<section class="gb-hero"><div class="gb-brand-line"><img class="gb-brand-hero-image" src="/static/gobull-wordmark-transparent.png" alt="GoBull" width="176" height="41">${gbMarketBadge()}<button id="gb-profile" class="gb-avatar" title="Account settings" aria-label="Open settings">${esc(state.user.name.slice(0, 2).toUpperCase())}</button></div><div class="gb-eyebrow">Portfolio value</div><div class="gb-portfolio-value">${gbMoney(a.equity)}</div><div class="gb-profit ${pos(a.equity - a.starting_balance)}">${signed(a.equity - a.starting_balance)} (${pct(a.returns_pct)}) since start</div>${gbMiniCurve(curves)}</section><div class="gb-market-line"><span class="gb-market-ring">◉</span> ${gbStatus()} <span class="gb-market-date">${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST</span></div>${gbIndexTiles(m.indices || [])}<div class="gb-home-columns"><section class="gb-list-block"><div class="gb-section-title"><h2>Top movers</h2><div class="gb-segment"><button class="active" id="gb-gainers">Gainers</button><button id="gb-losers">Losers</button></div></div><div class="gb-stock-list" id="gb-movers">${(movers.slice().sort((a, b) => b.change_pct - a.change_pct)).slice(0, 5).map(gbStockRow).join('')}</div></section><section class="gb-list-block"><div class="gb-section-title"><h2>Your watchlist</h2><button class="gb-link" id="gb-see-watch">See all ↗</button></div><div class="gb-stock-list">${watch.length ? watch.slice(0, 6).map(gbStockRow).join('') : empty('Your watchlist is empty', 'Search for a stock to add it.')}</div><button class="gb-text-action" id="gb-add-stock">+ Add stock</button></section></div><div id="gb-market-cards" class="gb-market-cards"><div class="gb-market-card-placeholder">Loading market cards…</div></div>`; $('#gb-profile').onclick = () => navigate('settings'); $('#gb-see-watch').onclick = $('#gb-add-stock').onclick = () => navigate('watchlist'); function moversSort(up) { let sorted = movers.slice().sort((a, b) => up ? b.change_pct - a.change_pct : a.change_pct - b.change_pct); $('#gb-movers').innerHTML = sorted.slice(0, 5).map(gbStockRow).join(''); $('#gb-gainers').classList.toggle('active', up); $('#gb-losers').classList.toggle('active', !up); gbBindStocks() } $('#gb-gainers').onclick = () => moversSort(true); $('#gb-losers').onclick = () => moversSort(false); gbBindStocks(); if (window.gbLoadMarketCards) window.gbLoadMarketCards() }
async function gbWatchlist() {
  const list = await loadWatchlist(); $('#content').innerHTML = gbHeader('Watchlist') + `<div class="gb-search-wrap"><span>⌕</span><input id="gb-watch-search" autocomplete="off" placeholder="Search stocks, like RELIANCE or TCS" aria-label="Search stocks"></div><div class="gb-list-caption"><span id="gb-watch-counter">${list.length} stocks saved</span><span>${gbStatus()}</span></div><div id="gb-watch-results" class="gb-stock-list">${list.length ? list.map(gbStockRow).join('') : empty('Your watchlist is empty', 'Search for a stock to add it.')}</div><div id="gb-search-suggestions" class="gb-stock-list"></div><p class="gb-helper" id="gb-directory-note">Search the NSE equity directory.</p>`; const showDir = info => { const node = $('#gb-directory-note'); if (node && info) node.textContent = info.ready ? `NSE directory: ${info.entries.toLocaleString('en-IN')} official listing rows (last synced ${new Date(info.last_sync * 1000).toLocaleDateString('en-IN')}).` : 'NSE directory is syncing in the background.'; }; if (state.cache.dirStatus) showDir(state.cache.dirStatus); else api('/market/instruments/status').then(info => { state.cache.dirStatus = info; showDir(info); }).catch(() => { });
  const input = $('#gb-watch-search'); let timer; input.oninput = () => { clearTimeout(timer); timer = setTimeout(async () => { const q = input.value.trim(); const filtered = list.filter(x => (x.symbol + ' ' + x.name).toLowerCase().includes(q.toLowerCase())); $('#gb-watch-results').innerHTML = filtered.map(gbStockRow).join(''); gbBindStocks(); const suggestions = $('#gb-search-suggestions'); if (!q) { suggestions.innerHTML = ''; return } try { const found = await api('/market/instruments?q=' + encodeURIComponent(q)); let extra = found.filter(x => !list.some(i => i.symbol === x.symbol)).slice(0, 7); suggestions.innerHTML = extra.length ? '<h3 class="gb-results-title">Add to watchlist</h3>' + extra.map(i => `<div class="gb-suggestion"><span class="gb-monogram">${esc(i.symbol.slice(0, 2))}</span><span><strong>${esc(i.symbol)}</strong><small>${esc(i.name)}</small></span><button data-gb-add="${esc(i.symbol)}">Add +</button></div>`).join('') : ''; $$('[data-gb-add]').forEach(b => b.onclick = async () => { try { await post('/watchlist', { symbol: b.dataset.gbAdd }); state.cache.watchAt = 0; toast('Stock added'); gbWatchlist() } catch (e) { toast(e.message, true) } }) } catch (e) { suggestions.textContent = 'Search unavailable. Try again.' } }, 250) }; gbBindStocks()
}
async function gbPortfolio() { const [a, brackets] = await Promise.all([loadAccount(), api('/brackets')]); const open = a.positions || []; $('#content').innerHTML = gbHeader('Portfolio') + `<div class="gb-portfolio-summary"><div class="gb-eyebrow">Total P&L since you started</div><div class="gb-portfolio-value ${pos(a.equity - a.starting_balance)}">${signed(a.equity - a.starting_balance)}</div><div class="gb-helper">${pct(a.returns_pct)} on ${gbMoney(a.starting_balance)}</div><div class="gb-kpi-pair"><div><small>Realised</small><strong class="${pos(a.realized_pnl)}">${signed(a.realized_pnl)}</strong></div><div><small>Unrealised</small><strong class="${pos(a.unrealized_pnl)}">${signed(a.unrealized_pnl)}</strong></div></div></div><div class="gb-tabs"><button id="gb-holdings" class="active">Holdings</button><button id="gb-positions">Positions</button></div><div id="gb-portfolio-items" class="gb-stock-list">${open.length ? open.map(p => `<div class="gb-position-row" data-gb-pos="${esc(p.symbol)}"><div><strong>${esc(p.symbol)}</strong><small>${p.qty} units · avg ${INR(p.avg_price)}</small></div><div><strong data-gb-pos-ltp>${INR(p.ltp)}</strong><small class="${pos(p.unrealized_pnl)}">${signed(p.unrealized_pnl)}</small></div><button data-gb-exit="${esc(p.symbol)}" data-qty="${Math.abs(p.qty)}" data-side="${p.qty > 0 ? 'SELL' : 'BUY'}">Exit</button></div>`).join('') : empty('No holdings yet', 'Place a virtual trade from a stock to see it here.')}</div><section class="gb-brackets"><div class="gb-section-title"><h2>Automatic Stop-loss / Targets</h2></div><p class="gb-helper">Server-managed virtual exits · first observed trigger closes the position · updated when this page opens.</p>${brackets.length ? brackets.slice(0, 15).map(b => `<div class="gb-position-row gb-bracket-item"><div><strong>${esc(b.symbol)} · ${esc(b.entry_side)} ${b.qty}</strong><small>SL: ${b.stop_loss == null ? '—' : INR(b.stop_loss)} · Target: ${b.take_profit == null ? '—' : INR(b.take_profit)}</small></div><div><strong class="gb-bracket-status">${esc(b.status)}</strong><small>${b.exit_reason ? esc(b.exit_reason.replace('_', ' ')) : b.status === 'ACTIVE' ? 'Monitoring latest quote' : b.status === 'WAITING' ? 'Entry pending' : 'No active exit'}</small></div>${['ACTIVE', 'WAITING'].includes(b.status) ? `<button data-gb-cancel-bracket="${b.id}" aria-label="Cancel auto exit for ${esc(b.symbol)}">Cancel exits</button>` : ''}</div>`).join('') : empty('No automatic exits', 'Add a stop-loss or target when opening a virtual trade.')}</section><div class="gb-portfolio-actions"><button class="btn secondary" id="gb-order-history">Order history</button><button class="btn primary" id="gb-new-trade">Place trade</button></div>`; $('#gb-order-history').onclick = () => navigate('history'); $('#gb-new-trade').onclick = () => navigate('watchlist'); $('#gb-holdings').onclick = () => { $('#gb-holdings').classList.add('active'); $('#gb-positions').classList.remove('active') }; $('#gb-positions').onclick = () => { $('#gb-positions').classList.add('active'); $('#gb-holdings').classList.remove('active') }; $$('[data-gb-cancel-bracket]').forEach(b => b.onclick = async () => { if (!confirm('Cancel this automatic stop-loss / target? The position will remain open.')) return; try { await post('/brackets/' + encodeURIComponent(b.dataset.gbCancelBracket) + '/cancel', {}); toast('Automatic exits cancelled'); await gbPortfolio() } catch (e) { toast(e.message, true) } }); $$('[data-gb-exit]').forEach(b => b.onclick = async () => { if (!confirm('Close this virtual position?')) return; try { await submitTrade({ symbol: b.dataset.gbExit, side: b.dataset.side, qty: Number(b.dataset.qty), order_type: 'MARKET' }); gbPortfolio() } catch (e) { toast(e.message, true) } }) }
async function gbStock() { const sym = state.symbol; if (typeof syncMarketSubscriptions === 'function') syncMarketSubscriptions(); const [q, r] = await Promise.all([api('/market/quote/' + encodeURIComponent(sym)), api('/market/candles/' + encodeURIComponent(sym) + '?timeframe=1d&count=180')]); let candles = r.candles || [], last = candles[candles.length - 1] || {}; $('#content').innerHTML = `${gbHeader(sym, `${q.name || sym} · ${q.exchange}`)}<section class="gb-stock-detail"><div class="gb-stock-head"><div class="gb-stock-bigprice">${INR(q.ltp)}</div><div class="${pos(q.change_pct)}">${gbPercent(q.change_pct)} today</div></div><div class="gb-chart-intervals">${['1D', '1W', '1M', '3M', '1Y', '5Y'].map((x, i) => `<button class="${i === 2 ? 'active' : ''}" type="button">${x}</button>`).join('')}</div><div class="gb-detail-chart">${gbMiniCurve(candles)}</div><div class="gb-stat-grid"><div><small>Open</small><strong>${INR(last.open)}</strong></div><div><small>Previous close</small><strong>${INR(q.ltp / (1 + (q.change_pct || 0) / 100))}</strong></div><div><small>Day range</small><strong>${INR(last.low)} – ${INR(last.high)}</strong></div><div><small>Volume</small><strong>${last.volume == null ? 'Unavailable' : Number(last.volume).toLocaleString('en-IN')}</strong></div><div><small>Market cap</small><strong>Not available</strong></div><div><small>P/E ratio</small><strong>Not available</strong></div></div><div class="gb-stale-note">${gbStatus()}.</div></section><div class="gb-stock-actions"><button id="gb-sell-stock" class="btn secondary">Sell</button><button id="gb-buy-stock" class="btn primary">Buy</button></div>`; $('#gb-sell-stock').onclick = () => gbTradeSheet('SELL', q); $('#gb-buy-stock').onclick = () => gbTradeSheet('BUY', q); $$('.gb-chart-intervals button').forEach(b => b.onclick = () => { $$('.gb-chart-intervals button').forEach(x => x.classList.remove('active')); b.classList.add('active'); let count = ({ '1D': 1, '1W': 5, '1M': 22, '3M': 65, '1Y': 252, '5Y': 1250 })[b.textContent] || 22; $('.gb-detail-chart').innerHTML = gbMiniCurve(candles.slice(-count)); if (count > candles.length) toast('Showing available history only') }) }
function gbTradeSheet(side, q) { $('#gb-trade-dialog')?.remove(); const dlg = document.createElement('div'); dlg.id = 'gb-trade-dialog'; dlg.className = 'gb-modal-backdrop'; dlg.innerHTML = `<div class="gb-trade-sheet" role="dialog" aria-modal="true" aria-label="Virtual trade"><div class="gb-grab"></div><div class="gb-sheet-head"><div><h2>${side === 'BUY' ? 'Buy' : 'Sell'} ${esc(q.symbol)}</h2><p>${esc(q.exchange)} · ${INR(q.ltp)}</p></div><button id="gb-sheet-close" aria-label="Close">✕</button></div><div class="gb-tabs"><button class="active">Equity</button><button disabled title="Use Option Chain for demo F&O">Futures</button><button disabled title="Use Option Chain for demo F&O">Options</button></div><form id="gb-sheet-form"><label>Order type</label><select id="gb-sheet-type"><option value="MARKET">Market</option><option value="LIMIT">Limit</option><option value="STOP">Stop-loss trigger</option></select><label>Quantity</label><input id="gb-sheet-qty" type="number" min="1" value="1" required><label id="gb-sheet-price-label" hidden>Price (₹)</label><input id="gb-sheet-price" type="number" min=".01" step=".01" value="${q.ltp}" hidden><div class="gb-total"><span>Estimated order value</span><strong id="gb-sheet-value">${INR(q.ltp)}</strong></div><p class="gb-helper">Simulated paper order execution.</p><button type="submit" class="btn primary w100" id="gb-submit-order">Review order</button></form></div>`; document.body.appendChild(dlg); let form = $('#gb-sheet-form'), qty = $('#gb-sheet-qty'), type = $('#gb-sheet-type'), price = $('#gb-sheet-price'); dlg.onclick = e => { if (e.target === dlg) dlg.remove() }; $('#gb-sheet-close').onclick = () => dlg.remove(); qty.oninput = () => $('#gb-sheet-value').textContent = INR(Number(qty.value || 0) * q.ltp); type.onchange = () => { const show = type.value !== 'MARKET'; price.hidden = !show; $('#gb-sheet-price-label').hidden = !show }; form.onsubmit = async e => { e.preventDefault(); const count = Number(qty.value); if (!Number.isSafeInteger(count) || count <= 0) { toast('Enter a valid whole quantity', true); return } const params = { symbol: q.symbol, side, qty: count, order_type: type.value, ...(type.value === 'LIMIT' ? { limit_price: Number(price.value) } : type.value === 'STOP' ? { trigger_price: Number(price.value) } : {}) }; if (!confirm(`Place ${side.toLowerCase()} virtual order for ${count} ${q.symbol}?`)) return; const btn = $('#gb-submit-order'); btn.disabled = true; try { await submitTrade(params); dlg.remove(); navigate('portfolio') } catch (err) { toast(err.message, true) } finally { btn.disabled = false } } }
async function gbSarvam() {
  let info = {
    mode_label: 'Offline Education & Simulator Explainer',
    disclaimer: 'GoBull Sarvam provides general trading education and explanations of virtual simulator records only. It does not provide investment advice, research recommendations, trading signals, price predictions, or real-market buy, sell, or hold instructions. GoBull is not represented as a SEBI-registered investment adviser or research analyst. Simulated trading performance does not guarantee future results. Users should independently verify regulatory and exchange information.',
    input_notice: 'Educational use only. No real-market trading advice.'
  };
  try { info = await api('/sarvam/status'); } catch { }

  const providers = Array.isArray(info.available_providers) ? info.available_providers : [];
  const provSelect = providers.length > 1
    ? `<select id="gb-sarvam-provider" class="select-sm" aria-label="AI model provider"><option value="auto">Auto (${esc(info.provider || 'groq')})</option>${providers.map(p => `<option value="${esc(p.id)}" ${p.id === info.provider ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select>`
    : '';
  $('#content').innerHTML = `${gbHeader('Sarvam Assistant', 'Trading education & read-only simulator record explainer')}<section class="gb-chat gb-sarvam-shell"><div class="gb-sarvam-meta"><span class="gb-sarvam-mode" id="gb-sarvam-mode">✦ ${esc(info.mode_label)}</span>${provSelect}<span class="muted small">Read-only · Educational use</span></div><div class="gb-sarvam-disclaimer" id="gb-sarvam-disclaimer"><strong>Important Disclosure:</strong> ${esc(info.disclaimer)}</div><div class="gb-sarvam-history" id="gb-chat-messages" aria-live="polite"></div><div class="gb-sarvam-shortcuts"><button type="button" class="accent" data-gb-question="Analyse my virtual portfolio">Analyse my virtual portfolio</button><button type="button" class="accent" data-gb-question="Analyse my completed trades">Analyse my completed trades</button><button type="button" data-gb-question="What is RSI?">What is RSI?</button><button type="button" data-gb-question="What is futures margin?">What is futures margin?</button><button type="button" data-gb-question="Explain stop-loss and risk-reward">Stop-loss &amp; risk-reward</button></div><form id="gb-chat-form" class="gb-sarvam-form"><input id="gb-chat-input" minlength="2" maxlength="500" autocomplete="off" placeholder="Ask about RSI, EMA, futures margin, or your virtual portfolio/journal…" aria-label="Ask Sarvam"><button type="submit" class="btn primary" id="gb-chat-send">Send ➤</button></form><div class="gb-sarvam-input-notice">${esc(info.input_notice || 'Educational use only. No real-market trading advice.')}</div></section>`;

  const box = $('#gb-chat-messages');
  const input = $('#gb-chat-input');
  const sendBtn = $('#gb-chat-send');
  const modeEl = $('#gb-sarvam-mode');
  const history = [];
  let busy = false;

  const appendBubble = (text, cls = '') => {
    const div = document.createElement('div');
    div.className = 'gb-sarvam-bubble' + (cls ? ' ' + cls : '');
    div.textContent = text;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
    return div;
  };

  appendBubble('Ask me about trading concepts (RSI, EMA, SMA, MACD, stop-loss, futures margin, backtesting), or ask me to explain your own virtual portfolio or completed Trading Journal trades.');

  const askQuestion = async q => {
    const clean = String(q || '').trim();
    if (clean.length < 2 || clean.length > 500) {
      toast('Please enter a question between 2 and 500 characters.', true);
      return;
    }
    if (busy) return;
    busy = true;
    input.disabled = true;
    sendBtn.disabled = true;
    sendBtn.textContent = 'Thinking…';
    appendBubble(clean, 'mine');
    input.value = '';
    const loading = appendBubble('Analysing…');
    const selectedProv = $('#gb-sarvam-provider')?.value || null;
    const payload = {
      question: clean,
      ...(selectedProv && selectedProv !== 'auto' ? { provider: selectedProv } : {}),
      ...(history.length ? { history: history.slice(-6) } : {}),
    };
    try {
      const csrf = (document.cookie.match(/(?:^|; )gb_csrf=([^;]+)/) || [])[1] || '';
      const resp = await fetch('/api/sarvam/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-GB-CSRF': decodeURIComponent(csrf) },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        let errBody = {};
        try { errBody = await resp.json(); } catch { }
        throw new Error(typeof errBody.detail === 'string' ? errBody.detail : 'Could not reach Sarvam assistant.');
      }
      let finalAnswer = '';
      if (resp.body && resp.body.getReader) {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        loading.textContent = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const parts = buf.split('\n\n');
          buf = parts.pop() || '';
          for (const part of parts) {
            for (const line of part.split('\n')) {
              if (!line.startsWith('data:')) continue;
              let ev;
              try { ev = JSON.parse(line.slice(5).trim()); } catch { continue; }
              if (ev.type === 'meta' && modeEl && ev.mode_label) {
                modeEl.textContent = '✦ ' + ev.mode_label;
              } else if (ev.type === 'delta' && ev.text) {
                finalAnswer += ev.text;
                loading.textContent = finalAnswer;
                box.scrollTop = box.scrollHeight;
              } else if (ev.type === 'replace' && ev.text) {
                finalAnswer = ev.text;
                loading.textContent = finalAnswer;
                if (modeEl && ev.mode_label) modeEl.textContent = '✦ ' + ev.mode_label;
              } else if (ev.type === 'done' && modeEl && ev.mode_label) {
                modeEl.textContent = '✦ ' + ev.mode_label;
              }
            }
          }
        }
      } else {
        const res = await post('/sarvam/ask', payload);
        finalAnswer = res.answer || 'No response received.';
        loading.textContent = finalAnswer;
        if (modeEl && res.mode_label) modeEl.textContent = '✦ ' + res.mode_label;
      }
      if (!finalAnswer) loading.textContent = 'No response received.';
      else {
        history.push({ role: 'user', content: clean });
        history.push({ role: 'assistant', content: finalAnswer.slice(0, 950) });
      }
    } catch (err) {
      loading.className = 'gb-sarvam-bubble error';
      loading.textContent = err.message || 'Could not reach Sarvam assistant.';
    } finally {
      busy = false;
      input.disabled = false;
      sendBtn.disabled = false;
      sendBtn.textContent = 'Send ➤';
      input.focus();
      box.scrollTop = box.scrollHeight;
    }
  };

  $('#gb-chat-form').onsubmit = e => {
    e.preventDefault();
    askQuestion(input.value);
  };
  $$('[data-gb-question]').forEach(b => {
    b.onclick = () => askQuestion(b.dataset.gbQuestion || b.textContent);
  });
}
renderOverview = gbHome;
renderPage = async function () { if (state.page === 'overview') return gbHome(); if (state.page === 'watchlist') return gbWatchlist(); if (state.page === 'portfolio') return gbPortfolio(); if (state.page === 'stock') return gbStock(); if (state.page === 'sarvam') return gbSarvam(); return gobullRenderPage() };
navigate = async function (page) { await gobullNavigate(page); $$('.bottom-item[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === page)); if (page === 'stock') $$('.bottom-item[data-page=watchlist]').forEach(b => b.classList.add('active')); $('#breadcrumb').innerHTML = `GOBULL <span>/</span> ${esc({ overview: 'Home', watchlist: 'Watchlist', portfolio: 'Portfolio', stock: 'Stock details', sarvam: 'Sarvam', terminal: 'Trading terminal', news: 'News', dividends: 'Corporate actions' }[page] || page)}` };
renderSettings = async function () { await gobullSettings(); $('#content').insertAdjacentHTML('afterbegin', `<div class="gb-theme-settings"><strong>Appearance</strong><div class="gb-segment"><button data-gb-theme="system">System</button><button data-gb-theme="dark">Dark</button><button data-gb-theme="light">Light</button></div></div>`); $$('[data-gb-theme]').forEach(b => { b.classList.toggle('active', (localStorage.getItem('gb_theme') || 'dark') === b.dataset.gbTheme); b.onclick = () => gbTheme(b.dataset.gbTheme) }) };
function gbTheme(theme) { localStorage.setItem('gb_theme', theme); document.documentElement.dataset.theme = theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme; $$('[data-gb-theme]').forEach(b => b.classList.toggle('active', b.dataset.gbTheme === theme)) }
function gbSetup() { gbTheme(localStorage.getItem('gb_theme') || 'dark'); $$('.bottom-item[data-page]').forEach(b => b.onclick = () => navigate(b.dataset.page)); $('#more-menu').onclick = () => $('.sidebar').classList.add('open'); $('.sidebar-top .brand').innerHTML = '<img class="gb-brand-sidebar-image" src="/static/gobull-wordmark-transparent.png" alt="GoBull" width="164" height="38">'; const titles = { 'overview': 'Home', 'watchlist': 'Watchlist', 'portfolio': 'Portfolio', 'sarvam': 'Sarvam', 'news': 'News' }; $$('.nav-item[data-page]').forEach(b => { if (titles[b.dataset.page]) { const icon = b.querySelector('.nav-icon'); b.innerHTML = (icon ? icon.outerHTML : '') + ' ' + titles[b.dataset.page] } }) }
document.addEventListener('DOMContentLoaded', gbSetup);
