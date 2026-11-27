/* GOBULL home discovery + daily market mindset. The quote is deterministic per IST date,
 * updates without a reload at midnight IST, and never requires a market-data request. */
'use strict';
(() => {
  const quotes = [
    'A trading plan matters most when the market tests your patience.',
    'Protect your virtual capital first. Every session is a chance to learn.',
    'The strongest trading habit is knowing when not to trade.',
    'One disciplined decision is worth more than ten rushed entries.',
    'Read the price, respect the risk, and follow your plan.',
    'Consistency begins with small, repeatable decisions.',
    'Your journal teaches more when you record the difficult trades.',
    'The next opportunity matters less than managing the current risk.',
    'A missed trade costs less than an undisciplined trade.',
    'Judge a strategy by its process, not a single outcome.',
    'Patience is a trading skill you can practise every day.',
    'A stop-loss is part of the plan, not a sign of failure.',
    'Better preparation gives every trade a clearer purpose.',
    'Do not confuse a fast market with a reason to rush.',
    'A sound trading decision can still lead to a loss.',
    'Build confidence through practice, not predictions.',
    'Review the reason for each entry before reviewing the result.',
    'Market opportunities come and go. Risk management remains.',
    'Trade what you can explain, and question what you cannot.',
    'The goal of practice is better decisions, not perfect trades.'
  ];
  let midnightTimer;
  const istParts = () => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
      weekday: 'long'
    }).formatToParts(new Date());
    return Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  };
  const quoteForToday = () => {
    const p = istParts();
    const utcDay = Math.floor(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)) / 86400000);
    return {
      dateKey: `${p.year}-${p.month}-${p.day}`,
      label: `${p.weekday}, ${Number(p.day)} ${new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(Number(p.year), Number(p.month) - 1, 1)))}`,
      message: quotes[((utcDay % quotes.length) + quotes.length) % quotes.length]
    };
  };
  const setDailyQuote = () => {
    const panel = document.getElementById('gb-todays-quote');
    if (!panel) return;
    const quote = quoteForToday();
    if (panel.dataset.date === quote.dateKey) return;
    panel.dataset.date = quote.dateKey;
    panel.querySelector('.gb-daily-quote-text').textContent = `“${quote.message}”`;
    panel.querySelector('.gb-daily-quote-date').textContent = `${quote.label} · IST`;
  };
  const scheduleQuoteRefresh = () => {
    clearTimeout(midnightTimer);
    // India has a fixed UTC+05:30 offset; compute next midnight IST using UTC arithmetic.
    const current = Date.now();
    const istOffsetMs = 330 * 60000;
    const msToNextMidnight = 86400000 - ((current + istOffsetMs) % 86400000);
    midnightTimer = setTimeout(() => {
      setDailyQuote();
      scheduleQuoteRefresh();
    }, Math.max(1000, msToNextMidnight + 100));
  };
  const searchMarkup = `
    <section class="gb-home-discover" aria-label="Find NSE stocks">
      <div class="gb-home-search-input-wrap">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.8" cy="10.8" r="7.2"/><path d="m16.3 16.3 5 5"/></svg>
        <label class="gb-visually-hidden" for="gb-home-search">Search stocks to trade</label>
        <input id="gb-home-search" type="search" autocomplete="off" spellcheck="false" placeholder="Search NSE stocks to trade (e.g. RELIANCE, TCS, INFY)…" aria-controls="gb-home-search-results" aria-expanded="false" aria-autocomplete="list" />
        <span class="gb-home-search-hint">NSE</span>
      </div>
      <div id="gb-home-search-results" class="gb-home-search-results" role="listbox" aria-label="Matching stocks" hidden></div>
    </section>
    <section class="gb-daily-quote" id="gb-todays-quote" aria-label="Daily trading quote" aria-live="polite">
      <div class="gb-daily-quote-symbol" aria-hidden="true">“</div>
      <div class="gb-daily-quote-body">
        <div class="gb-daily-quote-label"><span class="gb-quote-dot"></span> DAILY TRADING PERSPECTIVE <span class="gb-daily-quote-date"></span></div>
        <p class="gb-daily-quote-text"></p>
        <div class="gb-daily-quote-credit">GOBULL · Learn, practise, improve</div>
      </div>
      <div class="gb-daily-quote-graphic" aria-hidden="true">✦</div>
    </section>`;
  const addHomeTop = () => {
    const content = document.getElementById('content');
    if (!content || !content.querySelector('.gb-hero') || content.querySelector('.gb-home-discover')) return;
    content.insertAdjacentHTML('afterbegin', searchMarkup);
    setDailyQuote();
    scheduleQuoteRefresh();
    const input = document.getElementById('gb-home-search');
    const results = document.getElementById('gb-home-search-results');
    let debounce, requestNumber = 0, matches = [];
    const show = (html) => {
      results.innerHTML = html;
      results.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    };
    const hide = () => {
      results.hidden = true;
      input.setAttribute('aria-expanded', 'false');
    };
    const openStock = (symbol) => {
      if (!symbol) return;
      hide();
      state.symbol = symbol;
      navigate('stock');
    };
    input.addEventListener('input', () => {
      clearTimeout(debounce);
      const requestId = ++requestNumber;
      const term = input.value.trim();
      matches = [];
      if (term.length < 2) { hide(); return; }
      debounce = setTimeout(async () => {
        if (!results.isConnected || requestId !== requestNumber) return;
        show('<div class="gb-home-search-message">Searching NSE instruments…</div>');
        try {
          const data = await api('/market/instruments?q=' + encodeURIComponent(term));
          if (requestId !== requestNumber || !results.isConnected) return;
          matches = (Array.isArray(data) ? data : []).slice(0, 8);
          if (!matches.length) {
            show('<div class="gb-home-search-message">No matching instruments found. Check the NSE directory sync.</div>');
            return;
          }
          // esc() is provided by the existing app and protects the injected labels.
          show(matches.map(i => `<button class="gb-home-search-item" type="button" role="option" data-home-stock="${esc(i.symbol)}"><span class="gb-home-search-monogram">${esc(i.symbol.slice(0, 2))}</span><span class="gb-home-search-name"><strong>${esc(i.symbol)}</strong><small>${esc(i.name || 'NSE-listed equity')}</small></span><span class="gb-home-search-go">View ↗</span></button>`).join(''));
          results.querySelectorAll('[data-home-stock]').forEach(button => {
            button.addEventListener('click', () => openStock(button.dataset.homeStock));
          });
        } catch (error) {
          if (requestId === requestNumber && results.isConnected) show('<div class="gb-home-search-message">Search is unavailable right now. Please try again.</div>');
        }
      }, 230);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') hide();
      if (event.key === 'Enter' && matches.length) { event.preventDefault(); openStock(matches[0].symbol); }
    });
    input.addEventListener('focus', () => { if (input.value.trim().length >= 2) input.dispatchEvent(new Event('input')); });
    document.addEventListener('click', (event) => {
      if (results.isConnected && !event.target.closest('.gb-home-discover')) hide();
    }, { signal: (() => {
      // One delegated cleanup per Home render, avoids accumulating document listeners.
      if (window.gbHomeSearchAbort) window.gbHomeSearchAbort.abort();
      window.gbHomeSearchAbort = new AbortController();
      return window.gbHomeSearchAbort.signal;
    })() });
  };
  const originalHome = gbHome;
  gbHome = async function () {
    await originalHome();
    if (state.page === 'overview') addHomeTop();
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { setDailyQuote(); scheduleQuoteRefresh(); }
  });
})();
