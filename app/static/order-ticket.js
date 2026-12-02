/* GOBULL order ticket. Manual orders are submitted only after explicit review. */
(() => {
  'use strict';
  let active = null;
  let previousFocus = null;
  const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n);
  const safe = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (id) => document.getElementById(id);
  const get = async url => api(url);
  const whole = v => Number.isSafeInteger(+v) && +v > 0 && +v <= 100000;
  function destroy() {
    if (!active) return;
    active.remove(); active = null;
    document.body.classList.remove('gb-ticket-open');
    if (previousFocus?.isConnected) previousFocus.focus();
  }
  function showError(message) { const msg = el('gt-error'); if (msg) { msg.textContent = message; msg.hidden = false; } }
  function hideError() { const msg = el('gt-error'); if (msg) { msg.hidden = true; msg.textContent = ''; } }
  function number(id) { const node = el(id); return node ? Number(node.value) : NaN; }
  function gather(q) {
    const side = el('gt-side-buy').classList.contains('selected') ? 'BUY' : 'SELL';
    const qty = number('gt-quantity');
    const kind = document.querySelector('#gb-order-ticket [name="gt-order-kind"]:checked')?.value || 'MARKET';
    if (!whole(qty)) throw Error('Enter a whole quantity between 1 and 100,000.');
    if (q.type === 'OPTION' && qty % (q.lot_size || 1) !== 0) throw Error(`Options quantity must be a multiple of ${q.lot_size}.`);
    if (q.type === 'INDEX') throw Error('Select an equity or option contract; cash indices cannot be traded.');
    if (q.type === 'OPTION' && state.marketMode === 'yfinance') throw Error('Options are unavailable in Yahoo research mode.');
    let price = q.ltp;
    const payload = { symbol: q.symbol, side, qty, order_type: kind };
    if (kind !== 'MARKET') {
      price = number('gt-limit-price');
      if (!Number.isFinite(price) || price <= 0) throw Error('Enter a valid positive limit or trigger price.');
      if (kind === 'LIMIT') payload.limit_price = price;
      else payload.trigger_price = price;
    }
    const stopRaw = el('gt-stop').value.trim(), targetRaw = el('gt-target').value.trim();
    const stop = stopRaw ? Number(stopRaw) : null, target = targetRaw ? Number(targetRaw) : null;
    if (stopRaw && (!Number.isFinite(stop) || stop <= 0)) throw Error('Stop-loss must be a positive price.');
    if (targetRaw && (!Number.isFinite(target) || target <= 0)) throw Error('Target must be a positive price.');
    if (stop !== null && (side === 'BUY' ? stop >= price : stop <= price)) throw Error(side === 'BUY' ? 'For a buy, planned stop-loss must be below the reference price.' : 'For a sell, planned stop-loss must be above the reference price.');
    if (target !== null && (side === 'BUY' ? target <= price : target >= price)) throw Error(side === 'BUY' ? 'For a buy, planned target must be above the reference price.' : 'For a sell, planned target must be below the reference price.');
    if (stop !== null) payload.stop_loss = stop;
    if (target !== null) payload.take_profit = target;
    if ((stop !== null || target !== null) && side === 'SELL' && q.type === 'EQUITY') throw Error('Automatic exits are only available with opening BUY equity orders.');
    return { payload, price, stop, target, notional: qty * price };
  }
  function update(q, account) {
    hideError();
    try {
      const o = gather(q);
      el('gt-estimated').textContent = money(o.notional);
      el('gt-funds').textContent = money(account.available ?? 0);
      el('gt-submit').textContent = `Review ${o.payload.side === 'BUY' ? 'buy' : 'sell'} order →`;
      el('gt-submit').classList.toggle('sell', o.payload.side === 'SELL');
      el('gt-submit').classList.toggle('buy', o.payload.side === 'BUY');
      const available = Number(account.available || 0);
      el('gt-info').textContent = o.payload.side === 'BUY' && o.notional > available ? 'Estimated notional exceeds available virtual funds. The server will validate buying power.' : 'No real funds or broker orders are involved.';
    } catch (e) { el('gt-estimated').textContent = '—'; el('gt-info').textContent = e.message; }
  }
  async function openTicket(options = {}) {
    if (active) destroy();
    const symbol = String(options.symbol || state.symbol || '').toUpperCase();
    if (!symbol) { toast('Choose an instrument first', true); return; }
    let q, account;
    try { [q, account] = await Promise.all([options.quote || get('/market/quote/' + encodeURIComponent(symbol)), get('/account')]); }
    catch (err) { toast('Cannot open order ticket: ' + err.message, true); return; }
    if (q.type === 'INDEX') { toast('Cash indices cannot be traded. Select an equity or option contract.', true); return; }
    previousFocus = document.activeElement;
    const qty = options.qty || q.lot_size || 1;
    const side = options.side === 'SELL' ? 'SELL' : 'BUY';
    const selectedKind = ['MARKET', 'LIMIT', 'STOP'].includes(options.order_type) ? options.order_type : 'MARKET';
    const startingPrice = (options.limit_price || options.trigger_price || q.ltp);
    const dialog = document.createElement('div');
    dialog.id = 'gb-order-ticket'; dialog.className = 'gt-backdrop';
    dialog.innerHTML = `<section class="gt-card" role="dialog" aria-modal="true" aria-labelledby="gt-title" tabindex="-1">
      <header class="gt-head"><div><span class="gt-kicker">GOBULL · PAPER ORDER</span><h2 id="gt-title">Place an order</h2><div class="gt-subtitle">${safe(q.symbol)} <span>·</span> ${safe(q.exchange || 'NSE')} <span>·</span> <b>${money(q.ltp)}</b></div></div><button class="gt-close" id="gt-close" type="button" aria-label="Close order ticket">×</button></header>
      <div id="gt-editor">
        <div class="gt-segment" aria-label="Order side"><button id="gt-side-buy" type="button" class="gt-buy ${side === 'BUY' ? 'selected' : ''}">↗ &nbsp;Buy</button><button id="gt-side-sell" type="button" class="gt-sell ${side === 'SELL' ? 'selected' : ''}">↘ &nbsp;Sell</button></div>
        <div class="gt-segment gt-market-types" aria-label="Product type"><button type="button" id="gt-cash" class="${q.type === 'OPTION' ? '' : 'selected'}" ${q.type === 'OPTION' ? 'disabled' : ''}>CASH / EQUITY</button><button type="button" id="gt-fno" class="${q.type === 'OPTION' ? 'selected' : ''}" ${q.type === 'OPTION' ? '' : 'disabled title="Choose a specific F&O contract from the Option Chain"'}>F&amp;O</button></div>
        <label class="gt-field">Quantity <input id="gt-quantity" type="number" inputmode="numeric" step="1" min="1" max="100000" value="${safe(qty)}" required></label>
        <fieldset class="gt-order-kinds"><legend>Order type</legend>${[['MARKET', 'MARKET'], ['LIMIT', 'LIMIT'], ['STOP', 'STOP TRIGGER']].map(([v, t]) => `<label><input type="radio" name="gt-order-kind" value="${v}" ${selectedKind === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
        <label class="gt-field" id="gt-price-field" ${selectedKind === 'MARKET' ? 'hidden' : ''}><span id="gt-price-label">${selectedKind === 'STOP' ? 'Trigger price' : 'Limit price'} (₹)</span><input id="gt-limit-price" type="number" min="0.01" step="0.01" inputmode="decimal" value="${safe(startingPrice)}"></label>
        <div class="gt-risk-row"><label class="gt-field">Automatic stop-loss (optional)<input id="gt-stop" type="number" min="0.01" step="0.01" placeholder="Enter price" inputmode="decimal"></label><label class="gt-field">Automatic target (optional)<input id="gt-target" type="number" min="0.01" step="0.01" placeholder="Enter price" inputmode="decimal"></label></div>
        <p class="gt-risk-note">When the entry fills, selected levels become an <strong>automatic OCO exit</strong>: the first observed trigger closes the protected quantity and cancels the other exit. A pending entry arms its exits only after fill. Checks run while the backend is online (about every 12 seconds), using available quotes; fills may differ from your threshold. This is not a broker-guaranteed stop.</p>
        <div class="gt-summary"><div><span>Estimated order value</span><strong id="gt-estimated">—</strong></div><div><span>Available funds</span><strong id="gt-funds">—</strong></div></div>
        <p id="gt-info" class="gt-info">Paper funds only.</p><p id="gt-error" class="gt-error" role="alert" hidden></p>
        <button id="gt-submit" type="button" class="gt-primary ${side === 'BUY' ? 'buy' : 'sell'}">Review order →</button>
      </div>
      <div id="gt-review" hidden><h3>Review your order</h3><div id="gt-review-summary" class="gt-review-lines"></div><p class="gt-review-warning">Your order will be sent to the GOBULL execution engine after confirmation.</p><p id="gt-review-error" class="gt-error" role="alert" hidden></p><div class="gt-review-actions"><button id="gt-edit" type="button" class="gt-secondary">← Edit order</button><button id="gt-confirm" type="button" class="gt-primary ${side === 'BUY' ? 'buy' : 'sell'}">Confirm ${side.toLowerCase()}</button></div></div>
    </section>`;
    document.body.appendChild(dialog); active = dialog; document.body.classList.add('gb-ticket-open');
    const close = () => destroy();
    el('gt-close').onclick = close;
    dialog.addEventListener('click', e => { if (e.target === dialog) close() });
    dialog.addEventListener('keydown', e => {
      if (e.key === 'Escape') { close(); return; } if (e.key === 'Tab') {
        const focusable = [...dialog.querySelectorAll('button:not([disabled]),input:not([disabled])')].filter(n => n.offsetParent !== null);
        if (!focusable.length) return;
        if (e.shiftKey && document.activeElement === focusable[0]) { e.preventDefault(); focusable.at(-1).focus(); }
        else if (!e.shiftKey && document.activeElement === focusable.at(-1)) { e.preventDefault(); focusable[0].focus(); }
      }
    });
    el('gt-side-buy').onclick = () => { el('gt-side-buy').classList.add('selected'); el('gt-side-sell').classList.remove('selected'); update(q, account); };
    el('gt-side-sell').onclick = () => { el('gt-side-sell').classList.add('selected'); el('gt-side-buy').classList.remove('selected'); update(q, account); };
    dialog.querySelectorAll('input').forEach(x => x.addEventListener('input', () => update(q, account)));
    dialog.querySelectorAll('[name="gt-order-kind"]').forEach(x => x.addEventListener('change', () => { const kind = x.value; el('gt-price-field').hidden = kind === 'MARKET'; el('gt-price-label').textContent = kind === 'STOP' ? 'Trigger price (₹)' : 'Limit price (₹)'; update(q, account) }));
    let reviewed = null;
    el('gt-submit').onclick = () => {
      try {
        reviewed = gather(q); hideError();
        const o = reviewed;
        el('gt-review-summary').innerHTML = [['Action', o.payload.side], ['Symbol', o.payload.symbol], ['Product', q.type === 'OPTION' ? 'F&O option' : 'Cash equity'], ['Order type', o.payload.order_type], ['Quantity', String(o.payload.qty)], ['Reference price', money(o.price)], ['Estimated value', money(o.notional)], ['Automatic stop-loss', o.stop === null ? 'Not set' : money(o.stop)], ['Automatic target', o.target === null ? 'Not set' : money(o.target)]].map(([k, v]) => `<div><span>${safe(k)}</span><strong>${safe(v)}</strong></div>`).join('');
        el('gt-editor').hidden = true; el('gt-review').hidden = false;
        el('gt-confirm').textContent = `Confirm ${o.payload.side.toLowerCase()}`;
        el('gt-confirm').className = `gt-primary ${o.payload.side === 'BUY' ? 'buy' : 'sell'}`;
        el('gt-confirm').focus();
      } catch (e) { showError(e.message) }
    };
    el('gt-edit').onclick = () => { el('gt-review').hidden = true; el('gt-editor').hidden = false; reviewed = null; el('gt-quantity').focus(); };
    el('gt-confirm').onclick = async () => {
      if (!reviewed) return;
      const btn = el('gt-confirm'); btn.disabled = true; el('gt-review-error').hidden = true;
      try {
        // Validate again in case form state changed through script or stale state.
        const latest = gather(q);
        if (JSON.stringify(latest.payload) !== JSON.stringify(reviewed.payload)) throw Error('Order details changed. Review your order again.');
        const result = await post('/orders', reviewed.payload);
        destroy();
        toast(result.status === 'FILLED' ? `${reviewed.payload.side} ${reviewed.payload.qty} ${reviewed.payload.symbol} filled (virtual)` : `Virtual order #${result.id} ${result.status.toLowerCase()}`);
        await navigate(state.page === 'stock' ? 'portfolio' : state.page);
      } catch (err) { const msg = el('gt-review-error'); if (msg) { msg.textContent = err.message; msg.hidden = false }; btn.disabled = false; }
    };
    update(q, account); el('gt-quantity').focus();
  }
  window.openGOBULLOrderTicket = openTicket;
  // All legacy manual trading entry points must go through the review card.
  // Background strategy automation continues to use the backend directly.
  submitTrade = async function (payload) { return openTicket(payload) };
  gbTradeSheet = function (side, q) { return openTicket({ side, symbol: q.symbol, quote: q }) };
})();
