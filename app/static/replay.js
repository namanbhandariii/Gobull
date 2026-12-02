/* GOBULL seven-day historical replay. Server controls the revealed bars and wallet. */
'use strict';
let replayData = null, replayTimer = null, replayBusy = false, replayDocClick = null;
window.resetReplayState = () => { replayHalt(); replayData = null; if (replayDocClick) { document.removeEventListener('click', replayDocClick); replayDocClick = null; } };
const replayHalt = () => { if (replayTimer) { clearInterval(replayTimer); replayTimer = null; } const b = document.querySelector('#replay-play'); if (b) b.textContent = '▶ Play' };
const replayClock = t => new Date(t * 1000).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
function replayChart(bars) {
  if (!bars.length) return '<p>No completed candles yet</p>';
  const W = 900, H = 290, p = 22, low = Math.min(...bars.map(b => b.low)), high = Math.max(...bars.map(b => b.high));
  const y = v => H - p - (v - low) / Math.max(high - low, .01) * (H - 2 * p);
  const start = Math.max(0, bars.length - 85), visible = bars.slice(start), width = (W - 2 * p) / visible.length;
  const v = visible.map((b, i) => { let x = p + i * width + width / 2, color = b.close >= b.open ? '#3ed3aa' : '#f47a88'; let top = y(Math.max(b.open, b.close)), bottom = y(Math.min(b.open, b.close)); return `<line x1="${x}" x2="${x}" y1="${y(b.high)}" y2="${y(b.low)}" stroke="${color}" stroke-width="1.5"/><rect x="${x - Math.max(1, width * .31)}" y="${top}" width="${Math.max(2, width * .62)}" height="${Math.max(1, bottom - top)}" fill="${color}"/>` }).join('');
  return `<svg class="replay-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Historical candles revealed up to replay clock"><line x1="${p}" y1="${H - p}" x2="${W - p}" y2="${H - p}" stroke="currentColor" stroke-opacity=".24"/>${v}<text x="${W - p}" y="18" fill="currentColor" font-size="13" text-anchor="end">${INR(visible[visible.length - 1].close)}</text></svg><div class="replay-chart-foot"><span>${replayClock(visible[0].time)}</span><span>${replayClock(visible[visible.length - 1].time)}</span></div>`;
}
async function renderReplay() {
  replayHalt();
  if (state.user && state.user.plan !== 'pro') {
    $('#content').innerHTML = `<div class="replay-top"><div><div class="eyebrow">GOBULL / PRO FEATURE</div><h1>7-Day Market Replay</h1><p>Historical candle replay is available on the Pro plan.</p></div></div><section class="replay-panel"><h3>Upgrade to Pro</h3><p class="replay-note">Unlock 7-Day Historical Market Replay, Strategy Automations, unlimited Backtesting, SarvamGB AI Assistant, and ₹1 Cr paper capital.</p><button class="btn primary" id="replay-go-plans">View Plans →</button></section>`;
    const btn = $('#replay-go-plans'); if (btn) btn.onclick = () => navigate('billing');
    return;
  }
  const status = await api('/replay/status');
  const sessions = await api('/replay/sessions');
  const defaultDay = status.today;
  $('#content').innerHTML = `<div class="replay-top"><div><div class="eyebrow">GOBULL / PRACTISE ANYTIME</div><h1>Historical Market Replay</h1><p>Trade past candles without seeing the future. Separate replay wallet · Last 7 calendar days only (IST).</p></div></div>
  <section class="replay-panel"><form id="replay-create" class="replay-form"><label style="position:relative">Stock or index<input name="symbol" id="replay-symbol" value="RELIANCE" maxlength="30" autocomplete="off" required placeholder="Search NSE stock (e.g. HDFCAMC, TCS)"><div id="replay-sym-results" class="gb-home-search-results" hidden></div></label><label>Trading date<input type="date" name="day" required min="${esc(status.oldest_kept_day)}" max="${esc(status.today)}" value="${esc(defaultDay)}"></label><label>Interval<select name="timeframe"><option value="1m">1 minute</option><option value="5m">5 minutes</option><option value="15m">15 minutes</option></select></label><button type="submit" class="btn primary">Start replay</button></form><p class="replay-note">Historical bars only; not a tick replay. Market, limit and stop orders are evaluated on the next available bar. No real orders or real funds.</p></section>
  <section id="replay-active" class="replay-panel" ${replayData ? '' : 'hidden'}></section>
  <section class="replay-panel"><div class="replay-section-heading"><h3>Recent replay sessions</h3><small>Expired days are automatically deleted</small></div><div id="replay-sessions">${sessions.length ? sessions.map(s => `<button class="replay-saved" data-session="${s.id}"><strong>${esc(s.symbol)} · ${esc(s.replay_day)}</strong><span>${esc(s.timeframe)} · ${esc(s.status)} ↗</span></button>`).join('') : '<p>No replay sessions saved yet. Start a session above.</p>'}</div></section>`;
  const symInput = $('#replay-symbol'), symBox = $('#replay-sym-results');
  let symTimer;
  symInput.oninput = () => {
    clearTimeout(symTimer);
    const q = symInput.value.trim();
    if (!q) { symBox.hidden = true; symBox.innerHTML = ''; return; }
    symTimer = setTimeout(async () => {
      try {
        const found = await api('/market/instruments?q=' + encodeURIComponent(q) + '&limit=8');
        if (!found.length) { symBox.hidden = true; return; }
        symBox.innerHTML = found.slice(0, 8).map(i => `<button type="button" class="gb-home-search-item" data-rsym="${esc(i.symbol)}"><strong>${esc(i.symbol)}</strong><small>${esc(i.name || '')}</small></button>`).join('');
        symBox.hidden = false;
        $$('[data-rsym]').forEach(b => b.onclick = () => { symInput.value = b.dataset.rsym; symBox.hidden = true; });
      } catch { symBox.hidden = true; }
    }, 180);
  };
  if (replayDocClick) document.removeEventListener('click', replayDocClick);
  replayDocClick = e => { if (symBox && !symBox.contains(e.target) && e.target !== symInput) symBox.hidden = true; };
  document.addEventListener('click', replayDocClick);
  $('#replay-create').onsubmit = async e => { e.preventDefault(); symBox.hidden = true; replayHalt(); let form = e.currentTarget, btn = form.querySelector('button[type=submit]'); btn.disabled = true; try { const data = Object.fromEntries(new FormData(form)); replayData = await post('/replay/sessions', data); replayPaint(); toast('Replay created; only past candles are visible.') } catch (err) { toast(err.message, true) } finally { btn.disabled = false } };
  $$('[data-session]').forEach(b => b.onclick = async () => { replayHalt(); try { replayData = await api('/replay/sessions/' + b.dataset.session); replayPaint() } catch (e) { toast(e.message, true) } });
  if (replayData) { try { replayData = await api('/replay/sessions/' + replayData.id); replayPaint() } catch { replayData = null } }
}
function replayPaint() {
  if (state.page !== 'replay' || !replayData) return;
  let d = replayData, box = $('#replay-active'); if (!box) return; box.hidden = false;
  box.innerHTML = `<div class="replay-section-heading"><div><h2>${esc(d.symbol)}</h2><p>${esc(d.replay_day)} · ${replayClock(d.time)} · ${esc(d.timeframe)} · candle ${d.cursor + 1}/${d.total_bars}</p></div><span class="replay-badge">${d.is_complete ? 'SESSION FINISHED' : 'PAUSED'}</span></div>
  <div class="replay-controls"><button type="button" id="replay-play" class="btn secondary" ${d.is_complete ? 'disabled' : ''}>${replayTimer ? 'Ⅱ Pause' : '▶ Play'}</button><button type="button" id="replay-next" class="btn secondary" ${d.is_complete ? 'disabled' : ''}>Step +1</button><label>Speed<select id="replay-speed"><option value="1100">1×</option><option value="450">2×</option><option value="180">5×</option><option value="85">10×</option></select></label><span>${d.is_complete ? 'End of available completed candles' : 'Future candles are hidden'}</span></div>
  <div class="replay-layout"><div><div class="replay-graph">${replayChart(d.visible_candles)}</div><div class="replay-stats"><div><small>Replay equity</small><strong>${INR(d.equity)}</strong></div><div><small>Available cash</small><strong>${INR(d.cash)}</strong></div><div><small>Holdings</small><strong>${d.qty} shares</strong></div><div><small>Overall P&L</small><strong class="${pos(d.pnl)}">${signed(d.pnl)}</strong></div></div></div>
  <div class="replay-order-panel"><h3>Order</h3><p>Orders wait until the following bar, avoiding future-price access.</p><form id="replay-order-form"><label>Side<select name="side"><option>BUY</option><option>SELL</option></select></label><label>Quantity<input name="qty" type="number" min="1" max="100000" value="1" required></label><label>Order type<select name="kind" id="replay-kind"><option>MARKET</option><option>LIMIT</option><option>STOP</option></select></label><label id="replay-price-wrap" hidden>Price / trigger<input name="price" type="number" step="0.01" min="0.01" value="${d.visible_candles.length ? d.visible_candles.at(-1).close : ''}"></label><button class="btn primary" type="submit" ${d.is_complete ? 'disabled' : ''}>Queue order</button></form><p class="replay-note">Replay uses a simplified cash-equity model without commissions, liquidity depth or partial fills.</p></div></div>
  <h3 class="replay-orders-title">Order activity</h3><div class="replay-orders">${d.orders.length ? d.orders.map(o => `<div class="replay-order-row"><span>${esc(o.side)} ${o.qty} · ${esc(o.kind)} · ${esc(o.status)}</span><span>${o.fill_price ? INR(o.fill_price) : 'Pending'} ${o.status === 'PENDING' ? `<button type="button" data-cancel="${o.id}">Cancel</button>` : ''}</span></div>`).join('') : '<p>Orders will appear here.</p>'}</div>`;
  $('#replay-kind').onchange = e => { $('#replay-price-wrap').hidden = e.target.value === 'MARKET' };
  $('#replay-next').onclick = () => replayStep();
  $('#replay-play').onclick = () => {
    if (replayTimer) { replayHalt(); return }
    let ms = Number($('#replay-speed').value);
    replayTimer = setInterval(() => replayStep(), ms);
    $('#replay-play').textContent = 'Ⅱ Pause';
  };
  $('#replay-order-form').onsubmit = async e => {
    e.preventDefault(); const f = e.currentTarget, vals = Object.fromEntries(new FormData(f)); let body = { side: vals.side, kind: vals.kind, qty: Number(vals.qty) };
    if (vals.kind === 'LIMIT') body.limit_price = Number(vals.price);
    if (vals.kind === 'STOP') body.trigger_price = Number(vals.price);
    try { replayData = await post(`/replay/sessions/${d.id}/orders`, body); replayPaint(); toast('Virtual order queued for a future bar') } catch (err) { toast(err.message, true) }
  };
  $$('[data-cancel]').forEach(b => b.onclick = async () => { try { replayData = await post(`/replay/sessions/${d.id}/orders/${b.dataset.cancel}/cancel`, {}); replayPaint() } catch (err) { toast(err.message, true) } });
}
async function replayStep() {
  if (replayBusy || !replayData || replayData.is_complete || state.page !== 'replay') { replayHalt(); return }
  replayBusy = true;
  try { replayData = await post(`/replay/sessions/${replayData.id}/advance`, { steps: 1 }); let running = !!replayTimer; let ms = $('#replay-speed')?.value || '450'; replayPaint(); if (running && !replayData.is_complete) { $('#replay-speed').value = ms; $('#replay-play').textContent = 'Ⅱ Pause' } else if (replayData.is_complete) replayHalt() }
  catch (e) { replayHalt(); toast(e.message, true) } finally { replayBusy = false }
}
const prevRenderReplay = renderPage;
renderPage = async function () { if (state.page === 'replay') return renderReplay(); replayHalt(); return prevRenderReplay() };
