/* GoBull Market Academy — Main UI, Internal Navigation, Playback Engine, Modes, Challenges & Progress */
'use strict';

(function () {
  const acState = {
    subPage: 'overview', // overview | library | indicators | candlesticks | chart-patterns | smart-money | price-action | market-structure | sim
    search: '',
    catFilter: 'ALL',
    diffFilter: 'ALL',
    scenarioId: null,
    timeframe: '5m',
    mode: 'guided', // guided | observation
    showAnnotations: true,
    enabledIndicators: new Set(),
    candles: [],
    indexMap: [],
    indicators: {},
    annotations: [],
    cursor: 1, // number of revealed candles (1..candles.length)
    speed: 1,
    timer: null,
    chart: null,
    progressMap: {}, // scenario_id -> progress row
    progressLoaded: false,
    challengeShownForRun: false,
    challengeAnswered: null,
  };

  const SPEED_MS = { 0.5: 1400, 1: 750, 2: 380, 5: 160, 10: 75 };

  const SUB_TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'library', label: 'Scenario Library' },
    { id: 'indicators', label: 'Indicators', cat: 'Technical Indicators' },
    { id: 'candlesticks', label: 'Candlestick Patterns', cat: 'Candlestick Patterns' },
    { id: 'chart-patterns', label: 'Chart Patterns', cat: 'Chart Patterns' },
    { id: 'smart-money', label: 'Smart Money Concepts', cat: 'Smart Money Concepts' },
    { id: 'price-action', label: 'Price Action', cat: 'Price Action' },
    { id: 'market-structure', label: 'Market Structure', cat: 'Market Structure' },
  ];

  const ALL_INDICATORS = [
    { id: 'RSI', label: 'RSI (14)' },
    { id: 'MACD', label: 'MACD (12,26,9)' },
    { id: 'EMA9', label: 'EMA 9' },
    { id: 'EMA21', label: 'EMA 21' },
    { id: 'EMA50', label: 'EMA 50' },
    { id: 'EMA200', label: 'EMA 200' },
    { id: 'SMA20', label: 'SMA 20' },
    { id: 'SMA50', label: 'SMA 50' },
    { id: 'BB', label: 'Bollinger (20,2)' },
    { id: 'VWAP', label: 'VWAP' },
  ];

  function stopPlayback() {
    if (acState.timer) {
      clearInterval(acState.timer);
      acState.timer = null;
    }
    const btn = $('#ac-play');
    if (btn) btn.innerHTML = '▶ Play';
  }

  function destroyChart() {
    stopPlayback();
    if (acState._fsHandler) {
      document.removeEventListener('fullscreenchange', acState._fsHandler);
      acState._fsHandler = null;
    }
    if (acState._escHandler) {
      document.removeEventListener('keydown', acState._escHandler);
      acState._escHandler = null;
    }
    if (acState.chart) {
      acState.chart.destroy();
      acState.chart = null;
    }
  }

  window.resetAcademyState = function () {
    destroyChart();
    acState.progressMap = {};
    acState.progressLoaded = false;
    acState.scenarioId = null;
    acState.subPage = 'overview';
  };

  async function loadProgress() {
    if (acState.progressLoaded) return;
    try {
      const res = await api('/academy/progress');
      const map = {};
      for (const item of res.items || []) map[item.scenario_id] = item;
      acState.progressMap = map;
      acState.progressLoaded = true;
    } catch {
      acState.progressMap = {};
    }
  }

  async function saveProgress(scenarioId, patch) {
    const prev = acState.progressMap[scenarioId] || {};
    const merged = {
      scenario_id: scenarioId,
      explored: Boolean(patch.explored ?? prev.explored ?? true),
      completed: Boolean(patch.completed ?? prev.completed ?? false),
      last_candle: patch.last_candle ?? prev.last_candle ?? acState.cursor,
      challenge_answered: patch.challenge_answered ?? prev.challenge_answered ?? null,
      mode: patch.mode ?? acState.mode,
    };
    acState.progressMap[scenarioId] = { ...prev, ...merged, explored: merged.explored ? 1 : 0, completed: merged.completed ? 1 : 0 };
    try {
      await post('/academy/progress', merged);
    } catch { /* non-blocking if offline */ }
  }

  function progressStats() {
    const all = window.ACADEMY_REGISTRY.scenarios;
    const total = all.length;
    let explored = 0, completed = 0;
    for (const s of all) {
      const p = acState.progressMap[s.id];
      if (p?.explored) explored++;
      if (p?.completed) completed++;
    }
    const pctDone = total ? Math.round((completed / total) * 100) : 0;
    return { total, explored, completed, pctDone };
  }

  function diffBadge(d) {
    const cls = d === 'Beginner' ? 'buy' : d === 'Advanced' ? 'sell' : 'pending';
    return `<span class="pill ${cls}">${esc(d)}</span>`;
  }

  function navHTML() {
    return `<div class="ac-subnav" role="tablist" aria-label="Market Academy sections">
      ${SUB_TABS.map(t => `<button type="button" class="ac-tab ${acState.subPage === t.id ? 'active' : ''}" data-ac-tab="${t.id}">${esc(t.label)}</button>`).join('')}
    </div>`;
  }

  function bindNav() {
    $$('[data-ac-tab]').forEach(b => {
      b.onclick = () => {
        destroyChart();
        const tab = SUB_TABS.find(t => t.id === b.dataset.acTab);
        acState.subPage = b.dataset.acTab;
        if (tab?.cat) acState.catFilter = tab.cat;
        else if (b.dataset.acTab === 'library') acState.catFilter = 'ALL';
        renderAcademyView();
      };
    });
  }

  function scenarioCardHTML(s) {
    const prog = acState.progressMap[s.id];
    const statusPill = prog?.completed
      ? '<span class="pill filled">✓ Completed</span>'
      : prog?.explored
        ? '<span class="pill pending">Explored</span>'
        : '';
    return `<article class="ac-card" data-launch-scenario="${esc(s.id)}">
      <div class="ac-card-top">
        <span class="badge">${esc(s.category)}</span>
        <div class="ac-card-pills">${statusPill}${diffBadge(s.difficulty)}</div>
      </div>
      <h4>${esc(s.title)}</h4>
      <p>${esc(s.description)}</p>
      <div class="ac-card-meta">
        <span>◴ ${s.estimatedMinutes} min · ${s.dataset.length} bars</span>
        <button type="button" class="link-btn">Simulate →</button>
      </div>
    </article>`;
  }

  function bindScenarioCards() {
    $$('[data-launch-scenario]').forEach(el => {
      el.onclick = () => openScenario(el.dataset.launchScenario);
    });
  }

  function renderOverview() {
    const reg = window.ACADEMY_REGISTRY;
    const stats = progressStats();
    const featured = reg.getFeatured();
    return `
      <section class="ac-hero">
        <div class="ac-hero-copy">
          <div class="eyebrow-line">MARKET ACADEMY · EDUCATIONAL SIMULATION LAB</div>
          <h2>Understand the Market. One Scenario at a Time.</h2>
          <p>Explore realistic market simulations and learn how technical indicators, candlestick patterns, price action and market structures develop.</p>
          <div class="ac-hero-actions">
            <button type="button" class="btn primary" id="ac-explore-all">Browse ${stats.total} Scenarios →</button>
            <button type="button" class="btn secondary" id="ac-continue-btn">${stats.explored ? 'Resume Learning' : 'Start First Simulation'}</button>
          </div>
        </div>
        <div class="ac-progress-box">
          <div class="ac-prog-head"><span>LEARNING PROGRESS</span><strong>${stats.pctDone}%</strong></div>
          <div class="ac-prog-bar"><div class="ac-prog-fill" style="width:${stats.pctDone}%"></div></div>
          <div class="ac-prog-metrics">
            <div><small>Available</small><strong>${stats.total}</strong></div>
            <div><small>Explored</small><strong>${stats.explored}</strong></div>
            <div><small>Completed</small><strong>${stats.completed}</strong></div>
          </div>
        </div>
      </section>

      <div class="section-label">LEARNING CATEGORIES</div>
      <div class="ac-cat-grid">
        ${reg.CATEGORIES.map(c => {
          const count = reg.getByCategory(c.id).length;
          return `<article class="ac-cat-card">
            <div class="ac-cat-icon">${c.icon}</div>
            <div>
              <h3>${esc(c.title)}</h3>
              <p>${esc(c.desc)}</p>
              <div class="ac-cat-foot">
                <span class="muted">${count} scenarios</span>
                <button type="button" class="link-btn" data-ac-tab="${c.pageKey}">Explore →</button>
              </div>
            </div>
          </article>`;
        }).join('')}
      </div>

      <div class="section-label">FEATURED SCENARIOS</div>
      <div class="ac-scenario-grid">
        ${featured.map(scenarioCardHTML).join('')}
      </div>
    `;
  }

  function renderLibrary(lockedCat = null) {
    const reg = window.ACADEMY_REGISTRY;
    const cat = lockedCat || acState.catFilter;
    const list = reg.search(acState.search, cat, acState.diffFilter);
    return `
      <section class="panel mb16">
        <div class="panel-body ac-filter-bar">
          <input class="search-input" id="ac-search" placeholder="Search scenarios (e.g. RSI, Engulfing, FVG, Head & Shoulders)..." value="${esc(acState.search)}">
          ${lockedCat ? '' : `<select class="select-sm" id="ac-cat-filter">
            <option value="ALL" ${cat === 'ALL' ? 'selected' : ''}>All Categories</option>
            ${reg.CATEGORIES.map(c => `<option value="${esc(c.id)}" ${cat === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}
          </select>`}
          <select class="select-sm" id="ac-diff-filter">
            <option value="ALL" ${acState.diffFilter === 'ALL' ? 'selected' : ''}>All Difficulties</option>
            <option value="Beginner" ${acState.diffFilter === 'Beginner' ? 'selected' : ''}>Beginner</option>
            <option value="Intermediate" ${acState.diffFilter === 'Intermediate' ? 'selected' : ''}>Intermediate</option>
            <option value="Advanced" ${acState.diffFilter === 'Advanced' ? 'selected' : ''}>Advanced</option>
          </select>
          <span class="muted small">${list.length} scenarios</span>
        </div>
      </section>
      <div class="ac-scenario-grid" id="ac-library-grid">
        ${list.length ? list.map(scenarioCardHTML).join('') : empty('No matching scenarios', 'Try clearing your search or difficulty filter.')}
      </div>
    `;
  }

  function mapAnnotationForTimeframe(ann, indexMap) {
    if (!indexMap || !indexMap.length) return ann;
    const mapIdx = (origIdx) => {
      if (origIdx == null) return origIdx;
      let best = 0;
      for (let i = 0; i < indexMap.length; i++) {
        if (indexMap[i] <= origIdx) best = i;
      }
      return best;
    };
    return {
      ...ann,
      revealAt: mapIdx(ann.revealAt ?? 0),
      index: mapIdx(ann.index),
      x1: mapIdx(ann.x1),
      x2: mapIdx(ann.x2),
      fromIdx: mapIdx(ann.fromIdx),
      toIdx: mapIdx(ann.toIdx),
    };
  }

  function applyTimeframe(tf, resetCursor = false) {
    const s = window.ACADEMY_REGISTRY.getById(acState.scenarioId);
    if (!s) return;
    acState.timeframe = tf;
    const { candles, indexMap } = window.AcademyEngine.getTimeframeDataset(s.dataset, s.baseTimeframe || '5m', tf);
    acState.candles = candles;
    acState.indexMap = indexMap;
    acState.indicators = window.AcademyEngine.computeIndicators(candles);
    acState.annotations = (s.annotations || []).map(a => mapAnnotationForTimeframe(a, indexMap));

    if (resetCursor) {
      const ratio = (s.initialVisible || 20) / Math.max(1, s.dataset.length);
      acState.cursor = Math.max(4, Math.min(candles.length, Math.round(candles.length * ratio)));
      acState.challengeShownForRun = false;
      acState.challengeAnswered = null;
    } else {
      acState.cursor = Math.max(1, Math.min(candles.length, acState.cursor));
    }

    if (acState.chart) {
      acState.chart.setDataset(acState.candles, acState.indicators, acState.annotations);
      acState.chart.setState({
        visibleCount: acState.cursor,
        enabledIndicators: acState.enabledIndicators,
        showAnnotations: acState.mode === 'guided' ? acState.showAnnotations : false,
      });
    }
  }

  function openScenario(id) {
    const s = window.ACADEMY_REGISTRY.getById(id);
    if (!s) return;
    destroyChart();
    acState.scenarioId = id;
    acState.subPage = 'sim';
    acState.timeframe = s.baseTimeframe || '5m';
    acState.mode = 'guided';
    acState.showAnnotations = true;
    acState.enabledIndicators = new Set(s.indicators || []);
    acState.speed = 1;
    applyTimeframe(acState.timeframe, true);
    saveProgress(id, { explored: true, last_candle: acState.cursor, mode: acState.mode });
    renderAcademyView();
  }

  function currentBaseIndex() {
    if (!acState.indexMap.length) return acState.cursor - 1;
    return acState.indexMap[Math.min(acState.cursor - 1, acState.indexMap.length - 1)] ?? (acState.cursor - 1);
  }

  function updateGuidanceUI() {
    const s = window.ACADEMY_REGISTRY.getById(acState.scenarioId);
    if (!s) return;
    const slider = $('#ac-slider');
    const posLabel = $('#ac-pos');
    if (slider) {
      slider.max = String(acState.candles.length);
      slider.value = String(acState.cursor);
    }
    if (posLabel) posLabel.textContent = `Candle ${acState.cursor} / ${acState.candles.length}`;

    // Disable prev/next appropriately
    const prevBtn = $('#ac-prev'), nextBtn = $('#ac-next'), playBtn = $('#ac-play');
    if (prevBtn) prevBtn.disabled = acState.cursor <= 1;
    if (nextBtn) nextBtn.disabled = acState.cursor >= acState.candles.length;
    if (playBtn) playBtn.disabled = acState.cursor >= acState.candles.length;

    // Update hover bar with latest revealed candle if not actively hovering
    updateOHLCBar(acState.candles[acState.cursor - 1], acState.cursor - 1);

    // Update current development milestone
    const baseIdx = currentBaseIndex();
    const devBox = $('#ac-dev-list');
    if (devBox) {
      const reached = (s.milestones || []).filter(m => m.candleIndex <= baseIdx);
      if (acState.mode === 'observation') {
        devBox.innerHTML = `<div class="ac-obs-note">Observation Mode active: Automatic explanations and annotations are hidden so you can inspect price action independently.</div>`;
      } else if (!reached.length) {
        devBox.innerHTML = `<div class="ac-milestone active"><strong>Initial Setup</strong><p>${esc(s.initialConditions)}</p></div>`;
      } else {
        devBox.innerHTML = reached.slice().reverse().map((m, idx) =>
          `<div class="ac-milestone ${idx === 0 ? 'active' : ''}"><strong>${esc(m.title)}</strong><p>${esc(m.text)}</p></div>`
        ).join('');
      }
    }

    // Check Interactive Challenge trigger
    if (
      s.challenge &&
      acState.mode === 'guided' &&
      !acState.challengeShownForRun &&
      baseIdx >= s.challenge.pauseAt &&
      acState.cursor < acState.candles.length
    ) {
      acState.challengeShownForRun = true;
      stopPlayback();
      renderChallengeCard(s.challenge);
    }

    // Check Scenario Completion
    const compBox = $('#ac-completion');
    if (compBox) {
      if (acState.cursor >= acState.candles.length) {
        stopPlayback();
        compBox.classList.remove('hidden');
        saveProgress(s.id, { explored: true, completed: true, last_candle: acState.candles.length, mode: acState.mode });
      } else {
        compBox.classList.add('hidden');
      }
    }
  }

  function updateOHLCBar(candle, idx) {
    const bar = $('#ac-ohlc-bar');
    if (!bar || !candle) return;
    const s = window.ACADEMY_REGISTRY.getById(acState.scenarioId);
    const ind = acState.indicators;
    const IND_COLORS = {
      EMA9: '#26d7aa', EMA21: '#f6c77c', EMA50: '#5b8cff', EMA200: '#d69eff',
      SMA20: '#4fc3f7', SMA50: '#ff8a65', BB: '#5b8cff', VWAP: '#ffd54f',
      RSI: '#8ba9ff', MACD: '#26d7aa',
    };
    const vals = [];
    for (const key of acState.enabledIndicators) {
      const col = IND_COLORS[key] || '#3ce1bd';
      if (key === 'RSI') {
        const v = ind.RSI?.[idx];
        vals.push(`<span class="ac-ind-pill"><i style="background:${col}"></i>RSI(14) <b>${v == null ? 'Warming up' : v.toFixed(1)}</b></span>`);
      } else if (key === 'MACD') {
        const v = ind.MACD?.macd?.[idx];
        vals.push(`<span class="ac-ind-pill"><i style="background:${col}"></i>MACD <b>${v == null ? 'Warming up' : v.toFixed(2)}</b></span>`);
      } else if (key === 'BB') {
        const u = ind.BB?.upper?.[idx], l = ind.BB?.lower?.[idx];
        vals.push(`<span class="ac-ind-pill"><i style="background:${col}"></i>BB <b>${u == null ? 'Warming up' : `${l.toFixed(1)}–${u.toFixed(1)}`}</b></span>`);
      } else {
        const v = ind[key]?.[idx];
        vals.push(`<span class="ac-ind-pill"><i style="background:${col}"></i>${key} <b>${v == null ? 'Warming up' : v.toFixed(2)}</b></span>`);
      }
    }
    const chg = candle.close - candle.open;
    const chgPct = candle.open ? (chg / candle.open) * 100 : 0;
    const cls = chg >= 0 ? 'positive' : 'negative';
    bar.innerHTML = `
      <span class="ac-hud-sym">${esc(s?.title || 'SIM')} · ${esc(acState.timeframe.toUpperCase())}</span>
      <span class="ac-hud-ohlc">
        <span>O <b class="${cls}">${candle.open.toFixed(2)}</b></span>
        <span>H <b class="${cls}">${candle.high.toFixed(2)}</b></span>
        <span>L <b class="${cls}">${candle.low.toFixed(2)}</b></span>
        <span>C <b class="${cls}">${candle.close.toFixed(2)}</b></span>
        <span class="${cls}">(${chg >= 0 ? '+' : ''}${chgPct.toFixed(2)}%)</span>
        <span>Vol <b>${candle.volume.toLocaleString('en-IN')}</b></span>
      </span>
      ${vals.length ? `<div class="ac-ind-readout">${vals.join('')}</div>` : ''}
    `;
  }

  function renderChallengeCard(ch) {
    const box = $('#ac-challenge-slot');
    if (!box) return;
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="ac-challenge-card">
        <div class="eyebrow-line">INTERACTIVE LEARNING CHALLENGE</div>
        <h4>What do you think happens next?</h4>
        <p>${esc(ch.question)}</p>
        <div class="ac-challenge-opts">
          ${ch.options.map((opt, i) => `<button type="button" class="btn secondary ac-ch-opt" data-ch-idx="${i}">${i + 1}. ${esc(opt)}</button>`).join('')}
        </div>
        <div id="ac-challenge-feedback" class="hidden"></div>
        <div class="ac-challenge-foot">
          <button type="button" class="link-btn" id="ac-ch-skip">Skip &amp; Continue →</button>
        </div>
      </div>
    `;
    $$('[data-ch-idx]').forEach(btn => {
      btn.onclick = () => {
        const chosen = Number(btn.dataset.chIdx);
        const correct = chosen === ch.correctIndex;
        const s = window.ACADEMY_REGISTRY.getById(acState.scenarioId);
        if (s) saveProgress(s.id, { challenge_answered: ch.options[chosen] });
        const fb = $('#ac-challenge-feedback');
        fb.classList.remove('hidden');
        fb.innerHTML = `
          <div class="block-note mt16">
            <strong>${correct ? '✓ Great observation!' : 'Not quite — here is what unfolded:'}</strong>
            <p style="margin:6px 0">${esc(ch.revealExplanation)}</p>
            <p class="small muted" style="margin:0">${esc(ch.alternativesExplanation)}</p>
          </div>
          <button type="button" class="btn primary mt16" id="ac-ch-resume">▶ Reveal Next Candles</button>
        `;
        $$('[data-ch-idx]').forEach(b => { b.disabled = true; });
        $('#ac-ch-resume').onclick = () => {
          box.classList.add('hidden');
          startPlayback();
        };
      };
    });
    $('#ac-ch-skip').onclick = () => {
      box.classList.add('hidden');
      startPlayback();
    };
  }

  function stepCandle(delta) {
    const next = Math.max(1, Math.min(acState.candles.length, acState.cursor + delta));
    if (next === acState.cursor) return;
    acState.cursor = next;
    if (acState.chart) acState.chart.setState({ visibleCount: acState.cursor });
    updateGuidanceUI();
  }

  function startPlayback() {
    if (acState.timer) return; // prevent duplicate intervals
    if (acState.cursor >= acState.candles.length) return;
    const ms = SPEED_MS[acState.speed] || 750;
    acState.timer = setInterval(() => {
      if (acState.cursor >= acState.candles.length) {
        stopPlayback();
        updateGuidanceUI();
        return;
      }
      stepCandle(1);
    }, ms);
    const btn = $('#ac-play');
    if (btn) btn.innerHTML = 'Ⅱ Pause';
  }

  function renderSimulation() {
    const s = window.ACADEMY_REGISTRY.getById(acState.scenarioId);
    if (!s) return renderOverview();
    const isGuided = acState.mode === 'guided';
    return `
      <div class="ac-sim-topbar">
        <div class="ac-sim-title">
          <button type="button" class="btn btn-sm secondary" id="ac-back-lib">← Library</button>
          <div>
            <div class="ac-sim-badges">
              <span class="badge">${esc(s.category)}</span>
              ${diffBadge(s.difficulty)}
              <span class="muted small">◴ ${s.estimatedMinutes} min</span>
            </div>
            <h2>${esc(s.title)}</h2>
          </div>
        </div>
        <div class="ac-sim-controls">
          <div class="ac-mode-toggle" role="group" aria-label="Learning mode">
            <button type="button" class="ac-mode-btn ${isGuided ? 'active' : ''}" data-ac-mode="guided">Guided Learning</button>
            <button type="button" class="ac-mode-btn ${!isGuided ? 'active' : ''}" data-ac-mode="observation">Observation</button>
          </div>
          <button type="button" class="btn btn-sm ${acState.showAnnotations && isGuided ? 'primary' : 'secondary'}" id="ac-toggle-ann">${acState.showAnnotations ? 'Annotations: ON' : 'Annotations: OFF'}</button>
        </div>
      </div>

      <div class="ac-terminal-grid">
        <div class="ac-chart-col">
          <section class="panel ac-chart-panel" id="ac-sim-stage">
            <div class="ac-tv-toolbar">
              <div class="ac-tf-pills" role="group" aria-label="Timeframe">
                ${window.AcademyEngine.TIMEFRAMES.map(tf => `<button type="button" class="ac-tf-btn ${tf.id === acState.timeframe ? 'active' : ''}" data-ac-tf="${tf.id}">${tf.label}</button>`).join('')}
              </div>
              <div class="ac-tv-tools">
                <button type="button" class="btn btn-sm secondary" id="ac-zoom-in" title="Zoom in">+</button>
                <button type="button" class="btn btn-sm secondary" id="ac-zoom-out" title="Zoom out">−</button>
                <button type="button" class="btn btn-sm secondary" id="ac-zoom-reset" title="Reset view">Fit</button>
                <button type="button" class="btn btn-sm primary" id="ac-fullscreen" title="Full Screen Preview">⛶ Full Screen</button>
              </div>
            </div>
            <div class="ac-canvas-wrap">
              <div class="ac-ohlc-bar" id="ac-ohlc-bar"></div>
              <canvas id="ac-canvas"></canvas>
            </div>

            <div class="ac-playback-bar">
              <div class="ac-pb-buttons">
                <button type="button" class="btn btn-sm primary" id="ac-play">▶ Play</button>
                <button type="button" class="btn btn-sm secondary" id="ac-restart">↺ Restart</button>
                <button type="button" class="btn btn-sm secondary" id="ac-prev">◀ Prev</button>
                <button type="button" class="btn btn-sm secondary" id="ac-next">Next ▶</button>
                <label class="inline-select">Speed
                  <select id="ac-speed" class="select-sm">
                    ${[0.5, 1, 2, 5, 10].map(sp => `<option value="${sp}" ${sp === acState.speed ? 'selected' : ''}>${sp}x</option>`).join('')}
                  </select>
                </label>
              </div>
              <div class="ac-pb-slider">
                <input type="range" id="ac-slider" min="1" max="${acState.candles.length}" value="${acState.cursor}">
                <span id="ac-pos" class="mono small">Candle ${acState.cursor} / ${acState.candles.length}</span>
              </div>
            </div>

            <div class="ac-indicator-bar">
              <span class="eyebrow">INDICATORS:</span>
              <div class="ac-ind-chips">
                ${ALL_INDICATORS.map(ind => `<button type="button" class="ac-ind-chip ${acState.enabledIndicators.has(ind.id) ? 'active' : ''}" data-ac-ind="${ind.id}">${esc(ind.label)}</button>`).join('')}
              </div>
            </div>
          </section>

          <div id="ac-challenge-slot" class="hidden mt16"></div>

          <section id="ac-completion" class="panel ac-completion mt16 hidden">
            <div class="panel-head">
              <div><h3>✓ Scenario Completed: ${esc(s.title)}</h3><p>Concept demonstrated: ${esc(s.expectedOutcome)}</p></div>
              <span class="pill filled">COMPLETED</span>
            </div>
            <div class="panel-body">
              <p class="small"><strong>Key formations observed:</strong> ${(s.milestones || []).map(m => esc(m.title)).join(' → ') || esc(s.title)}</p>
              <div class="ac-comp-actions">
                <button type="button" class="btn primary" id="ac-comp-replay">↺ Replay Scenario</button>
                <button type="button" class="btn secondary" id="ac-comp-next">Explore Another Scenario →</button>
              </div>
            </div>
          </section>
        </div>

        <aside class="ac-guide-col">
          <section class="panel ac-guide-panel">
            <div class="panel-head">
              <div>
                <h3>${isGuided ? 'Guided Explanation' : 'Observation Mode'}</h3>
                <p>${isGuided ? 'Updates with each simulation milestone' : 'Independent chart inspection'}</p>
              </div>
            </div>
            <div class="panel-body ac-guide-body">
              <div class="ac-guide-sec">
                <h4>A. Concept Explanation</h4>
                <p>${esc(s.conceptExplanation)}</p>
              </div>
              ${isGuided ? `
                <div class="ac-guide-sec">
                  <h4>B. What to Observe</h4>
                  <p>${esc(s.whatToObserve)}</p>
                </div>
                <div class="ac-guide-sec">
                  <h4>C. Current Market Development</h4>
                  <div id="ac-dev-list"></div>
                </div>
              ` : `
                <div class="ac-guide-sec">
                  <h4>C. Current Market Development</h4>
                  <div id="ac-dev-list"></div>
                </div>
              `}
              <div class="ac-guide-sec">
                <h4>D. Key Learning Points</h4>
                <ul class="ac-kp-list">${(s.learningPoints || []).map(p => `<li>${esc(p)}</li>`).join('')}</ul>
              </div>
              <div class="tagline">ⓘ <strong>Educational Disclaimer:</strong> Simulated OHLCV dataset for educational demonstration only. Demonstrated formations do not guarantee future market movements.</div>
            </div>
          </section>
        </aside>
      </div>
    `;
  }

  function bindSimulation() {
    const canvas = $('#ac-canvas');
    if (!canvas) return;
    acState.chart = new window.AcademyChart(canvas, {
      onHover: (candle, idx) => {
        if (candle) updateOHLCBar(candle, idx);
        else updateOHLCBar(acState.candles[acState.cursor - 1], acState.cursor - 1);
      },
    });
    acState.chart.setDataset(acState.candles, acState.indicators, acState.annotations);
    acState.chart.setState({
      visibleCount: acState.cursor,
      enabledIndicators: acState.enabledIndicators,
      showAnnotations: acState.mode === 'guided' ? acState.showAnnotations : false,
    });

    $('#ac-back-lib').onclick = () => { destroyChart(); acState.subPage = 'library'; renderAcademyView(); };
    $('#ac-play').onclick = () => { if (acState.timer) stopPlayback(); else startPlayback(); };
    $('#ac-restart').onclick = () => {
      stopPlayback();
      const s = window.ACADEMY_REGISTRY.getById(acState.scenarioId);
      const ratio = (s?.initialVisible || 20) / Math.max(1, s?.dataset.length || 60);
      acState.cursor = Math.max(4, Math.round(acState.candles.length * ratio));
      acState.challengeShownForRun = false;
      const chSlot = $('#ac-challenge-slot'); if (chSlot) chSlot.classList.add('hidden');
      acState.chart.setState({ visibleCount: acState.cursor });
      updateGuidanceUI();
    };
    $('#ac-prev').onclick = () => { stopPlayback(); stepCandle(-1); };
    $('#ac-next').onclick = () => { stopPlayback(); stepCandle(1); };
    $('#ac-speed').onchange = (e) => {
      acState.speed = Number(e.target.value);
      if (acState.timer) {
        stopPlayback();
        startPlayback();
      }
    };
    $('#ac-slider').oninput = (e) => {
      stopPlayback();
      acState.cursor = Number(e.target.value);
      acState.chart.setState({ visibleCount: acState.cursor });
      updateGuidanceUI();
    };
    $$('[data-ac-tf]').forEach(b => {
      b.onclick = () => {
        stopPlayback();
        $$('[data-ac-tf]').forEach(x => x.classList.toggle('active', x === b));
        applyTimeframe(b.dataset.acTf, false);
        updateGuidanceUI();
      };
    });
    const stage = $('#ac-sim-stage');
    const fsBtn = $('#ac-fullscreen');
    const syncFsLabel = () => {
      const active = document.fullscreenElement === stage || stage?.classList.contains('ac-fullscreen-active');
      if (fsBtn) fsBtn.textContent = active ? '✕ Exit Full Screen' : '⛶ Full Screen';
      if (acState.chart) acState.chart.scheduleDraw();
    };
    if (fsBtn && stage) {
      fsBtn.onclick = async () => {
        const isFs = document.fullscreenElement === stage || stage.classList.contains('ac-fullscreen-active');
        if (!isFs) {
          stage.classList.add('ac-fullscreen-active');
          if (stage.requestFullscreen) {
            try { await stage.requestFullscreen(); } catch { /* CSS fullscreen active */ }
          }
        } else {
          stage.classList.remove('ac-fullscreen-active');
          if (document.fullscreenElement && document.exitFullscreen) {
            try { await document.exitFullscreen(); } catch { }
          }
        }
        syncFsLabel();
      };
      acState._fsHandler = () => {
        if (!document.fullscreenElement) stage.classList.remove('ac-fullscreen-active');
        syncFsLabel();
      };
      acState._escHandler = (e) => {
        if (e.key === 'Escape' && stage.classList.contains('ac-fullscreen-active')) {
          stage.classList.remove('ac-fullscreen-active');
          syncFsLabel();
        }
      };
      document.addEventListener('fullscreenchange', acState._fsHandler);
      document.addEventListener('keydown', acState._escHandler);
    }
    $('#ac-toggle-ann').onclick = () => {
      acState.showAnnotations = !acState.showAnnotations;
      $('#ac-toggle-ann').textContent = acState.showAnnotations ? 'Annotations: ON' : 'Annotations: OFF';
      $('#ac-toggle-ann').className = `btn btn-sm ${acState.showAnnotations && acState.mode === 'guided' ? 'primary' : 'secondary'}`;
      acState.chart.setState({ showAnnotations: acState.mode === 'guided' ? acState.showAnnotations : false });
    };
    $$('[data-ac-mode]').forEach(b => {
      b.onclick = () => {
        acState.mode = b.dataset.acMode;
        if (acState.mode === 'observation') acState.showAnnotations = false;
        else acState.showAnnotations = true;
        saveProgress(acState.scenarioId, { mode: acState.mode });
        destroyChart();
        renderAcademyView();
      };
    });
    $$('[data-ac-ind]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.acInd;
        if (acState.enabledIndicators.has(id)) acState.enabledIndicators.delete(id);
        else acState.enabledIndicators.add(id);
        b.classList.toggle('active', acState.enabledIndicators.has(id));
        acState.chart.setState({ enabledIndicators: acState.enabledIndicators });
        updateOHLCBar(acState.candles[acState.cursor - 1], acState.cursor - 1);
      };
    });
    $('#ac-zoom-in').onclick = () => acState.chart.zoomIn();
    $('#ac-zoom-out').onclick = () => acState.chart.zoomOut();
    $('#ac-zoom-reset').onclick = () => acState.chart.resetView();

    const repBtn = $('#ac-comp-replay');
    if (repBtn) repBtn.onclick = () => $('#ac-restart').click();
    const nextBtn = $('#ac-comp-next');
    if (nextBtn) nextBtn.onclick = () => { destroyChart(); acState.subPage = 'library'; renderAcademyView(); };

    updateGuidanceUI();
  }

  function renderAcademyView() {
    let bodyHTML = '';
    const tabMeta = SUB_TABS.find(t => t.id === acState.subPage);
    if (acState.subPage === 'sim') {
      bodyHTML = renderSimulation();
    } else if (acState.subPage === 'overview') {
      bodyHTML = renderOverview();
    } else {
      bodyHTML = renderLibrary(tabMeta?.cat || null);
    }

    $('#content').innerHTML =
      pageHeader('Market Academy', 'Learn the market through interactive simulations.', '<span class="badge">SIMULATED EDUCATIONAL TERMINAL</span>') +
      navHTML() +
      bodyHTML;

    bindNav();

    if (acState.subPage === 'sim') {
      bindSimulation();
    } else if (acState.subPage === 'overview') {
      const expBtn = $('#ac-explore-all');
      if (expBtn) expBtn.onclick = () => { acState.subPage = 'library'; acState.catFilter = 'ALL'; renderAcademyView(); };
      const contBtn = $('#ac-continue-btn');
      if (contBtn) contBtn.onclick = () => {
        const firstFeat = window.ACADEMY_REGISTRY.getFeatured()[0] || window.ACADEMY_REGISTRY.scenarios[0];
        if (firstFeat) openScenario(firstFeat.id);
      };
      bindScenarioCards();
    } else {
      const sIn = $('#ac-search');
      if (sIn) sIn.oninput = (e) => {
        acState.search = e.target.value;
        const cat = tabMeta?.cat || acState.catFilter;
        const list = window.ACADEMY_REGISTRY.search(acState.search, cat, acState.diffFilter);
        const grid = $('#ac-library-grid');
        if (grid) {
          grid.innerHTML = list.length ? list.map(scenarioCardHTML).join('') : empty('No matching scenarios', 'Try another keyword.');
          bindScenarioCards();
        }
      };
      const catSel = $('#ac-cat-filter');
      if (catSel) catSel.onchange = (e) => { acState.catFilter = e.target.value; renderAcademyView(); };
      const diffSel = $('#ac-diff-filter');
      if (diffSel) diffSel.onchange = (e) => { acState.diffFilter = e.target.value; renderAcademyView(); };
      bindScenarioCards();
    }
  }

  let _academyLoadPromise = null;
  function _loadStyle(href) {
    if (document.querySelector(`link[href="${href}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
  }
  function _loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.body.appendChild(s);
    });
  }
  async function ensureAcademyAssets() {
    if (window.ACADEMY_REGISTRY && window.AcademyChart) return;
    if (_academyLoadPromise) return _academyLoadPromise;
    _academyLoadPromise = (async () => {
      _loadStyle('/static/academy.css');
      await _loadScript('/static/academy-engine.js');
      await _loadScript('/static/academy-scenarios-1.js');
      await _loadScript('/static/academy-scenarios-2.js');
      await _loadScript('/static/academy-chart.js');
    })();
    try { await _academyLoadPromise; } catch (e) { _academyLoadPromise = null; throw e; }
  }

  window.renderAcademy = async function () {
    await ensureAcademyAssets();
    await loadProgress();
    renderAcademyView();
  };

  window.destroyAcademy = destroyChart;

  // Hook into GoBull's renderPage chain cleanly without modifying paper trading pages
  const prevRenderAcademy = window.renderPage;
  window.renderPage = async function () {
    if (state.page === 'academy') return window.renderAcademy();
    destroyChart();
    return prevRenderAcademy();
  };
})();
