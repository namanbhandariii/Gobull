/* GoBull Market Academy — Predefined Scenarios Part 2 & Central Registry:
 * Category D: Smart Money Concepts (14)
 * Category E: Price Action (13)
 * Category F: Market Structure (8)
 */
'use strict';

window.AcademyScenariosPart2 = (function () {
  const E = window.AcademyEngine;

  function makeScenario(cfg) {
    const dataset = E.buildScenarioCandles({
      id: cfg.id,
      basePrice: cfg.basePrice || 1000,
      stepSec: cfg.stepSec || 300,
      baseVolume: cfg.baseVolume || 44000,
      phases: cfg.phases,
      candlePatches: cfg.candlePatches || {},
    });
    const annotations = typeof cfg.buildAnnotations === 'function' ? cfg.buildAnnotations(dataset) : (cfg.annotations || []);
    return {
      id: cfg.id,
      title: cfg.title,
      category: cfg.category,
      difficulty: cfg.difficulty,
      estimatedMinutes: cfg.estimatedMinutes || 6,
      featured: Boolean(cfg.featured),
      baseTimeframe: cfg.baseTimeframe || '5m',
      description: cfg.description,
      objectives: cfg.objectives,
      initialConditions: cfg.initialConditions,
      conceptExplanation: cfg.conceptExplanation,
      whatToObserve: cfg.whatToObserve,
      indicators: cfg.indicators || [],
      initialVisible: cfg.initialVisible || Math.min(24, Math.floor(dataset.length * 0.35)),
      dataset,
      annotations,
      milestones: cfg.milestones || [],
      learningPoints: cfg.learningPoints || [],
      expectedOutcome: cfg.expectedOutcome,
      challenge: cfg.challenge || null,
    };
  }

  function swingHigh(ds, from, to) {
    let bestI = from, best = -Infinity;
    for (let i = Math.max(0, from); i <= Math.min(ds.length - 1, to); i++) {
      if (ds[i].high > best) { best = ds[i].high; bestI = i; }
    }
    return { index: bestI, price: best };
  }

  function swingLow(ds, from, to) {
    let bestI = from, best = Infinity;
    for (let i = Math.max(0, from); i <= Math.min(ds.length - 1, to); i++) {
      if (ds[i].low < best) { best = ds[i].low; bestI = i; }
    }
    return { index: bestI, price: best };
  }

  // ==================== CATEGORY D: SMART MONEY CONCEPTS (14) ====================
  const smc = [
    makeScenario({
      id: 'smc-bullish-fvg',
      title: 'Bullish Fair Value Gap',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      featured: true,
      basePrice: 1000,
      indicators: [],
      initialVisible: 20,
      description: 'See how a rapid 3-candle displacement creates an unfilled Bullish Fair Value Gap (imbalance zone).',
      objectives: ['Identify the 3-candle FVG gap between Candle 1 High and Candle 3 Low', 'Understand price inefficiency / imbalance'],
      initialConditions: 'Market consolidates quietly before sudden aggressive buying.',
      conceptExplanation: 'A Bullish Fair Value Gap (FVG) is a 3-candle price imbalance where Candle 1’s high sits strictly below Candle 3’s low, leaving a middle impulse candle with an unfilled gap.',
      whatToObserve: 'Inspect candles #24, #25, and #26 and the shaded teal FVG rectangle between #24 high and #26 low.',
      phases: [
        { bars: 24, drift: 0.0002, vol: 0.002 },
        { bars: 3, drift: 0, vol: 0.002 },
        { bars: 22, drift: 0.0018, vol: 0.0026, volMult: 1.25 },
      ],
      candlePatches: {
        24: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 4, high: c.open + 6, low: c.open - 3, volume: c.volume }) },
        25: { fn: (c, _, ds) => { const p = ds[24]; return { time: c.time, open: p.close, close: p.close + 28, high: p.close + 30, low: p.close - 1, volume: c.volume * 2.5 }; } },
        26: { fn: (c, _, ds) => { const p = ds[25]; return { time: c.time, open: p.close, close: p.close + 7, high: p.close + 10, low: ds[24].high + 14, volume: c.volume * 1.4 }; } },
      },
      buildAnnotations: (ds) => [
        { type: 'zone', pane: 'price', fromIdx: 24, toIdx: ds.length - 1, fromVal: ds[24].high, toVal: ds[26].low, color: 'rgba(60,225,189,0.18)', label: 'Bullish FVG', revealAt: 26 },
        { type: 'marker', index: 25, price: ds[25].high, position: 'above', color: '#3ce1bd', text: 'Displacement Candle', revealAt: 25 },
      ],
      milestones: [
        { candleIndex: 25, title: 'Aggressive Displacement', text: 'Large bullish candle leaves behind an inefficiency.' },
        { candleIndex: 26, title: 'Fair Value Gap Confirmed', text: 'Candle 3 low stays above Candle 1 high—the shaded imbalance is a Bullish FVG.' },
      ],
      learningPoints: ['FVGs mark rapid one-sided order flow where resting orders were skipped.', 'Price often revisits FVG zones later to rebalance liquidity.'],
      expectedOutcome: 'Spot 3-candle Bullish Fair Value Gaps accurately.',
    }),

    makeScenario({
      id: 'smc-bearish-fvg',
      title: 'Bearish Fair Value Gap',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1240,
      indicators: [],
      initialVisible: 20,
      description: 'Observe a sharp bearish displacement leaving an unfilled Bearish Fair Value Gap between Candle 1 Low and Candle 3 High.',
      objectives: ['Measure Bearish FVG between Candle 1 Low and Candle 3 High', 'Understand supply imbalance'],
      initialConditions: 'Price hovers in a range before sudden institutional selling.',
      conceptExplanation: 'A Bearish Fair Value Gap forms when Candle 1’s low sits strictly above Candle 3’s high, creating an imbalance zone during a sharp drop.',
      whatToObserve: 'Look at the red-shaded imbalance zone created by candles #24–#26.',
      phases: [
        { bars: 24, drift: -0.0002, vol: 0.002 },
        { bars: 3, drift: 0, vol: 0.002 },
        { bars: 22, drift: -0.0018, vol: 0.0026, volMult: 1.25 },
      ],
      candlePatches: {
        24: { fn: (c) => ({ time: c.time, open: c.open, close: c.open - 4, high: c.open + 3, low: c.open - 6, volume: c.volume }) },
        25: { fn: (c, _, ds) => { const p = ds[24]; return { time: c.time, open: p.close, close: p.close - 28, high: p.close + 1, low: p.close - 30, volume: c.volume * 2.5 }; } },
        26: { fn: (c, _, ds) => { const p = ds[25]; return { time: c.time, open: p.close, close: p.close - 7, high: ds[24].low - 14, low: p.close - 10, volume: c.volume * 1.4 }; } },
      },
      buildAnnotations: (ds) => [
        { type: 'zone', pane: 'price', fromIdx: 24, toIdx: ds.length - 1, fromVal: ds[26].high, toVal: ds[24].low, color: 'rgba(252,111,134,0.18)', label: 'Bearish FVG', revealAt: 26 },
      ],
      milestones: [
        { candleIndex: 26, title: 'Bearish FVG Formed', text: 'Gap between Candle 1 low and Candle 3 high marks an overhead supply imbalance.' },
      ],
      learningPoints: ['Bearish FVGs often act as resistance when price retraces upward.', 'Not every FVG holds—always watch reaction inside the zone.'],
      expectedOutcome: 'Identify Bearish Fair Value Gaps on candlestick charts.',
    }),

    makeScenario({
      id: 'smc-fvg-retest',
      title: 'FVG Formation and Retest',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 7,
      basePrice: 1020,
      indicators: [],
      initialVisible: 22,
      description: 'Watch a Bullish FVG form, then see price retrace cleanly into the gap and launch higher.',
      objectives: ['Track FVG creation', 'Observe controlled pullback into the FVG', 'Spot continuation reaction out of the zone'],
      initialConditions: 'Accumulation range transitions into a displacement rally.',
      conceptExplanation: 'After creating a Bullish FVG, price frequently pulls back to "rebalance" the inefficiency before continuing in the direction of the displacement.',
      whatToObserve: 'Watch candles pull back into the shaded FVG zone around bar 36 and bounce strongly.',
      phases: [
        { bars: 22, drift: 0.0002, vol: 0.002 },
        { bars: 3, drift: 0, vol: 0.002 },
        { bars: 6, drift: 0.002, vol: 0.002 },
        { bars: 9, drift: -0.0038, vol: 0.0022, volMult: 0.8 },
        { bars: 18, drift: 0.0044, vol: 0.0028, volMult: 1.5 },
      ],
      candlePatches: {
        22: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 4, high: c.open + 6, low: c.open - 3, volume: c.volume }) },
        23: { fn: (c, _, ds) => { const p = ds[22]; return { time: c.time, open: p.close, close: p.close + 26, high: p.close + 28, low: p.close - 1, volume: c.volume * 2.4 }; } },
        24: { fn: (c, _, ds) => { const p = ds[23]; return { time: c.time, open: p.close, close: p.close + 6, high: p.close + 9, low: ds[22].high + 13, volume: c.volume * 1.3 }; } },
      },
      buildAnnotations: (ds) => [
        { type: 'zone', pane: 'price', fromIdx: 22, toIdx: ds.length - 1, fromVal: ds[22].high, toVal: ds[24].low, color: 'rgba(60,225,189,0.18)', label: 'Bullish FVG Zone', revealAt: 24 },
        { type: 'marker', index: 39, price: ds[39].low, position: 'below', color: '#38d9ad', text: 'FVG Retest Reaction', revealAt: 40 },
      ],
      milestones: [
        { candleIndex: 24, title: 'FVG Created', text: 'Strong upward displacement leaves a clear Fair Value Gap.' },
        { candleIndex: 38, title: 'Retrace Into FVG', text: 'Price returns into the FVG on lighter volume to rebalance orders.' },
        { candleIndex: 44, title: 'Expansion Out of FVG', text: 'Buyers step in inside the zone and drive a new high.' },
      ],
      learningPoints: ['Light-volume pullbacks into an FVG are classic continuation setups.', 'A full candle close completely through an FVG invalidates it.'],
      expectedOutcome: 'Understand FVG creation, mitigation/retest, and continuation.',
      challenge: {
        pauseAt: 38,
        question: 'Price has just retraced into the highlighted Bullish FVG on declining volume. What is expected next?',
        options: [
          'Buyers react at the FVG and push price higher',
          'Chart freezes permanently',
          'FVG turns into a Moving Average',
          'Price teleports back to bar 1',
        ],
        correctIndex: 0,
        revealExplanation: 'Resting demand inside the FVG absorbed the pullback and launched the next bullish leg.',
        alternativesExplanation: 'In real markets, an FVG can occasionally fail if higher-timeframe supply overwhelms the zone.',
      },
    }),

    makeScenario({
      id: 'smc-bullish-ob',
      title: 'Bullish Order Block',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1120,
      indicators: [],
      initialVisible: 20,
      description: 'Identify the last bearish candle before a strong bullish displacement (Bullish Order Block) and watch price mitigate it.',
      objectives: ['Locate the last down-close candle before impulsive rally', 'Watch mitigation bounce from the Order Block'],
      initialConditions: 'Price dips into a bearish candle right before an aggressive upward break.',
      conceptExplanation: 'A Bullish Order Block (OB) is the last bearish candle prior to a strong upward displacement that breaks structure. It marks where institutional buy orders were filled.',
      whatToObserve: 'Look at the highlighted red candle #23, the impulsive rally, and the return to that box around bar 39.',
      phases: [
        { bars: 22, drift: -0.001, vol: 0.0022 },
        { bars: 2, drift: 0, vol: 0.002 },
        { bars: 10, drift: 0.0042, vol: 0.0028, volMult: 1.5 },
        { bars: 9, drift: -0.0045, vol: 0.0024, volMult: 0.85 },
        { bars: 18, drift: 0.0042, vol: 0.0028, volMult: 1.4 },
      ],
      candlePatches: {
        22: { fn: (c) => ({ time: c.time, open: c.open, close: c.open - 10, high: c.open + 2, low: c.open - 12, volume: c.volume * 1.4 }) },
        23: { fn: (c, _, ds) => { const p = ds[22]; return { time: c.time, open: p.close, close: p.open + 14, high: p.open + 16, low: p.close - 1, volume: c.volume * 2.2 }; } },
      },
      buildAnnotations: (ds) => [
        { type: 'zone', pane: 'price', fromIdx: 22, toIdx: ds.length - 1, fromVal: ds[22].low, toVal: ds[22].high, color: 'rgba(139,169,255,0.2)', label: 'Bullish Order Block', revealAt: 26 },
        { type: 'marker', index: 42, price: ds[42].low, position: 'below', color: '#38d9ad', text: 'OB Mitigation Bounce', revealAt: 43 },
      ],
      milestones: [
        { candleIndex: 24, title: 'Order Block Established', text: 'Candle #23 (red) preceded an aggressive displacement higher.' },
        { candleIndex: 42, title: 'OB Mitigation', text: 'Price returns to the Order Block zone and finds strong demand.' },
      ],
      learningPoints: ['Valid Order Blocks must cause a strong displacement / structure break.', 'Waiting for price to return to the OB improves risk-to-reward.'],
      expectedOutcome: 'Locate and track Bullish Order Block mitigations.',
    }),

    makeScenario({
      id: 'smc-bearish-ob',
      title: 'Bearish Order Block',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1200,
      indicators: [],
      initialVisible: 20,
      description: 'Spot the last bullish candle before a sharp bearish break and see price reject upon returning to it.',
      objectives: ['Locate the last up-close candle before bearish displacement', 'Watch supply reaction on retest'],
      initialConditions: 'An up-candle forms just before sellers aggressively break support.',
      conceptExplanation: 'A Bearish Order Block is the last bullish candle before a strong downward move that breaks structure. Returning to this zone often triggers fresh selling.',
      whatToObserve: 'Track the highlighted zone from candle #23 and the rejection around bar 42.',
      phases: [
        { bars: 22, drift: 0.001, vol: 0.0022 },
        { bars: 2, drift: 0, vol: 0.002 },
        { bars: 10, drift: -0.0042, vol: 0.0028, volMult: 1.5 },
        { bars: 9, drift: 0.0045, vol: 0.0024, volMult: 0.85 },
        { bars: 18, drift: -0.0042, vol: 0.0028, volMult: 1.4 },
      ],
      candlePatches: {
        22: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 10, high: c.open + 12, low: c.open - 2, volume: c.volume * 1.4 }) },
        23: { fn: (c, _, ds) => { const p = ds[22]; return { time: c.time, open: p.close, close: p.open - 14, high: p.close + 1, low: p.open - 16, volume: c.volume * 2.2 }; } },
      },
      buildAnnotations: (ds) => [
        { type: 'zone', pane: 'price', fromIdx: 22, toIdx: ds.length - 1, fromVal: ds[22].low, toVal: ds[22].high, color: 'rgba(252,111,134,0.2)', label: 'Bearish Order Block', revealAt: 26 },
        { type: 'marker', index: 42, price: ds[42].high, position: 'above', color: '#fc6f86', text: 'OB Supply Rejection', revealAt: 43 },
      ],
      milestones: [
        { candleIndex: 25, title: 'Bearish OB Created', text: 'Last green candle before sharp downward displacement.' },
        { candleIndex: 42, title: 'Retest & Rejection', text: 'Price mitigates the Bearish OB and sells off.' },
      ],
      learningPoints: ['Look for decisive displacement away from the Order Block.', 'Combine OB with Fair Value Gaps for higher confluence.'],
      expectedOutcome: 'Identify Bearish Order Blocks and supply retests.',
    }),

    makeScenario({
      id: 'smc-bos',
      title: 'Break of Structure (BOS)',
      category: 'Smart Money Concepts',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 980,
      indicators: [],
      initialVisible: 20,
      description: 'Understand how closing above a prior swing high in an uptrend confirms trend continuation (BOS).',
      objectives: ['Mark the previous swing high', 'Confirm BOS with a candle body close above it'],
      initialConditions: 'Price establishes a swing high and pulls back into a higher low.',
      conceptExplanation: 'Break of Structure (BOS) occurs when price breaks and closes beyond a previous swing high in an uptrend (or swing low in a downtrend), confirming trend continuation.',
      whatToObserve: 'Watch the dashed horizontal BOS line at the prior swing high get broken by a full candle close.',
      phases: [
        { bars: 18, drift: 0.0038, vol: 0.0024 },
        { bars: 10, drift: -0.0026, vol: 0.002 },
        { bars: 18, drift: 0.0044, vol: 0.0028, volMult: 1.45 },
        { bars: 8, drift: -0.0022, vol: 0.002 },
        { bars: 16, drift: 0.004, vol: 0.0028, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => {
        const sh1 = swingHigh(ds, 12, 20);
        const sh2 = swingHigh(ds, 38, 48);
        return [
          { type: 'trendline', x1: sh1.index, y1: sh1.price, x2: sh1.index + 20, y2: sh1.price, color: '#3ce1bd', label: 'BOS 1', revealAt: 36 },
          { type: 'trendline', x1: sh2.index, y1: sh2.price, x2: sh2.index + 16, y2: sh2.price, color: '#3ce1bd', label: 'BOS 2', revealAt: 60 },
        ];
      },
      milestones: [
        { candleIndex: 18, title: 'Swing High Established', text: 'Initial peak forms before a healthy pullback.' },
        { candleIndex: 36, title: 'Break of Structure (BOS)', text: 'Candle closes cleanly above the prior high, confirming bullish continuation.' },
      ],
      learningPoints: ['A true BOS requires a candle body close beyond the swing level, not just a wick.', 'BOS signals trend continuation, whereas CHoCH signals reversal.'],
      expectedOutcome: 'Distinguish valid body-close BOS trend continuations.',
    }),

    makeScenario({
      id: 'smc-choch',
      title: 'Change of Character (CHoCH)',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1320,
      indicators: [],
      initialVisible: 24,
      description: 'See the first structural shift from bearish lower highs/lows to a bullish break (CHoCH).',
      objectives: ['Identify the last lower high in a downtrend', 'Spot the first break above it (CHoCH)'],
      initialConditions: 'Market is in an established downtrend making lower highs and lower lows.',
      conceptExplanation: 'Change of Character (CHoCH) is the first structural break against the prevailing trend—for example, breaking above the most recent lower high in a downtrend.',
      whatToObserve: 'Watch price break above the lower-high line around bar 44, signaling a potential trend shift.',
      phases: [
        { bars: 14, drift: -0.0036, vol: 0.0024 },
        { bars: 8, drift: 0.0026, vol: 0.002 },   // LH around bar 21
        { bars: 12, drift: -0.0036, vol: 0.0024 }, // LL around bar 33
        { bars: 20, drift: 0.0046, vol: 0.003, volMult: 1.55 }, // Breaks LH -> CHoCH!
      ],
      buildAnnotations: (ds) => {
        const lh = swingHigh(ds, 17, 25);
        return [
          { type: 'trendline', x1: lh.index, y1: lh.price, x2: lh.index + 26, y2: lh.price, color: '#f6c77c', label: 'CHoCH Level (Last LH)', revealAt: 26 },
          { type: 'marker', index: 43, price: lh.price, position: 'above', color: '#38d9ad', text: 'CHoCH Bullish Shift', revealAt: 44 },
        ];
      },
      milestones: [
        { candleIndex: 22, title: 'Lower High Forms', text: 'Downtrend prints a lower high before making a new low.' },
        { candleIndex: 43, title: 'Change of Character (CHoCH)', text: 'Price breaks above the lower high—first structural sign of trend reversal.' },
      ],
      learningPoints: ['CHoCH is an early warning of trend reversal.', 'Subsequent breaks in the new direction become BOS.'],
      expectedOutcome: 'Spot Change of Character structural shifts.',
    }),

    makeScenario({
      id: 'smc-liquidity-sweep',
      title: 'Liquidity Sweep',
      category: 'Smart Money Concepts',
      difficulty: 'Advanced',
      estimatedMinutes: 7,
      featured: true,
      basePrice: 1140,
      indicators: [],
      initialVisible: 22,
      description: 'Watch price wick below obvious support stops (sell-side liquidity) and snap rapidly upward.',
      objectives: ['Locate resting stop-loss liquidity below equal lows', 'Recognize the sweep wick vs true breakdown', 'Spot displacement after the sweep'],
      initialConditions: 'Price forms clear support lows where retail stop-losses cluster.',
      conceptExplanation: 'A Liquidity Sweep occurs when price briefly pushes past a well-known high or low to trigger resting stop orders, then immediately reverses in the opposite direction.',
      whatToObserve: 'Look at candle #35 spiking below the horizontal liquidity line and closing back above it.',
      phases: [
        { bars: 14, drift: -0.0026, vol: 0.0024 },
        { bars: 8, drift: 0.0024, vol: 0.002 },
        { bars: 12, drift: -0.0022, vol: 0.0022 },
        { bars: 1, drift: 0, vol: 0.002 },
        { bars: 20, drift: 0.0044, vol: 0.003, volMult: 1.6 },
      ],
      candlePatches: {
        34: { fn: (c, _, ds) => { const ref = Math.min(ds[13].low, ds[14].low); return { time: c.time, open: ref + 3, close: ref + 8, high: ref + 10, low: ref - 24, volume: c.volume * 2.4 }; } },
      },
      buildAnnotations: (ds) => {
        const ref = Math.min(ds[13].low, ds[14].low);
        return [
          { type: 'hline', price: ref, color: '#f6c77c', label: 'Sell-Side Liquidity Pool', revealAt: 22 },
          { type: 'candle_highlight', index: 34, color: '#3ce1bd', label: 'Liquidity Sweep', revealAt: 34 },
        ];
      },
      milestones: [
        { candleIndex: 22, title: 'Liquidity Pool Builds', text: 'Stops cluster beneath the obvious swing low.' },
        { candleIndex: 34, title: 'Stop Sweep Wick', text: 'Price dips below the low, triggers stops, and snaps right back above.' },
        { candleIndex: 42, title: 'Bullish Displacement', text: 'Fueled by absorbed liquidity, buyers drive a strong rally.' },
      ],
      learningPoints: ['A sweep closes back inside the range; a true breakout holds outside.', 'Patience after sweeps avoids getting trapped on fake breakdowns.'],
      expectedOutcome: 'Recognize Liquidity Sweeps and post-sweep reversals.',
      challenge: {
        pauseAt: 34,
        question: 'Price just wicked sharply below the support pool and closed back above it on heavy volume. What is likely next?',
        options: [
          'Sharp bullish rally after absorbing sell-side liquidity',
          'Horizontal line deletes itself',
          'Price stays frozen for 50 candles',
          'Support turns into 200 EMA',
        ],
        correctIndex: 0,
        revealExplanation: 'The sweep cleared resting stop orders and fueled a rapid bullish reversal.',
        alternativesExplanation: 'In real markets, if a second push closes decisively below the sweep low, bearish continuation can still occur.',
      },
    }),

    makeScenario({
      id: 'smc-equal-highs',
      title: 'Equal Highs',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      basePrice: 1000,
      indicators: [],
      initialVisible: 20,
      description: 'Understand why clean Equal Highs act as a magnet for buy-side liquidity sweeps.',
      objectives: ['Spot Equal Highs (EQH)', 'Understand why stops sit just above EQH'],
      initialConditions: 'Two swing peaks stop at nearly the exact same level.',
      conceptExplanation: 'Equal Highs (EQH) attract breakout buyers and short-sellers’ stop-losses right above the level, turning it into a target liquidity magnet.',
      whatToObserve: 'See Peak 1 and Peak 2 align horizontally before price sweeps above them.',
      phases: [
        { bars: 12, drift: 0.0036, vol: 0.0022 },
        { bars: 10, drift: -0.003, vol: 0.002 },
        { bars: 10, drift: 0.003, vol: 0.002 },
        { bars: 8, drift: -0.002, vol: 0.002 },
        { bars: 14, drift: 0.0038, vol: 0.0028, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const h1 = swingHigh(ds, 9, 15);
        const h2 = swingHigh(ds, 28, 35);
        return [
          { type: 'hline', price: Math.max(h1.price, h2.price), color: '#f6c77c', label: 'Equal Highs (EQH)', revealAt: h2.index },
        ];
      },
      milestones: [
        { candleIndex: 32, title: 'Equal Highs Formed', text: 'Two clean peaks create an obvious buy-side liquidity target above.' },
        { candleIndex: 48, title: 'EQH Targeted', text: 'Price expands through the Equal Highs to tap resting orders.' },
      ],
      learningPoints: ['Clean Equal Highs are often swept rather than acting as permanent ceilings.', 'Look for confluence before shorting Equal Highs prematurely.'],
      expectedOutcome: 'Treat Equal Highs as liquidity magnets.',
    }),

    makeScenario({
      id: 'smc-equal-lows',
      title: 'Equal Lows',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      basePrice: 1220,
      indicators: [],
      initialVisible: 20,
      description: 'See how clean Equal Lows attract sell-side liquidity sweeps before price reacts.',
      objectives: ['Spot Equal Lows (EQL)', 'Anticipate stop-run risk below EQL'],
      initialConditions: 'Two troughs bounce at a nearly identical floor.',
      conceptExplanation: 'Equal Lows (EQL) concentrate protective sell-stops just beneath support, often drawing price down to sweep that liquidity.',
      whatToObserve: 'Notice the two matching lows before price dips below to collect liquidity.',
      phases: [
        { bars: 12, drift: -0.0036, vol: 0.0022 },
        { bars: 10, drift: 0.003, vol: 0.002 },
        { bars: 10, drift: -0.003, vol: 0.002 },
        { bars: 8, drift: 0.002, vol: 0.002 },
        { bars: 14, drift: -0.0038, vol: 0.0028, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const l1 = swingLow(ds, 9, 15);
        const l2 = swingLow(ds, 28, 35);
        return [
          { type: 'hline', price: Math.min(l1.price, l2.price), color: '#f6c77c', label: 'Equal Lows (EQL)', revealAt: l2.index },
        ];
      },
      milestones: [
        { candleIndex: 32, title: 'Equal Lows Built', text: 'Liquidity rests right beneath the matching floor.' },
        { candleIndex: 48, title: 'EQL Swept', text: 'Price drives through Equal Lows to trigger resting sell orders.' },
      ],
      learningPoints: ['Equal Lows are frequently targeted by sweeps.', 'Avoid placing tight stops directly under obvious EQL.'],
      expectedOutcome: 'Recognize Equal Lows as sell-side liquidity pools.',
    }),

    makeScenario({
      id: 'smc-buyside-liquidity',
      title: 'Buy-Side Liquidity',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1060,
      indicators: [],
      initialVisible: 20,
      description: 'Learn how Buy-Side Liquidity (BSL) rests above swing highs and fuels reversals once swept.',
      objectives: ['Identify BSL above major swing highs', 'Watch BSL sweep + bearish reversal'],
      initialConditions: 'A prominent swing high sits above current consolidation.',
      conceptExplanation: 'Buy-Side Liquidity (BSL) consists of buy-stop orders from short sellers and breakout buyers sitting above prior highs. Smart money often drives price there to fill large sell orders.',
      whatToObserve: 'Watch price spike above the BSL line at bar 38 and reverse sharply downward.',
      phases: [
        { bars: 14, drift: 0.0035, vol: 0.0024 },
        { bars: 14, drift: -0.0018, vol: 0.002 },
        { bars: 10, drift: 0.0036, vol: 0.0026, volMult: 1.4 },
        { bars: 18, drift: -0.004, vol: 0.003, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const sh = swingHigh(ds, 10, 18);
        return [
          { type: 'hline', price: sh.price, color: '#fc6f86', label: 'Buy-Side Liquidity (BSL)', revealAt: 20 },
          { type: 'marker', index: 37, price: ds[37].high, position: 'above', color: '#fc6f86', text: 'BSL Swept', revealAt: 38 },
        ];
      },
      milestones: [
        { candleIndex: 20, title: 'BSL Identified', text: 'Stops rest above the swing high.' },
        { candleIndex: 38, title: 'BSL Swept & Rejected', text: 'After tapping BSL, sellers overwhelm buyers and drive price lower.' },
      ],
      learningPoints: ['BSL sits above highs; SSL sits below lows.', 'Watch for displacement away from the level after a sweep.'],
      expectedOutcome: 'Understand Buy-Side Liquidity mechanics.',
    }),

    makeScenario({
      id: 'smc-sellside-liquidity',
      title: 'Sell-Side Liquidity',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1180,
      indicators: [],
      initialVisible: 20,
      description: 'See how Sell-Side Liquidity (SSL) below swing lows provides fuel for institutional buying.',
      objectives: ['Identify SSL below swing lows', 'Observe SSL raid followed by bullish rally'],
      initialConditions: 'A clear swing low rests below a range.',
      conceptExplanation: 'Sell-Side Liquidity (SSL) represents sell-stop orders below key lows. Once swept, large buyers can absorb that supply and push price higher.',
      whatToObserve: 'Watch price dip below the SSL line around bar 37 and rally.',
      phases: [
        { bars: 14, drift: -0.0035, vol: 0.0024 },
        { bars: 14, drift: 0.0018, vol: 0.002 },
        { bars: 10, drift: -0.0036, vol: 0.0026, volMult: 1.4 },
        { bars: 18, drift: 0.004, vol: 0.003, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const sl = swingLow(ds, 10, 18);
        return [
          { type: 'hline', price: sl.price, color: '#38d9ad', label: 'Sell-Side Liquidity (SSL)', revealAt: 20 },
          { type: 'marker', index: 37, price: ds[37].low, position: 'below', color: '#38d9ad', text: 'SSL Swept', revealAt: 38 },
        ];
      },
      milestones: [
        { candleIndex: 38, title: 'SSL Raid Complete', text: 'Stops below the swing low are triggered and absorbed by buyers.' },
      ],
      learningPoints: ['SSL sweeps often mark the low of a pullback or reversal.', 'Wait for a bullish close back above the swept low.'],
      expectedOutcome: 'Identify Sell-Side Liquidity sweeps.',
    }),

    makeScenario({
      id: 'smc-premium-discount',
      title: 'Premium and Discount Zones',
      category: 'Smart Money Concepts',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1000,
      indicators: [],
      initialVisible: 24,
      description: 'Divide a dealing range at its 50% equilibrium into Premium (expensive) and Discount (cheap) zones.',
      objectives: ['Measure dealing range 0%–100% and 50% equilibrium', 'Buy in Discount (<50%) in an uptrend'],
      initialConditions: 'An impulsive bullish leg creates a clear swing low to swing high dealing range.',
      conceptExplanation: 'In Smart Money Concepts, the upper 50% of a range is Premium (expensive) and the lower 50% is Discount (value). In an uptrend, buyers look for pullbacks into the Discount zone.',
      whatToObserve: 'Watch price retrace below the 50% equilibrium line into the shaded Discount zone before rallying.',
      phases: [
        { bars: 8, drift: 0.0005, vol: 0.002 },
        { bars: 18, drift: 0.005, vol: 0.0026, volMult: 1.5 },
        { bars: 14, drift: -0.0036, vol: 0.0022, volMult: 0.85 },
        { bars: 18, drift: 0.0042, vol: 0.0028, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => {
        const lo = swingLow(ds, 0, 10).price;
        const hi = swingHigh(ds, 22, 28).price;
        const mid = (lo + hi) / 2;
        return [
          { type: 'zone', pane: 'price', fromIdx: 8, toIdx: ds.length - 1, fromVal: mid, toVal: hi, color: 'rgba(252,111,134,0.10)', label: 'Premium (>50%)', revealAt: 26 },
          { type: 'zone', pane: 'price', fromIdx: 8, toIdx: ds.length - 1, fromVal: lo, toVal: mid, color: 'rgba(56,217,173,0.12)', label: 'Discount (<50%)', revealAt: 26 },
          { type: 'hline', price: mid, color: '#f6c77c', label: '50% Equilibrium', revealAt: 26 },
        ];
      },
      milestones: [
        { candleIndex: 26, title: 'Dealing Range Defined', text: 'Swing low to swing high establishes Premium (>50%) and Discount (<50%).' },
        { candleIndex: 39, title: 'Pullback Into Discount', text: 'Price dips below 50% equilibrium into Discount value before buyers step in.' },
      ],
      learningPoints: ['Buying in Premium after a huge run carries poor risk-to-reward.', 'Pullbacks into Discount (<50%) align with value buying.'],
      expectedOutcome: 'Apply 50% equilibrium, Premium, and Discount zones to range pullbacks.',
    }),

    makeScenario({
      id: 'smc-inducement',
      title: 'Inducement',
      category: 'Smart Money Concepts',
      difficulty: 'Advanced',
      estimatedMinutes: 7,
      basePrice: 1100,
      indicators: [],
      initialVisible: 22,
      description: 'Understand how an early minor swing low ("inducement") lures eager buyers before price drops to the true Order Block.',
      objectives: ['Distinguish inducement liquidity from the deeper Order Block', 'Avoid entering prematurely above inducement'],
      initialConditions: 'After an impulse up, price forms a shallow minor low above a deeper institutional zone.',
      conceptExplanation: 'Inducement (IDM) is an obvious minor swing formed just ahead of a deeper Order Block or FVG. Early traders place stops under the IDM, which gets swept before the real move begins.',
      whatToObserve: 'Watch price sweep the minor IDM low around bar 40, tap the deeper demand zone, and then rally.',
      phases: [
        { bars: 18, drift: 0.0042, vol: 0.0025 },
        { bars: 8, drift: -0.0022, vol: 0.002 }, // minor pullback (IDM)
        { bars: 6, drift: 0.0018, vol: 0.002 },  // lure bounce
        { bars: 10, drift: -0.0038, vol: 0.0026, volMult: 1.3 }, // sweeps IDM into deep OB
        { bars: 18, drift: 0.0046, vol: 0.0028, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const idm = swingLow(ds, 22, 28);
        return [
          { type: 'hline', price: idm.price, color: '#f6c77c', label: 'Inducement (IDM)', revealAt: 31 },
          { type: 'marker', index: 40, price: ds[40].low, position: 'below', color: '#3ce1bd', text: 'IDM Swept -> True Rally', revealAt: 42 },
        ];
      },
      milestones: [
        { candleIndex: 31, title: 'Inducement Trap Forms', text: 'Minor bounce lures early buyers with stops just below IDM.' },
        { candleIndex: 40, title: 'IDM Swept', text: 'Price sweeps the inducement low into deeper demand, then launches higher.' },
      ],
      learningPoints: ['Patience to let inducement sweep prevents unnecessary stop-outs.', 'Look below obvious internal swings for true demand zones.'],
      expectedOutcome: 'Recognize Inducement traps before deeper mitigation.',
    }),
  ];

  // ==================== CATEGORY E: PRICE ACTION (13) ====================
  const priceAction = [
    makeScenario({
      id: 'pa-support-rejection',
      title: 'Support Rejection',
      category: 'Price Action',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1080,
      indicators: [],
      initialVisible: 20,
      description: 'Observe price testing a horizontal support floor and bouncing with clear lower rejection wicks.',
      objectives: ['Mark horizontal support from prior swing low', 'Identify lower wick rejection on retest'],
      initialConditions: 'Price established a floor earlier and now revisits it.',
      conceptExplanation: 'Support is a price zone where buying demand has previously overcome selling pressure. When price returns and prints lower wicks, buyers are defending the zone again.',
      whatToObserve: 'Watch the horizontal support line hold on the retest around bar 36.',
      phases: [
        { bars: 14, drift: -0.0032, vol: 0.0024 },
        { bars: 10, drift: 0.003, vol: 0.0022 },
        { bars: 12, drift: -0.0025, vol: 0.0022, wickBot: 2.0 },
        { bars: 18, drift: 0.0034, vol: 0.0026, volMult: 1.3 },
      ],
      buildAnnotations: (ds) => {
        const sup = swingLow(ds, 10, 17);
        return [
          { type: 'hline', price: sup.price, color: '#38d9ad', label: 'Support Floor', revealAt: 20 },
          { type: 'marker', index: 35, price: ds[35].low, position: 'below', color: '#38d9ad', text: 'Support Bounce', revealAt: 36 },
        ];
      },
      milestones: [
        { candleIndex: 20, title: 'Support Established', text: 'Buyers stepped in strongly at this floor.' },
        { candleIndex: 35, title: 'Support Rejection', text: 'Price tests the floor and bounces sharply.' },
      ],
      learningPoints: ['Support is a zone, not always a single exact tick.', 'Look for bullish rejection candles at support.'],
      expectedOutcome: 'Trade support bounces with clear structural invalidation.',
    }),

    makeScenario({
      id: 'pa-resistance-rejection',
      title: 'Resistance Rejection',
      category: 'Price Action',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 980,
      indicators: [],
      initialVisible: 20,
      description: 'Watch buyers fail at a known resistance ceiling with upper wicks before sellers push lower.',
      objectives: ['Mark overhead resistance', 'Spot upper rejection wicks at resistance'],
      initialConditions: 'A prior peak established strong overhead supply.',
      conceptExplanation: 'Resistance is a ceiling where selling supply overwhelms buying demand. Upper wicks at resistance signal rejection.',
      whatToObserve: 'Observe price stalling at the red resistance line around bar 35.',
      phases: [
        { bars: 14, drift: 0.0032, vol: 0.0024 },
        { bars: 10, drift: -0.003, vol: 0.0022 },
        { bars: 12, drift: 0.0025, vol: 0.0022, wickTop: 2.0 },
        { bars: 18, drift: -0.0034, vol: 0.0026, volMult: 1.3 },
      ],
      buildAnnotations: (ds) => {
        const res = swingHigh(ds, 10, 17);
        return [
          { type: 'hline', price: res.price, color: '#fc6f86', label: 'Resistance Ceiling', revealAt: 20 },
          { type: 'marker', index: 35, price: ds[35].high, position: 'above', color: '#fc6f86', text: 'Resistance Rejection', revealAt: 36 },
        ];
      },
      milestones: [
        { candleIndex: 35, title: 'Resistance Rejection', text: 'Sellers defend the ceiling and push price down.' },
      ],
      learningPoints: ['Upper wicks at resistance warn of supply.', 'Avoid buying directly into major resistance.'],
      expectedOutcome: 'Recognize resistance rejections.',
    }),

    makeScenario({
      id: 'pa-support-breakout',
      title: 'Support Breakdown',
      category: 'Price Action',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1250,
      indicators: [],
      initialVisible: 20,
      description: 'Observe price compressing against support and slicing cleanly below on expanding volume.',
      objectives: ['Distinguish support hold vs decisive breakdown', 'Confirm with volume expansion'],
      initialConditions: 'Price tests a floor multiple times.',
      conceptExplanation: 'When support is tested repeatedly, resting buy orders get absorbed. Once exhausted, a high-volume candle closes decisively below support.',
      whatToObserve: 'Watch the floor break on strong red candles around bar 33.',
      phases: [
        { bars: 14, drift: -0.0024, vol: 0.002 },
        { bars: 8, drift: 0.0018, vol: 0.0018 },
        { bars: 10, drift: -0.0016, vol: 0.0018 },
        { bars: 20, drift: -0.0044, vol: 0.003, volMult: 1.7 },
      ],
      buildAnnotations: (ds) => {
        const sup = swingLow(ds, 10, 16);
        return [
          { type: 'hline', price: sup.price, color: '#f6c77c', label: 'Broken Support', revealAt: 20 },
          { type: 'marker', index: 33, price: ds[33].close, position: 'below', color: '#fc6f86', text: 'Support Breakdown', revealAt: 34 },
        ];
      },
      milestones: [
        { candleIndex: 33, title: 'Clean Breakdown', text: 'Full candle closes below support with rising volume.' },
      ],
      learningPoints: ['More tests of support weaken it rather than strengthen it.', 'Volume expansion confirms genuine breakdowns.'],
      expectedOutcome: 'Identify clean support breakdowns.',
    }),

    makeScenario({
      id: 'pa-resistance-breakout',
      title: 'Resistance Breakout',
      category: 'Price Action',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 960,
      indicators: [],
      initialVisible: 20,
      description: 'Watch buyers absorb overhead supply and break cleanly above resistance on surging volume.',
      objectives: ['Spot tight consolidation under resistance', 'Confirm breakout with strong close + volume'],
      initialConditions: 'Price coils just beneath a horizontal ceiling.',
      conceptExplanation: 'A Resistance Breakout happens when buying demand overwhelms resting sell orders at a ceiling, launching a new upward leg.',
      whatToObserve: 'Notice the tight coil below resistance before the high-volume breakout candle.',
      phases: [
        { bars: 14, drift: 0.0026, vol: 0.002 },
        { bars: 10, drift: -0.0012, vol: 0.0018 },
        { bars: 8, drift: 0.0012, vol: 0.0016 },
        { bars: 20, drift: 0.0046, vol: 0.003, volMult: 1.75 },
      ],
      buildAnnotations: (ds) => {
        const res = swingHigh(ds, 10, 16);
        return [
          { type: 'hline', price: res.price, color: '#3ce1bd', label: 'Resistance Breakout Level', revealAt: 20 },
          { type: 'marker', index: 33, price: ds[33].close, position: 'above', color: '#38d9ad', text: 'Breakout', revealAt: 34 },
        ];
      },
      milestones: [
        { candleIndex: 33, title: 'Breakout Above Resistance', text: 'Strong volume candle closes above the ceiling.' },
      ],
      learningPoints: ['Tight consolidation right under resistance is bullish.', 'Wait for candle close above resistance to avoid wick traps.'],
      expectedOutcome: 'Confirm genuine resistance breakouts.',
    }),

    makeScenario({
      id: 'pa-false-breakout',
      title: 'False Breakout',
      category: 'Price Action',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1120,
      indicators: [],
      initialVisible: 22,
      description: 'See how a breakout above resistance traps eager buyers and snaps back inside the range.',
      objectives: ['Spot weak follow-through above resistance', 'Recognize bull trap reversal back below the level'],
      initialConditions: 'Price approaches a well-defined resistance ceiling.',
      conceptExplanation: 'A False Breakout (Bull Trap) occurs when price pokes above resistance, fails to find sustained demand, and quickly falls back inside the prior range.',
      whatToObserve: 'Watch bar 32–34 poke above resistance, stall, and slam back below.',
      phases: [
        { bars: 16, drift: 0.0024, vol: 0.002 },
        { bars: 12, drift: -0.0014, vol: 0.0018 },
        { bars: 6, drift: 0.0032, vol: 0.0026, wickTop: 2.0 },
        { bars: 20, drift: -0.004, vol: 0.003, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const res = swingHigh(ds, 12, 18);
        return [
          { type: 'hline', price: res.price, color: '#f6c77c', label: 'Resistance', revealAt: 20 },
          { type: 'marker', index: 33, price: ds[33].high, position: 'above', color: '#fc6f86', text: 'False Breakout Trap', revealAt: 35 },
        ];
      },
      milestones: [
        { candleIndex: 33, title: 'Trap Spike Above Resistance', text: 'Breakout buyers enter, but follow-through stalls immediately.' },
        { candleIndex: 37, title: 'Failure Back Inside Range', text: 'Price closes back below resistance, trapping longs.' },
      ],
      learningPoints: ['False breakouts often trigger fast moves in the opposite direction.', 'Waiting for a retest or strong follow-through reduces bull-trap risk.'],
      expectedOutcome: 'Avoid chasing weak breakouts and recognize bull traps.',
    }),

    makeScenario({
      id: 'pa-breakout-retest',
      title: 'Breakout and Retest',
      category: 'Price Action',
      difficulty: 'Beginner',
      estimatedMinutes: 6,
      basePrice: 1000,
      indicators: [],
      initialVisible: 20,
      description: 'Observe the classic "role reversal": broken resistance becomes new support on the retest.',
      objectives: ['Identify breakout above resistance', 'Watch pullback to the exact broken level', 'Confirm support hold and rally'],
      initialConditions: 'Price ranges below a clear horizontal ceiling.',
      conceptExplanation: 'Once resistance is broken decisively, trapped sellers and patient buyers often turn that exact price level into new support on the first pullback.',
      whatToObserve: 'Watch the dashed line flip from ceiling (before bar 28) to floor (around bar 40).',
      phases: [
        { bars: 14, drift: 0.0025, vol: 0.002 },
        { bars: 10, drift: -0.0015, vol: 0.0018 },
        { bars: 10, drift: 0.0045, vol: 0.0028, volMult: 1.6 },
        { bars: 7, drift: -0.0032, vol: 0.002, volMult: 0.8 },
        { bars: 18, drift: 0.004, vol: 0.0028, volMult: 1.45 },
      ],
      buildAnnotations: (ds) => {
        const lvl = swingHigh(ds, 10, 16);
        return [
          { type: 'hline', price: lvl.price, color: '#3ce1bd', label: 'Resistance -> Support Flip', revealAt: 18 },
          { type: 'marker', index: 40, price: ds[40].low, position: 'below', color: '#38d9ad', text: 'Clean Retest Hold', revealAt: 41 },
        ];
      },
      milestones: [
        { candleIndex: 28, title: 'Breakout', text: 'Buyers clear resistance cleanly.' },
        { candleIndex: 40, title: 'Role-Reversal Retest', text: 'Old resistance holds as new support before the next wave up.' },
      ],
      learningPoints: ['Breakout + Retest offers clearer invalidation than chasing the initial spike.', 'Volume should lighten on the retest and expand on the bounce.'],
      expectedOutcome: 'Master Support/Resistance role-reversal setups.',
    }),

    makeScenario({
      id: 'pa-bullish-trend',
      title: 'Bullish Trend Formation',
      category: 'Price Action',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 900,
      indicators: ['EMA21'],
      initialVisible: 20,
      description: 'Watch a healthy uptrend build through impulse waves and controlled higher-low pullbacks.',
      objectives: ['Recognize impulse vs pullback rhythm', 'Follow rising EMA 21 support'],
      initialConditions: 'Market transitions from base into steady upward trend.',
      conceptExplanation: 'A healthy bullish trend moves in waves: strong upward impulses followed by shallower, orderly pullbacks that hold above prior lows.',
      whatToObserve: 'Notice impulse candles are larger and greener than the brief red pullback bars.',
      phases: [
        { bars: 14, drift: 0.0035, vol: 0.0024, volMult: 1.3 },
        { bars: 7, drift: -0.0018, vol: 0.0018, volMult: 0.8 },
        { bars: 15, drift: 0.0036, vol: 0.0024, volMult: 1.35 },
        { bars: 7, drift: -0.0016, vol: 0.0018, volMult: 0.8 },
        { bars: 16, drift: 0.0036, vol: 0.0026, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => {
        const l1 = swingLow(ds, 14, 21);
        const l2 = swingLow(ds, 35, 43);
        return [
          { type: 'trendline', x1: l1.index, y1: l1.price, x2: l2.index + 15, y2: l2.price + (l2.price - l1.price) * 0.7, color: '#38d9ad', label: 'Uptrend Support', revealAt: l2.index },
        ];
      },
      milestones: [
        { candleIndex: 21, title: 'First Higher Low', text: 'Pullback holds well above the starting base.' },
        { candleIndex: 42, title: 'Trend Rhythm Continues', text: 'Second pullback finds buyers again, extending the uptrend.' },
      ],
      learningPoints: ['Trends move in zig-zags, never straight lines.', 'Pullbacks are opportunities in healthy trends, not automatic reversals.'],
      expectedOutcome: 'Understand impulsive vs corrective waves in uptrends.',
    }),

    makeScenario({
      id: 'pa-bearish-trend',
      title: 'Bearish Trend Formation',
      category: 'Price Action',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1400,
      indicators: ['EMA21'],
      initialVisible: 20,
      description: 'Observe a steady downtrend driven by selling impulses and weak lower-high bounces.',
      objectives: ['Recognize bearish impulse vs weak relief rally', 'Track descending resistance'],
      initialConditions: 'Market rolls over into persistent downward order flow.',
      conceptExplanation: 'A bearish trend features sharp downward impulses interrupted by brief, low-volume relief bounces that fail below prior highs.',
      whatToObserve: 'Watch each bounce peak lower than the previous one.',
      phases: [
        { bars: 14, drift: -0.0035, vol: 0.0024, volMult: 1.3 },
        { bars: 7, drift: 0.0018, vol: 0.0018, volMult: 0.8 },
        { bars: 15, drift: -0.0036, vol: 0.0024, volMult: 1.35 },
        { bars: 7, drift: 0.0016, vol: 0.0018, volMult: 0.8 },
        { bars: 16, drift: -0.0036, vol: 0.0026, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => {
        const h1 = swingHigh(ds, 14, 21);
        const h2 = swingHigh(ds, 35, 43);
        return [
          { type: 'trendline', x1: h1.index, y1: h1.price, x2: h2.index + 15, y2: h2.price - (h1.price - h2.price) * 0.7, color: '#fc6f86', label: 'Downtrend Resistance', revealAt: h2.index },
        ];
      },
      milestones: [
        { candleIndex: 21, title: 'Lower High', text: 'Sellers cap the relief bounce.' },
        { candleIndex: 42, title: 'Continued Selling', text: 'Another lower high leads to fresh lows.' },
      ],
      learningPoints: ['Respect the dominant downward slope.', 'Counter-trend longs carry higher risk during strong downtrends.'],
      expectedOutcome: 'Identify bearish trend waves and descending resistance.',
    }),

    makeScenario({
      id: 'pa-sideways-market',
      title: 'Sideways Market',
      category: 'Price Action',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1050,
      indicators: ['BB'],
      initialVisible: 20,
      description: 'Learn how range-bound sideways markets oscillate between horizontal support and resistance.',
      objectives: ['Recognize lack of directional trend', 'Avoid trend-following whipsaws in ranges'],
      initialConditions: 'Buyers and sellers are balanced inside a clear horizontal band.',
      conceptExplanation: 'In a sideways (ranging) market, price bounces between clear support and resistance without making sustained higher highs or lower lows.',
      whatToObserve: 'Watch price oscillate cleanly between the top and bottom range boundaries.',
      phases: [
        { bars: 12, drift: 0.0024, vol: 0.002 },
        { bars: 11, drift: -0.0026, vol: 0.002 },
        { bars: 11, drift: 0.0026, vol: 0.002 },
        { bars: 11, drift: -0.0026, vol: 0.002 },
        { bars: 11, drift: 0.0024, vol: 0.002 },
      ],
      buildAnnotations: (ds) => {
        const hi = swingHigh(ds, 8, 45).price;
        const lo = swingLow(ds, 15, 45).price;
        return [
          { type: 'hline', price: hi, color: '#fc6f86', label: 'Range Resistance', revealAt: 22 },
          { type: 'hline', price: lo, color: '#38d9ad', label: 'Range Support', revealAt: 24 },
        ];
      },
      milestones: [
        { candleIndex: 24, title: 'Range Boundaries Clear', text: 'Both ceiling and floor are defined.' },
        { candleIndex: 44, title: 'Mean Reversion Continues', text: 'Price keeps reverting toward the range midpoint.' },
      ],
      learningPoints: ['Moving average crossover systems whipsaw badly in sideways markets.', 'Trade range boundaries or wait for a confirmed breakout.'],
      expectedOutcome: 'Recognize sideways markets and adapt strategy accordingly.',
    }),

    makeScenario({
      id: 'pa-consolidation-expansion',
      title: 'Consolidation and Expansion',
      category: 'Price Action',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      basePrice: 1000,
      indicators: ['BB'],
      initialVisible: 20,
      description: 'See how markets alternate between quiet low-volatility consolidation and explosive expansion.',
      objectives: ['Recognize volatility compression', 'Spot the expansion ignition candle'],
      initialConditions: 'Price enters a narrow, low-volume sideways coil.',
      conceptExplanation: 'Markets cycle between contraction (consolidation) and expansion (trending). Quiet ranges build energy for sharp directional moves.',
      whatToObserve: 'Notice tiny candle bodies during bars 12–34 followed by tall expansion bars.',
      phases: [
        { bars: 12, drift: 0.001, vol: 0.0025 },
        { bars: 24, drift: 0.0001, vol: 0.001, volMult: 0.55 },
        { bars: 20, drift: 0.0048, vol: 0.0032, volMult: 1.85 },
      ],
      buildAnnotations: (ds) => {
        const hi = swingHigh(ds, 12, 35).price;
        const lo = swingLow(ds, 12, 35).price;
        return [
          { type: 'zone', pane: 'price', fromIdx: 12, toIdx: 35, fromVal: lo, toVal: hi, color: 'rgba(139,169,255,0.16)', label: 'Consolidation Box', revealAt: 24 },
          { type: 'marker', index: 36, price: ds[36].close, position: 'above', color: '#3ce1bd', text: 'Expansion Begins', revealAt: 37 },
        ];
      },
      milestones: [
        { candleIndex: 26, title: 'Tight Consolidation', text: 'Range and volume shrink as both sides await a catalyst.' },
        { candleIndex: 37, title: 'Range Expansion', text: 'Large candles break out of the box with surging volume.' },
      ],
      learningPoints: ['The tighter and longer the consolidation, the stronger the eventual expansion.', 'Wait for a decisive close outside the box.'],
      expectedOutcome: 'Spot consolidation-to-expansion volatility transitions.',
    }),

    makeScenario({
      id: 'pa-hh-hl',
      title: 'Higher Highs and Higher Lows',
      category: 'Price Action',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 920,
      indicators: [],
      initialVisible: 20,
      description: 'Learn the foundational definition of an uptrend: a sequence of Higher Highs (HH) and Higher Lows (HL).',
      objectives: ['Label HH and HL swing points', 'Know when uptrend structure remains valid'],
      initialConditions: 'Price begins climbing in clear swing waves.',
      conceptExplanation: 'An uptrend is structurally defined by each peak surpassing the prior peak (Higher High) and each trough staying above the prior trough (Higher Low).',
      whatToObserve: 'Follow the labeled HL and HH markers as the staircase climbs.',
      phases: [
        { bars: 12, drift: 0.0038, vol: 0.0022 },
        { bars: 7, drift: -0.0022, vol: 0.0018 },
        { bars: 13, drift: 0.004, vol: 0.0024 },
        { bars: 7, drift: -0.002, vol: 0.0018 },
        { bars: 14, drift: 0.004, vol: 0.0025 },
      ],
      buildAnnotations: (ds) => {
        const hh1 = swingHigh(ds, 8, 14);
        const hl1 = swingLow(ds, 14, 21);
        const hh2 = swingHigh(ds, 27, 34);
        const hl2 = swingLow(ds, 34, 41);
        return [
          { type: 'marker', index: hh1.index, price: hh1.price, position: 'above', color: '#38d9ad', text: 'HH', revealAt: hh1.index + 2 },
          { type: 'marker', index: hl1.index, price: hl1.price, position: 'below', color: '#8ba9ff', text: 'HL', revealAt: hl1.index + 2 },
          { type: 'marker', index: hh2.index, price: hh2.price, position: 'above', color: '#38d9ad', text: 'HH', revealAt: hh2.index + 2 },
          { type: 'marker', index: hl2.index, price: hl2.price, position: 'below', color: '#8ba9ff', text: 'HL', revealAt: hl2.index + 2 },
        ];
      },
      milestones: [
        { candleIndex: 20, title: 'First Higher Low', text: 'Pullback holds above the origin, confirming buyer defense.' },
        { candleIndex: 32, title: 'Higher High', text: 'New peak confirms uptrend continuation.' },
      ],
      learningPoints: ['As long as Higher Lows hold, the uptrend structure is intact.', 'Breaking below the last Higher Low warns of a trend shift.'],
      expectedOutcome: 'Read swing highs and lows to classify uptrends.',
    }),

    makeScenario({
      id: 'pa-lh-ll',
      title: 'Lower Highs and Lower Lows',
      category: 'Price Action',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1360,
      indicators: [],
      initialVisible: 20,
      description: 'Learn the structural definition of a downtrend: Lower Highs (LH) and Lower Lows (LL).',
      objectives: ['Label LH and LL swing points', 'Know when downtrend structure remains valid'],
      initialConditions: 'Price descends in clear bearish swing waves.',
      conceptExplanation: 'A downtrend is defined by each bounce peaking below the prior peak (Lower High) and each drop breaking below the prior trough (Lower Low).',
      whatToObserve: 'Follow the LH and LL markers down the chart.',
      phases: [
        { bars: 12, drift: -0.0038, vol: 0.0022 },
        { bars: 7, drift: 0.0022, vol: 0.0018 },
        { bars: 13, drift: -0.004, vol: 0.0024 },
        { bars: 7, drift: 0.002, vol: 0.0018 },
        { bars: 14, drift: -0.004, vol: 0.0025 },
      ],
      buildAnnotations: (ds) => {
        const ll1 = swingLow(ds, 8, 14);
        const lh1 = swingHigh(ds, 14, 21);
        const ll2 = swingLow(ds, 27, 34);
        const lh2 = swingHigh(ds, 34, 41);
        return [
          { type: 'marker', index: ll1.index, price: ll1.price, position: 'below', color: '#fc6f86', text: 'LL', revealAt: ll1.index + 2 },
          { type: 'marker', index: lh1.index, price: lh1.price, position: 'above', color: '#f6c77c', text: 'LH', revealAt: lh1.index + 2 },
          { type: 'marker', index: ll2.index, price: ll2.price, position: 'below', color: '#fc6f86', text: 'LL', revealAt: ll2.index + 2 },
          { type: 'marker', index: lh2.index, price: lh2.price, position: 'above', color: '#f6c77c', text: 'LH', revealAt: lh2.index + 2 },
        ];
      },
      milestones: [
        { candleIndex: 20, title: 'Lower High Forms', text: 'Sellers step in below the previous peak.' },
        { candleIndex: 32, title: 'Lower Low', text: 'Downtrend extends to a fresh low.' },
      ],
      learningPoints: ['A downtrend remains valid until a Lower High is broken upward.', 'Do not fight strong LH/LL sequences without structural confirmation.'],
      expectedOutcome: 'Classify downtrends using LH and LL swings.',
    }),

    makeScenario({
      id: 'pa-trend-reversal',
      title: 'Trend Reversal',
      category: 'Price Action',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 980,
      indicators: ['EMA21'],
      initialVisible: 22,
      description: 'Watch a full uptrend transition from HH/HL into a failed high, support break, and new downtrend.',
      objectives: ['Spot failure to make a new HH', 'Confirm reversal on break of last HL'],
      initialConditions: 'An established uptrend approaches exhaustion.',
      conceptExplanation: 'A price-action trend reversal happens in stages: failure to make a Higher High, followed by a break below the most recent Higher Low.',
      whatToObserve: 'Watch the failed high around bar 34 and the break of the Higher Low support.',
      phases: [
        { bars: 12, drift: 0.0038, vol: 0.0022 },
        { bars: 7, drift: -0.002, vol: 0.0018 },
        { bars: 10, drift: 0.0036, vol: 0.0022 },
        { bars: 7, drift: -0.0024, vol: 0.002 },
        { bars: 6, drift: 0.0014, vol: 0.0018 }, // Failed high (LH)
        { bars: 20, drift: -0.0042, vol: 0.003, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const hl = swingLow(ds, 29, 37);
        return [
          { type: 'hline', price: hl.price, color: '#f6c77c', label: 'Key Higher Low Support', revealAt: 37 },
          { type: 'marker', index: 45, price: hl.price, position: 'below', color: '#fc6f86', text: 'Trend Reversed', revealAt: 46 },
        ];
      },
      milestones: [
        { candleIndex: 40, title: 'Failed High (Lower High)', text: 'Buyers fail to push above the previous peak.' },
        { candleIndex: 46, title: 'Higher Low Broken', text: 'Price breaks below the last Higher Low, confirming reversal to a downtrend.' },
      ],
      learningPoints: ['A single red candle is not a trend reversal.', 'Wait for a lower high + break of the last higher low.'],
      expectedOutcome: 'Identify true structural trend reversals.',
    }),
  ];

  // ==================== CATEGORY F: MARKET STRUCTURE (8) ====================
  const marketStructure = [
    makeScenario({
      id: 'ms-bullish-structure',
      title: 'Bullish Market Structure',
      category: 'Market Structure',
      difficulty: 'Beginner',
      estimatedMinutes: 6,
      basePrice: 1000,
      indicators: [],
      initialVisible: 20,
      description: 'Map external swing highs and lows in a clean bullish market structure with repeated BOS.',
      objectives: ['Map swing highs and lows', 'Verify bullish order flow with repeated BOS'],
      initialConditions: 'Market begins an organized bullish advance.',
      conceptExplanation: 'Bullish market structure is intact whenever price protects swing lows and prints successive Breaks of Structure (BOS) to the upside.',
      whatToObserve: 'Track the protected swing lows and upward BOS breaks.',
      phases: [
        { bars: 12, drift: 0.0038, vol: 0.0022 },
        { bars: 8, drift: -0.002, vol: 0.0018 },
        { bars: 14, drift: 0.004, vol: 0.0024, volMult: 1.3 },
        { bars: 8, drift: -0.002, vol: 0.0018 },
        { bars: 16, drift: 0.004, vol: 0.0025, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => {
        const h1 = swingHigh(ds, 8, 14);
        const h2 = swingHigh(ds, 28, 36);
        return [
          { type: 'trendline', x1: h1.index, y1: h1.price, x2: h1.index + 16, y2: h1.price, color: '#3ce1bd', label: 'BOS', revealAt: 26 },
          { type: 'trendline', x1: h2.index, y1: h2.price, x2: h2.index + 16, y2: h2.price, color: '#3ce1bd', label: 'BOS', revealAt: 48 },
        ];
      },
      milestones: [
        { candleIndex: 26, title: 'First Bullish BOS', text: 'Price closes above swing high 1, confirming bullish structure.' },
        { candleIndex: 48, title: 'Second Bullish BOS', text: 'Structure remains cleanly bullish.' },
      ],
      learningPoints: ['Always identify the protected swing low that caused the latest BOS.', 'Bullish structure favors buying pullbacks above the protected low.'],
      expectedOutcome: 'Map bullish market structure accurately.',
    }),

    makeScenario({
      id: 'ms-bearish-structure',
      title: 'Bearish Market Structure',
      category: 'Market Structure',
      difficulty: 'Beginner',
      estimatedMinutes: 6,
      basePrice: 1320,
      indicators: [],
      initialVisible: 20,
      description: 'Track protected lower highs and downward Breaks of Structure in a bearish market.',
      objectives: ['Identify protected swing highs', 'Verify downward BOS'],
      initialConditions: 'Sellers control structure from the outset.',
      conceptExplanation: 'Bearish market structure holds as long as price respects lower highs and continues printing Breaks of Structure to the downside.',
      whatToObserve: 'Watch each downward BOS line break cleanly.',
      phases: [
        { bars: 12, drift: -0.0038, vol: 0.0022 },
        { bars: 8, drift: 0.002, vol: 0.0018 },
        { bars: 14, drift: -0.004, vol: 0.0024, volMult: 1.3 },
        { bars: 8, drift: 0.002, vol: 0.0018 },
        { bars: 16, drift: -0.004, vol: 0.0025, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => {
        const l1 = swingLow(ds, 8, 14);
        const l2 = swingLow(ds, 28, 36);
        return [
          { type: 'trendline', x1: l1.index, y1: l1.price, x2: l1.index + 16, y2: l1.price, color: '#fc6f86', label: 'Bearish BOS', revealAt: 26 },
          { type: 'trendline', x1: l2.index, y1: l2.price, x2: l2.index + 16, y2: l2.price, color: '#fc6f86', label: 'Bearish BOS', revealAt: 48 },
        ];
      },
      milestones: [
        { candleIndex: 26, title: 'Downward BOS', text: 'Closing below swing low 1 confirms bearish structure.' },
        { candleIndex: 48, title: 'Trend Continuation', text: 'Second downward BOS extends the bearish leg.' },
      ],
      learningPoints: ['In bearish structure, rallies into supply/lower highs are tested.', 'Protected swing highs mark invalidation.'],
      expectedOutcome: 'Map bearish market structure and downward BOS.',
    }),

    makeScenario({
      id: 'ms-structure-shift',
      title: 'Market Structure Shift',
      category: 'Market Structure',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1280,
      indicators: [],
      initialVisible: 24,
      description: 'Observe a decisive Market Structure Shift (MSS) after a liquidity sweep triggers a reversal.',
      objectives: ['Spot liquidity sweep at the low', 'Confirm MSS with displacement above prior lower high'],
      initialConditions: 'Downtrend sweeps a key low before snapping upward with displacement.',
      conceptExplanation: 'A Market Structure Shift (MSS) combines a liquidity sweep with a forceful displacement break of the opposing swing level, signaling an aggressive shift in order flow.',
      whatToObserve: 'Watch the sweep at bar 30 followed by the energetic break above the lower high.',
      phases: [
        { bars: 14, drift: -0.0036, vol: 0.0024 },
        { bars: 8, drift: 0.0024, vol: 0.002 },
        { bars: 9, drift: -0.0034, vol: 0.0024, wickBot: 2.0 },
        { bars: 20, drift: 0.0048, vol: 0.003, volMult: 1.65 },
      ],
      buildAnnotations: (ds) => {
        const lh = swingHigh(ds, 16, 24);
        return [
          { type: 'trendline', x1: lh.index, y1: lh.price, x2: lh.index + 24, y2: lh.price, color: '#3ce1bd', label: 'MSS Level', revealAt: 24 },
          { type: 'marker', index: 38, price: lh.price, position: 'above', color: '#38d9ad', text: 'Market Structure Shift', revealAt: 39 },
        ];
      },
      milestones: [
        { candleIndex: 30, title: 'Low Swept', text: 'Sell-side stops cleared before buyers step in.' },
        { candleIndex: 39, title: 'MSS Confirmed', text: 'Energetic displacement closes above the prior lower high.' },
      ],
      learningPoints: ['MSS requires energetic displacement, not a weak drift.', 'Look for an FVG left behind during the MSS leg.'],
      expectedOutcome: 'Identify high-conviction Market Structure Shifts.',
    }),

    makeScenario({
      id: 'ms-internal-break',
      title: 'Internal Structure Break',
      category: 'Market Structure',
      difficulty: 'Advanced',
      estimatedMinutes: 7,
      basePrice: 1040,
      indicators: [],
      initialVisible: 26,
      description: 'Understand the difference between minor internal pullback breaks and the main external swing structure.',
      objectives: ['Distinguish internal sub-structure from external swing highs/lows', 'Avoid overreacting to minor internal breaks'],
      initialConditions: 'Price is inside a large external bullish swing range.',
      conceptExplanation: 'Inside a major external swing (low to high), price creates smaller internal waves. An internal structure break signals a pullback or resumption inside that external range.',
      whatToObserve: 'See the minor internal break around bar 40 while the major external swing low remains untouched.',
      phases: [
        { bars: 20, drift: 0.004, vol: 0.0024 },   // External impulse
        { bars: 10, drift: -0.0024, vol: 0.002 }, // Pullback leg
        { bars: 6, drift: 0.0018, vol: 0.0018 },  // Internal high
        { bars: 6, drift: -0.0022, vol: 0.0018 }, // Internal pullback
        { bars: 16, drift: 0.0038, vol: 0.0026, volMult: 1.4 }, // Internal break -> external BOS
      ],
      buildAnnotations: (ds) => {
        const extH = swingHigh(ds, 16, 23);
        const intH = swingHigh(ds, 31, 38);
        return [
          { type: 'hline', price: extH.price, color: '#8ba9ff', label: 'External Swing High', revealAt: 22 },
          { type: 'trendline', x1: intH.index, y1: intH.price, x2: intH.index + 12, y2: intH.price, color: '#f6c77c', label: 'Internal Break', revealAt: 44 },
        ];
      },
      milestones: [
        { candleIndex: 35, title: 'Internal Pullback Structure', text: 'Smaller waves develop inside the major swing.' },
        { candleIndex: 45, title: 'Internal Break Aligns', text: 'Internal structure shifts back bullish toward the external high.' },
      ],
      learningPoints: ['External structure sets the primary bias; internal structure times pullbacks.', 'Do not confuse a minor internal break with an external trend reversal.'],
      expectedOutcome: 'Separate internal sub-structure from external swing structure.',
    }),

    makeScenario({
      id: 'ms-external-break',
      title: 'External Structure Break',
      category: 'Market Structure',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1120,
      indicators: [],
      initialVisible: 24,
      description: 'Watch price break a major external swing high, expanding the macro range.',
      objectives: ['Identify major external swing points', 'Confirm external range expansion'],
      initialConditions: 'Price consolidates internally before challenging the major external high.',
      conceptExplanation: 'An External Structure Break occurs when price closes beyond the major outer boundary of the current swing range, establishing a new higher-timeframe leg.',
      whatToObserve: 'Notice the internal chop staying below the blue External High until bar 44 breaks it.',
      phases: [
        { bars: 18, drift: 0.0038, vol: 0.0024 },
        { bars: 14, drift: -0.0016, vol: 0.0018 },
        { bars: 10, drift: 0.0014, vol: 0.0018 },
        { bars: 18, drift: 0.0044, vol: 0.0028, volMult: 1.6 },
      ],
      buildAnnotations: (ds) => {
        const extH = swingHigh(ds, 14, 21);
        return [
          { type: 'hline', price: extH.price, color: '#3ce1bd', label: 'External Swing High', revealAt: 22 },
          { type: 'marker', index: 46, price: ds[46].close, position: 'above', color: '#38d9ad', text: 'External Break', revealAt: 47 },
        ];
      },
      milestones: [
        { candleIndex: 46, title: 'External High Broken', text: 'Price closes beyond the major swing boundary, expanding the trend.' },
      ],
      learningPoints: ['External breaks carry greater significance than minor internal breaks.', 'After an external break, expect a fresh dealing range to form.'],
      expectedOutcome: 'Identify major External Structure Breaks.',
    }),

    makeScenario({
      id: 'ms-trend-continuation',
      title: 'Trend Continuation (Structure)',
      category: 'Market Structure',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1020,
      indicators: ['EMA21'],
      initialVisible: 20,
      description: 'See how market structure confirms continuation when pullbacks respect demand and print a new BOS.',
      objectives: ['Identify demand zone holding pullback', 'Confirm continuation on new BOS'],
      initialConditions: 'Uptrend pulls back after an initial BOS.',
      conceptExplanation: 'Structural trend continuation occurs when a pullback remains above the protected swing low, finds buyers, and breaks above the recent swing high.',
      whatToObserve: 'Watch the pullback hold cleanly above the prior low and break the high.',
      phases: [
        { bars: 16, drift: 0.0038, vol: 0.0024 },
        { bars: 10, drift: -0.0022, vol: 0.0018 },
        { bars: 20, drift: 0.0042, vol: 0.0026, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => {
        const sh = swingHigh(ds, 12, 18);
        return [
          { type: 'hline', price: sh.price, color: '#3ce1bd', label: 'Continuation BOS', revealAt: 20 },
        ];
      },
      milestones: [
        { candleIndex: 25, title: 'Higher Low Protected', text: 'Pullback ends well above the start of the leg.' },
        { candleIndex: 35, title: 'Continuation Confirmed', text: 'Break above the prior peak confirms trend continuation.' },
      ],
      learningPoints: ['Continuation setups align with the dominant structural flow.', 'Protected swing lows define clear risk levels.'],
      expectedOutcome: 'Trade structural trend continuations with discipline.',
    }),

    makeScenario({
      id: 'ms-trend-reversal',
      title: 'Trend Reversal (Structure)',
      category: 'Market Structure',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1180,
      indicators: [],
      initialVisible: 24,
      description: 'Follow the full structural reversal sequence: Uptrend -> CHoCH -> Lower High -> Bearish BOS.',
      objectives: ['Spot initial CHoCH', 'Confirm reversal with a Lower High and Bearish BOS'],
      initialConditions: 'An uptrend loses momentum at a peak.',
      conceptExplanation: 'A complete structural reversal requires both a Change of Character (breaking the last Higher Low) and a subsequent Lower High followed by a Bearish BOS.',
      whatToObserve: 'Watch CHoCH at bar 32, the Lower High at bar 40, and Bearish BOS at bar 48.',
      phases: [
        { bars: 16, drift: 0.0036, vol: 0.0024 },
        { bars: 6, drift: -0.002, vol: 0.0018 }, // HL around bar 21
        { bars: 6, drift: 0.0022, vol: 0.002 },  // Final HH around bar 27
        { bars: 10, drift: -0.0042, vol: 0.0028, volMult: 1.4 }, // Breaks HL -> CHoCH
        { bars: 6, drift: 0.002, vol: 0.0018 }, // LH
        { bars: 16, drift: -0.0042, vol: 0.0028, volMult: 1.5 }, // Bearish BOS
      ],
      buildAnnotations: (ds) => {
        const hl = swingLow(ds, 18, 24);
        return [
          { type: 'hline', price: hl.price, color: '#f6c77c', label: 'CHoCH Level (Last HL)', revealAt: 26 },
          { type: 'marker', index: 34, price: hl.price, position: 'below', color: '#fc6f86', text: 'CHoCH', revealAt: 35 },
          { type: 'marker', index: 43, price: ds[43].high, position: 'above', color: '#f6c77c', text: 'Lower High', revealAt: 44 },
        ];
      },
      milestones: [
        { candleIndex: 34, title: 'CHoCH Triggered', text: 'Last Higher Low breaks—uptrend structure is compromised.' },
        { candleIndex: 43, title: 'Lower High Printed', text: 'Sellers defend a lower peak, confirming bearish shift.' },
        { candleIndex: 52, title: 'Bearish BOS', text: 'New lower low locks in the new downtrend.' },
      ],
      learningPoints: ['Full confirmation comes from CHoCH + Lower High + Bearish BOS.', 'Rushing before CHoCH leaves you fighting the trend.'],
      expectedOutcome: 'Verify structural trend reversals step by step.',
    }),

    makeScenario({
      id: 'ms-range-formation',
      title: 'Range Formation',
      category: 'Market Structure',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1060,
      indicators: [],
      initialVisible: 22,
      description: 'Understand how a market transitions from a trend into a defined Range High / Range Low equilibrium.',
      objectives: ['Define Range High and Range Low', 'Observe equilibrium midpoint (50%)'],
      initialConditions: 'After an initial move, price stops making directional progress.',
      conceptExplanation: 'A Range Formation occurs when price establishes a clear Range High and Range Low and trades back and forth between them until a structural breakout occurs.',
      whatToObserve: 'See Range High, Range Low, and the 50% equilibrium line frame the market.',
      phases: [
        { bars: 12, drift: 0.0032, vol: 0.0022 },
        { bars: 12, drift: -0.003, vol: 0.0022 },
        { bars: 12, drift: 0.0028, vol: 0.002 },
        { bars: 12, drift: -0.0028, vol: 0.002 },
        { bars: 10, drift: 0.0024, vol: 0.002 },
      ],
      buildAnnotations: (ds) => {
        const hi = swingHigh(ds, 8, 45).price;
        const lo = swingLow(ds, 16, 45).price;
        const mid = (hi + lo) / 2;
        return [
          { type: 'hline', price: hi, color: '#fc6f86', label: 'Range High', revealAt: 24 },
          { type: 'hline', price: mid, color: '#8ba9ff', label: '50% Equilibrium', revealAt: 26 },
          { type: 'hline', price: lo, color: '#38d9ad', label: 'Range Low', revealAt: 24 },
        ];
      },
      milestones: [
        { candleIndex: 25, title: 'Range Boundaries Set', text: 'Swing high and swing low frame the trading range.' },
        { candleIndex: 46, title: 'Equilibrium Oscillation', text: 'Price repeatedly crosses the 50% midpoint inside the range.' },
      ],
      learningPoints: ['Avoid trading the noisy 50% middle of a range.', 'Focus on Range High/Low extremes or wait for a range breakout.'],
      expectedOutcome: 'Define Range High, Range Low, and 50% equilibrium.',
    }),
  ];

  // Combine Part 1 + Part 2 into ordered Central Scenario Registry
  const part1 = window.AcademyScenariosPart1 || [];
  const all = [...part1, ...smc, ...priceAction, ...marketStructure];

  const CATEGORIES = [
    { id: 'Technical Indicators', title: 'Technical Indicators', icon: '∿', desc: 'RSI, MACD, EMA crossovers, Bollinger Bands & VWAP.', pageKey: 'indicators' },
    { id: 'Candlestick Patterns', title: 'Candlestick Patterns', icon: '🕯', desc: 'Doji, Hammer, Engulfing, Morning/Evening Star & Pin Bars.', pageKey: 'candlesticks' },
    { id: 'Chart Patterns', title: 'Chart Patterns', icon: '△', desc: 'Head & Shoulders, Double Tops/Bottoms, Triangles, Flags & Wedges.', pageKey: 'chart-patterns' },
    { id: 'Smart Money Concepts', title: 'Smart Money Concepts', icon: '◈', desc: 'Fair Value Gaps, Order Blocks, BOS, CHoCH, Liquidity & Inducement.', pageKey: 'smart-money' },
    { id: 'Price Action', title: 'Price Action', icon: '↗', desc: 'Support/Resistance, Breakouts, Retests, False Breakouts & Trends.', pageKey: 'price-action' },
    { id: 'Market Structure', title: 'Market Structure', icon: '▥', desc: 'Swing structure, Internal vs External breaks, MSS & Ranges.', pageKey: 'market-structure' },
  ];

  // Sort scenarios so categories appear in A -> F order
  const catOrder = new Map(CATEGORIES.map((c, idx) => [c.id, idx]));
  all.sort((a, b) => (catOrder.get(a.category) ?? 99) - (catOrder.get(b.category) ?? 99));

  window.ACADEMY_REGISTRY = {
    CATEGORIES,
    scenarios: all,
    getById: (id) => all.find(s => s.id === id) || null,
    getByCategory: (cat) => all.filter(s => s.category === cat),
    getFeatured: () => all.filter(s => s.featured),
    search: (q = '', category = 'ALL', difficulty = 'ALL') => {
      const term = q.trim().toLowerCase();
      return all.filter(s => {
        if (category !== 'ALL' && s.category !== category) return false;
        if (difficulty !== 'ALL' && s.difficulty !== difficulty) return false;
        if (!term) return true;
        return (
          s.title.toLowerCase().includes(term) ||
          s.description.toLowerCase().includes(term) ||
          s.category.toLowerCase().includes(term)
        );
      });
    },
  };

  return all;
})();
