/* Market insight cards: research market data, strictly no fabricated rankings. */
(function () {
    'use strict';
    const fmt = v => Number.isFinite(Number(v)) ? '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 }) : '—';
    const percent = v => v == null || !Number.isFinite(Number(v)) ? '—' : (v >= 0 ? '+' : '') + Number(v).toFixed(2) + '%';
    const cls = v => Number(v) >= 0 ? 'gb-mi-up' : 'gb-mi-down';
    const safe = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ico = v => Number(v) >= 0 ? '↗' : '↘';
    function row(entry, showPrice = false) {
        if (!entry) return '';
        return `<button type="button" class="gb-mi-row" data-gb-mi-symbol="${safe(entry.symbol)}"><span class="gb-mi-symbol"><strong>${safe(entry.symbol)}</strong><small>${safe(entry.name || '')}</small></span><span class="gb-mi-right">${showPrice ? `<small>${fmt(entry.close)}</small>` : ''}<em class="${cls(entry.change_pct)}">${percent(entry.change_pct)}</em></span></button>`;
    }
    function sector(info, label) { return `<div class="gb-mi-sub"><div class="gb-mi-subhead ${label === 'Best' ? 'gb-mi-positive' : 'gb-mi-negative'}"><span class="gb-mi-icon">${ico(info?.return_pct)}</span><div><small>${label} performing sector</small><strong>${safe(info?.name || 'Not available')}</strong></div><b>${percent(info?.return_pct)}</b></div><div class="gb-mi-sector-body">${info ? `${(info.sampled_members || []).length ? info.sampled_members.map(x => row(x)).join('') : '<p class="gb-mi-empty">No sampled constituent prices available.</p>'}<div class="gb-mi-sector-meta">As of ${safe(info.as_of)} · Member returns are daily, sector return is month-to-date</div>` : '<p>Sector data is currently unavailable.</p>'}</div></div>` }
    function listBlock(type, items, label, count) { const positive = type === 'high'; return `<div class="gb-mi-sub"><div class="gb-mi-subhead ${positive ? 'gb-mi-positive' : 'gb-mi-negative'}"><span class="gb-mi-icon">${positive ? '↥' : '↧'}</span><div><small>Tracked NSE equity sample</small><strong>${label}</strong></div><b class="gb-mi-count">${count} stocks</b></div><div>${items.length ? items.map(i => row(i, true)).join('') : '<p class="gb-mi-empty">No qualifying stocks with sufficient 52-week history in this sample.</p>'}</div></div>` }
    function render(data, stale) {
        const box = document.getElementById('gb-market-cards'); if (!box) return;
        const c = data.coverage || {}; const date = data.last_market_day || 'Unavailable';
        box.innerHTML = `<section class="gb-market-card"><header class="gb-mi-title"><h2>Daily Top Gainers</h2><span>${safe(date)}</span></header><div class="gb-mi-grid"><div class="gb-mi-sub"><div class="gb-mi-subhead gb-mi-positive"><span class="gb-mi-icon">↗</span><div><small>Today's highest returns</small><strong>Top Gainers</strong></div></div>${(data.gainers || []).length ? data.gainers.map(x => row(x, true)).join('') : '<p class="gb-mi-empty">No daily closing-price data available.</p>'}</div><div class="gb-mi-sub"><div class="gb-mi-subhead gb-mi-negative"><span class="gb-mi-icon">↘</span><div><small>Today's lowest returns</small><strong>Top Losers</strong></div></div>${(data.losers || []).length ? data.losers.map(x => row(x, true)).join('') : '<p class="gb-mi-empty">No daily closing-price data available.</p>'}</div></div><footer>Based on ${c.equities_with_prices || 0}/${c.equity_sample || 0} tracked stocks. Not an NSE-wide ranking. ${stale ? 'Showing cached data while updating.' : ''}</footer></section>
<section class="gb-market-card"><header class="gb-mi-title"><h2>Sector Performance This Month</h2><span>${safe((data.sectors || [])[0]?.as_of || date)}</span></header><div class="gb-mi-grid">${sector(data.best_sector, 'Best')}${sector(data.worst_sector, 'Worst')}</div><footer>Month-to-date % = (latest close ÷ prior month-end close − 1) × 100. ${c.sectors_with_history || 0}/${c.sectors_requested || 0} sector indices available.</footer></section>
<section class="gb-market-card"><header class="gb-mi-title"><h2>52-Week High & Low</h2><span>${safe(date)}</span></header><div class="gb-mi-grid">${listBlock('high', data.highs || [], '52-Week Highs', data.high_count || 0)}${listBlock('low', data.lows || [], '52-Week Lows', data.low_count || 0)}</div><footer>52-week high/low compared with the highest/lowest daily price over the trailing 365 days. Counts refer only to ${c.equities_with_prices || 0} sampled stocks; insufficient-history stocks excluded.</footer></section>`;
        box.querySelectorAll('[data-gb-mi-symbol]').forEach(b => b.addEventListener('click', () => { if (typeof state !== 'undefined') { state.symbol = b.dataset.gbMiSymbol; navigate('stock') } }));
    }
    async function load() {
        const box = document.getElementById('gb-market-cards'); if (!box) return;
        box.innerHTML = '<div class="gb-mi-wait">Loading daily market rankings…</div>';
        try {
            const res = await api('/market/insights'); if (!document.getElementById('gb-market-cards')) return;
            if (res.data) { render(res.data, !!res.stale); if (res.status === 'refreshing') setTimeout(() => { if (document.getElementById('gb-market-cards')) load() }, 9000) }
            else if (res.status === 'refreshing') { box.innerHTML = '<div class="gb-mi-wait">Fetching market history for the first time. This may take a little while. <button type="button" id="gb-mi-refresh">Check status</button></div>'; document.getElementById('gb-mi-refresh').onclick = load; setTimeout(() => { if (document.getElementById('gb-market-cards')) load() }, 10000) }
            else box.innerHTML = '<div class="gb-mi-wait">Market card data is unavailable. <button type="button" id="gb-mi-refresh">Retry</button></div>', document.getElementById('gb-mi-refresh').onclick = load;
        } catch (e) { box.innerHTML = '<div class="gb-mi-wait">Could not load market cards. <button type="button" id="gb-mi-refresh">Retry</button></div>'; document.getElementById('gb-mi-refresh').onclick = load }
    }
    window.gbLoadMarketCards = load;
})();
