/* GoBull Market Academy — Predefined Scenarios Part 1:
 * Category A: Technical Indicators (12)
 * Category B: Candlestick Patterns (13)
 * Category C: Chart Patterns (13)
 */
'use strict';

window.AcademyScenariosPart1 = (function () {
  const E = window.AcademyEngine;

  // Helper to construct a scenario with computed dynamic annotation levels from its own dataset
  function makeScenario(cfg) {
    const dataset = E.buildScenarioCandles({
      id: cfg.id,
      basePrice: cfg.basePrice || 1000,
      stepSec: cfg.stepSec || 300,
      baseVolume: cfg.baseVolume || 42000,
      phases: cfg.phases,
      candlePatches: cfg.candlePatches || {},
    });
    const annotations = typeof cfg.buildAnnotations === 'function' ? cfg.buildAnnotations(dataset) : (cfg.annotations || []);
    return {
      id: cfg.id,
      title: cfg.title,
      category: cfg.category,
      difficulty: cfg.difficulty,
      estimatedMinutes: cfg.estimatedMinutes || 5,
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

  // ==================== CATEGORY A: TECHNICAL INDICATORS (12) ====================
  const indicators = [
    makeScenario({
      id: 'rsi-overbought',
      title: 'RSI Overbought Condition',
      category: 'Technical Indicators',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1240,
      indicators: ['RSI'],
      initialVisible: 26,
      description: 'Observe how RSI(14) rises above 70 during a sharp rally and signals stretched bullish momentum.',
      objectives: ['Identify RSI crossing above 70', 'Distinguish strong momentum from immediate reversal', 'Observe pullback once buying exhausts'],
      initialConditions: 'Price begins in a steady base before accelerating into an extended upward impulse.',
      conceptExplanation: 'The Relative Strength Index (RSI) measures the speed and magnitude of recent price gains versus losses on a 0–100 scale. Readings above 70 indicate an overbought condition where price has risen rapidly.',
      whatToObserve: 'Watch the RSI(14) sub-pane climb above the dashed 70 line while candles print upper wicks near the peak.',
      phases: [
        { bars: 20, drift: 0.0005, vol: 0.003 },
        { bars: 24, drift: 0.0045, vol: 0.0035, volMult: 1.4 },
        { bars: 10, drift: 0.001, vol: 0.004, wickTop: 2.0 },
        { bars: 18, drift: -0.0032, vol: 0.0035, volMult: 1.2 },
      ],
      buildAnnotations: (ds) => {
        const pk = swingHigh(ds, 38, 55);
        return [
          { type: 'zone', pane: 'rsi', fromVal: 70, toVal: 100, color: 'rgba(252,111,134,0.14)', label: 'Overbought (>70)', revealAt: 26 },
          { type: 'marker', index: pk.index, price: pk.price, position: 'above', color: '#fc6f86', text: 'Overbought Peak', revealAt: pk.index },
        ];
      },
      milestones: [
        { candleIndex: 20, title: 'Momentum Acceleration', text: 'Buyers step in aggressively with rising volume, pushing price higher.' },
        { candleIndex: 36, title: 'RSI Enters Overbought (>70)', text: 'RSI crosses above 70. Overbought does not mean instant sell—trends can stay overbought.' },
        { candleIndex: 52, title: 'Exhaustion & Mean Reversion', text: 'Upper wicks appear as buyers pause; price pulls back toward equilibrium.' },
      ],
      learningPoints: ['RSI > 70 signals stretched upside momentum, not an automatic short signal.', 'Combine overbought readings with price rejection wicks or resistance.', 'Strong trends can keep RSI above 70 for multiple bars.'],
      expectedOutcome: 'Understand how RSI > 70 reflects momentum exhaustion and precedes consolidation or pullback.',
    }),

    makeScenario({
      id: 'rsi-oversold',
      title: 'RSI Oversold Condition',
      category: 'Technical Indicators',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1480,
      indicators: ['RSI'],
      initialVisible: 26,
      description: 'Watch RSI(14) drop below 30 during heavy selling and stabilize before a relief bounce.',
      objectives: ['Identify RSI below 30', 'Spot seller exhaustion wicks', 'Avoid catching a falling knife too early'],
      initialConditions: 'Market trades sideways before a steep sell-off drives momentum into oversold territory.',
      conceptExplanation: 'When RSI falls below 30, recent downward moves have been unusually sharp relative to recent candles. It highlights stretched selling pressure that often invites profit-taking or bargain buying.',
      whatToObserve: 'Track RSI dipping under 30 and watch for lower wicks showing buyers absorbing supply.',
      phases: [
        { bars: 20, drift: -0.0004, vol: 0.003 },
        { bars: 24, drift: -0.0044, vol: 0.0035, volMult: 1.5 },
        { bars: 8, drift: -0.0005, vol: 0.004, wickBot: 2.1 },
        { bars: 20, drift: 0.0032, vol: 0.0032, volMult: 1.3 },
      ],
      buildAnnotations: (ds) => {
        const lw = swingLow(ds, 38, 54);
        return [
          { type: 'zone', pane: 'rsi', fromVal: 0, toVal: 30, color: 'rgba(56,217,173,0.14)', label: 'Oversold (<30)', revealAt: 26 },
          { type: 'marker', index: lw.index, price: lw.price, position: 'below', color: '#38d9ad', text: 'Oversold Base', revealAt: lw.index },
        ];
      },
      milestones: [
        { candleIndex: 22, title: 'Selling Wave Begins', text: 'Consistent red candles push RSI downward.' },
        { candleIndex: 38, title: 'RSI Below 30 (Oversold)', text: 'Selling is stretched; wait for stabilization before assuming a bounce.' },
        { candleIndex: 52, title: 'Relief Bounce', text: 'Lower wicks form and buyers drive a recovery back toward prior balance.' },
      ],
      learningPoints: ['Oversold (<30) warns that selling pressure is extended.', 'Wait for candle stabilization rather than buying blindly on the first touch of 30.'],
      expectedOutcome: 'Recognize oversold RSI conditions and confirm with stabilizing price action.',
    }),

    makeScenario({
      id: 'rsi-bullish-divergence',
      title: 'RSI Bullish Divergence',
      category: 'Technical Indicators',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      featured: true,
      basePrice: 1120,
      indicators: ['RSI'],
      initialVisible: 32,
      description: 'Understand how price can print a lower low while RSI prints a higher low, signaling fading bearish momentum.',
      objectives: ['Compare price swing lows with RSI swing lows', 'Spot weakening downside momentum', 'Confirm reversal with bullish follow-through'],
      initialConditions: 'A persistent downtrend makes a sharp first swing low, bounces briefly, then sweeps lower.',
      conceptExplanation: 'Bullish divergence occurs when price makes a lower low, but the RSI oscillator makes a higher low. This shows that sellers are losing strength even though price dipped slightly further.',
      whatToObserve: 'Look at the two swing lows on price versus the two corresponding troughs on the RSI(14) pane.',
      phases: [
        { bars: 18, drift: -0.001, vol: 0.0028 },
        { bars: 14, drift: -0.005, vol: 0.0032, volMult: 1.5 }, // Low 1 around bar 31
        { bars: 11, drift: 0.0032, vol: 0.0028 }, // Bounce
        { bars: 14, drift: -0.0032, vol: 0.0024, volMult: 0.9 }, // Lower low 2 around bar 56 with weaker momentum
        { bars: 18, drift: 0.004, vol: 0.0032, volMult: 1.4 }, // Reversal up
      ],
      buildAnnotations: (ds) => {
        const l1 = swingLow(ds, 24, 36);
        const l2 = swingLow(ds, 48, 60);
        return [
          { type: 'trendline', x1: l1.index, y1: l1.price, x2: l2.index, y2: l2.price, color: '#fc6f86', label: 'Lower Low (Price)', revealAt: l2.index },
          { type: 'marker', index: l1.index, price: l1.price, position: 'below', color: '#f6c77c', text: 'Low 1', revealAt: l1.index },
          { type: 'marker', index: l2.index, price: l2.price, position: 'below', color: '#38d9ad', text: 'Lower Low + Higher RSI', revealAt: l2.index },
        ];
      },
      milestones: [
        { candleIndex: 31, title: 'First Swing Low', text: 'Strong selling pushes price down and RSI into deep oversold territory.' },
        { candleIndex: 42, title: 'Temporary Relief Bounce', text: 'Price rebounds modestly, resetting RSI upward before another down leg.' },
        { candleIndex: 55, title: 'Bullish Divergence Forms', text: 'Price makes a lower low, yet RSI holds higher—selling momentum is weakening.' },
        { candleIndex: 66, title: 'Bullish Confirmation', text: 'Buyers step in and break short-term structure upward.' },
      ],
      learningPoints: ['Divergence measures momentum loss, not an instant bottom.', 'Always wait for a bullish candle or structure break to confirm divergence.'],
      expectedOutcome: 'Spot bullish momentum divergence between price lows and RSI lows.',
      challenge: {
        pauseAt: 56,
        question: 'Price just printed a lower low while RSI formed a higher low. What do you think happens next?',
        options: [
          'Bullish reversal develops as selling momentum fades',
          'Immediate vertical crash with zero bounce',
          'Trading halts permanently',
          'RSI resets to 100 in one candle',
        ],
        correctIndex: 0,
        revealExplanation: 'Because downside momentum weakened (higher RSI low), buyers stepped in and drove a sustained bullish reversal.',
        alternativesExplanation: 'In live markets, divergence can occasionally fail during macro sell-offs if sellers re-accelerate—which is why confirmation candles matter.',
      },
    }),

    makeScenario({
      id: 'rsi-bearish-divergence',
      title: 'RSI Bearish Divergence',
      category: 'Technical Indicators',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 950,
      indicators: ['RSI'],
      initialVisible: 32,
      description: 'See how price making a higher high on weaker RSI momentum warns of an upcoming bearish turn.',
      objectives: ['Compare price highs with RSI highs', 'Identify buyer exhaustion', 'Spot the subsequent breakdown'],
      initialConditions: 'An uptrend accelerates to an initial peak, pulls back, and pushes to a marginal higher high.',
      conceptExplanation: 'Bearish divergence appears when price reaches a higher high while RSI records a lower high. It signals that buying pressure behind the new high is weaker than the prior push.',
      whatToObserve: 'Compare the first peak around candle 31 with the second higher peak around candle 56 and inspect RSI.',
      phases: [
        { bars: 18, drift: 0.0012, vol: 0.0028 },
        { bars: 14, drift: 0.0052, vol: 0.0032, volMult: 1.5 },
        { bars: 11, drift: -0.003, vol: 0.0026 },
        { bars: 14, drift: 0.0028, vol: 0.0022, volMult: 0.85 },
        { bars: 18, drift: -0.0042, vol: 0.0032, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => {
        const h1 = swingHigh(ds, 24, 36);
        const h2 = swingHigh(ds, 48, 60);
        return [
          { type: 'trendline', x1: h1.index, y1: h1.price, x2: h2.index, y2: h2.price, color: '#38d9ad', label: 'Higher High (Price)', revealAt: h2.index },
          { type: 'marker', index: h1.index, price: h1.price, position: 'above', color: '#f6c77c', text: 'High 1', revealAt: h1.index },
          { type: 'marker', index: h2.index, price: h2.price, position: 'above', color: '#fc6f86', text: 'Bearish Divergence', revealAt: h2.index },
        ];
      },
      milestones: [
        { candleIndex: 31, title: 'Strong Initial Peak', text: 'Momentum is strong and RSI hits a high reading.' },
        { candleIndex: 55, title: 'Lower RSI Peak on Higher Price', text: 'Price edges to a new high, but RSI fails to match its prior peak.' },
        { candleIndex: 66, title: 'Sellers Take Control', text: 'Momentum rolls over and price breaks downward.' },
      ],
      learningPoints: ['Bearish divergence warns of fading buyer strength.', 'Confirmation comes when price breaks below the intervening pullback low.'],
      expectedOutcome: 'Identify bearish RSI divergence and wait for price breakdown confirmation.',
    }),

    makeScenario({
      id: 'macd-bullish-crossover',
      title: 'MACD Bullish Crossover',
      category: 'Technical Indicators',
      difficulty: 'Beginner',
      estimatedMinutes: 6,
      basePrice: 1180,
      indicators: ['MACD', 'EMA9', 'EMA21'],
      initialVisible: 36,
      description: 'Watch the MACD line cross above the Signal line as histogram bars flip positive.',
      objectives: ['Read MACD line vs Signal line', 'Interpret histogram expansion', 'Understand MACD warm-up lag'],
      initialConditions: 'Market drifts lower for 35 bars, allowing MACD(12,26,9) to warm up before momentum shifts.',
      conceptExplanation: 'MACD tracks the difference between 12-period and 26-period EMAs. When the MACD line crosses above its 9-period Signal line, short-term momentum is turning bullish.',
      whatToObserve: 'Monitor the MACD sub-pane below the chart for the teal MACD line crossing above the gold Signal line.',
      phases: [
        { bars: 36, drift: -0.0018, vol: 0.0028 },
        { bars: 10, drift: 0.0005, vol: 0.0022 },
        { bars: 28, drift: 0.0036, vol: 0.003, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => [
        { type: 'marker', index: 46, price: ds[46].low, position: 'below', color: '#3ce1bd', text: 'MACD Bullish Cross', revealAt: 48 },
      ],
      milestones: [
        { candleIndex: 34, title: 'MACD Warm-Up Complete', text: 'MACD(12,26,9) requires 34 candles before all lines and histogram values stabilize.' },
        { candleIndex: 47, title: 'Bullish Crossover', text: 'MACD line crosses above Signal line and histogram turns positive.' },
        { candleIndex: 64, title: 'Trend Expansion', text: 'Positive histogram bars expand as upward momentum accelerates.' },
      ],
      learningPoints: ['MACD is a trend-following momentum indicator and lags slightly.', 'Crossovers work best after a clear base or near support.'],
      expectedOutcome: 'Read MACD bullish crossovers and histogram momentum expansion.',
    }),

    makeScenario({
      id: 'macd-bearish-crossover',
      title: 'MACD Bearish Crossover',
      category: 'Technical Indicators',
      difficulty: 'Beginner',
      estimatedMinutes: 6,
      basePrice: 1320,
      indicators: ['MACD'],
      initialVisible: 36,
      description: 'Observe the MACD line crossing below the Signal line as bullish momentum fades.',
      objectives: ['Spot MACD bearish crossover', 'Track shrinking positive histogram bars', 'Confirm downward follow-through'],
      initialConditions: 'Price rallies steadily during warm-up before stalling and rolling over.',
      conceptExplanation: 'A MACD bearish crossover occurs when the faster MACD line drops below the slower Signal line, indicating weakening upside momentum and potential downside continuation.',
      whatToObserve: 'Watch the histogram shrink toward zero and flip negative as the MACD line crosses downward.',
      phases: [
        { bars: 36, drift: 0.0018, vol: 0.0028 },
        { bars: 8, drift: -0.0004, vol: 0.0025 },
        { bars: 28, drift: -0.0036, vol: 0.003, volMult: 1.35 },
      ],
      buildAnnotations: (ds) => [
        { type: 'marker', index: 45, price: ds[45].high, position: 'above', color: '#fc6f86', text: 'MACD Bearish Cross', revealAt: 47 },
      ],
      milestones: [
        { candleIndex: 38, title: 'Momentum Topping', text: 'Histogram bars begin shrinking even while price hovers near highs.' },
        { candleIndex: 46, title: 'Bearish Crossover', text: 'MACD crosses below Signal; sellers gain control.' },
      ],
      learningPoints: ['Shrinking histogram bars often warn of a crossover before it happens.', 'Avoid relying on MACD crossovers in tight sideways chop.'],
      expectedOutcome: 'Recognize MACD bearish crossovers and histogram momentum shifts.',
    }),

    makeScenario({
      id: 'ema-9-21-bullish-crossover',
      title: 'EMA 9/21 Bullish Crossover',
      category: 'Technical Indicators',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      featured: true,
      basePrice: 880,
      indicators: ['EMA9', 'EMA21'],
      initialVisible: 25,
      description: 'Track how the fast 9 EMA crosses above the slower 21 EMA to signal an emerging uptrend.',
      objectives: ['Understand fast vs slow EMAs', 'Identify golden-style short-term crossover', 'Observe dynamic support at the 9/21 EMA'],
      initialConditions: 'Price trends softly downward with EMA 9 below EMA 21 before buyers reverse control.',
      conceptExplanation: 'Exponential Moving Averages give more weight to recent candles. When the 9 EMA crosses above the 21 EMA, recent average price has overtaken the medium-term average.',
      whatToObserve: 'Watch the teal 9 EMA curve cross above the gold 21 EMA and act as dynamic support on pullbacks.',
      phases: [
        { bars: 26, drift: -0.0016, vol: 0.0025 },
        { bars: 20, drift: 0.0038, vol: 0.003, volMult: 1.35 },
        { bars: 8, drift: -0.0012, vol: 0.0022 },
        { bars: 20, drift: 0.0035, vol: 0.003, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => [
        { type: 'marker', index: 33, price: ds[33].low, position: 'below', color: '#3ce1bd', text: '9 EMA > 21 EMA', revealAt: 34 },
        { type: 'marker', index: 53, price: ds[53].low, position: 'below', color: '#8ba9ff', text: 'EMA Pullback Support', revealAt: 54 },
      ],
      milestones: [
        { candleIndex: 25, title: 'Downtrend Phase', text: 'EMA 9 stays below EMA 21 as sellers control momentum.' },
        { candleIndex: 34, title: '9/21 Bullish Crossover', text: '9 EMA crosses above 21 EMA—trend bias shifts bullish.' },
        { candleIndex: 53, title: 'Dynamic Support Bounce', text: 'Price pulls back to the EMA zone and resumes higher.' },
      ],
      learningPoints: ['EMA crossovers confirm trend shifts after the turn begins.', 'Pullbacks into the 9/21 EMA zone often offer structured continuation entries.'],
      expectedOutcome: 'Use 9/21 EMA crossovers to identify trend direction and dynamic support.',
    }),

    makeScenario({
      id: 'ema-9-21-bearish-crossover',
      title: 'EMA 9/21 Bearish Crossover',
      category: 'Technical Indicators',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1090,
      indicators: ['EMA9', 'EMA21'],
      initialVisible: 25,
      description: 'Observe the fast 9 EMA crossing below the 21 EMA as sellers take over trend control.',
      objectives: ['Spot bearish EMA crossover', 'See EMAs act as dynamic resistance', 'Track sustained lower highs'],
      initialConditions: 'An initial bullish drift loses steam and rolls over beneath both EMAs.',
      conceptExplanation: 'When the 9 EMA crosses below the 21 EMA, short-term price action has weakened beneath the medium-term average, often marking the start of a bearish leg.',
      whatToObserve: 'Notice how rallies after the crossover stall near the 9/21 EMA ribbon.',
      phases: [
        { bars: 26, drift: 0.0018, vol: 0.0025 },
        { bars: 20, drift: -0.0036, vol: 0.003, volMult: 1.35 },
        { bars: 8, drift: 0.0012, vol: 0.0022 },
        { bars: 20, drift: -0.0035, vol: 0.003, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => [
        { type: 'marker', index: 34, price: ds[34].high, position: 'above', color: '#fc6f86', text: '9 EMA < 21 EMA', revealAt: 35 },
      ],
      milestones: [
        { candleIndex: 34, title: 'Bearish Crossover', text: '9 EMA crosses below 21 EMA as selling accelerates.' },
        { candleIndex: 53, title: 'EMA Resistance Rejection', text: 'Bounce stalls right at the descending EMAs before dropping further.' },
      ],
      learningPoints: ['In downtrends, moving averages frequently act as dynamic resistance.', 'Crossovers work poorly in flat, choppy ranges.'],
      expectedOutcome: 'Identify bearish EMA crossovers and dynamic resistance rejections.',
    }),

    makeScenario({
      id: 'ema-200-rejection',
      title: 'Price Rejection at 200 EMA',
      category: 'Technical Indicators',
      difficulty: 'Intermediate',
      estimatedMinutes: 7,
      basePrice: 1620,
      indicators: ['EMA200'],
      initialVisible: 205,
      description: 'Watch how institutional trend traders respect the 200 EMA as major dynamic resistance.',
      objectives: ['Understand the 200-period warm-up', 'Spot long upper rejection wicks at the 200 EMA', 'Align with the broader trend'],
      initialConditions: '205 bars of prior downtrend establish the 200 EMA above current price before a counter-trend rally tests it.',
      conceptExplanation: 'The 200 EMA is widely watched as a long-term trend filter. In a downtrend, rallies up to the 200 EMA often meet heavy supply and sharp rejection.',
      whatToObserve: 'Watch price climb into the 200 EMA line and print rejection wicks before resuming downward.',
      phases: [
        { bars: 205, drift: -0.0007, vol: 0.0024 },
        { bars: 18, drift: 0.0042, vol: 0.0028, volMult: 1.2 },
        { bars: 4, drift: -0.0005, vol: 0.003, wickTop: 2.4 },
        { bars: 20, drift: -0.0035, vol: 0.0032, volMult: 1.45 },
      ],
      buildAnnotations: (ds) => {
        const pk = swingHigh(ds, 216, 228);
        return [
          { type: 'marker', index: pk.index, price: pk.price, position: 'above', color: '#fc6f86', text: '200 EMA Rejection', revealAt: pk.index },
        ];
      },
      milestones: [
        { candleIndex: 205, title: '200 EMA Established', text: 'With 200+ candles calculated, the 200 EMA slopes downward above price.' },
        { candleIndex: 223, title: 'Test & Rejection at 200 EMA', text: 'Counter-trend rally meets sellers right at the 200 EMA.' },
        { candleIndex: 238, title: 'Downtrend Resumes', text: 'Rejection confirms the primary bearish trend remains intact.' },
      ],
      learningPoints: ['200 EMA requires 200 candles to initialize accurately.', 'Counter-trend rallies into the 200 EMA often face strong institutional selling.'],
      expectedOutcome: 'Recognize 200 EMA as a major dynamic support/resistance benchmark.',
    }),

    makeScenario({
      id: 'bollinger-squeeze',
      title: 'Bollinger Band Squeeze',
      category: 'Technical Indicators',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1050,
      indicators: ['BB'],
      initialVisible: 24,
      description: 'Observe Bollinger Bands contracting tightly during low volatility before an explosive expansion.',
      objectives: ['Recognize band contraction (squeeze)', 'Understand volatility cycles', 'Wait for directional band expansion'],
      initialConditions: 'Moderate volatility fades into a tight, narrow horizontal range.',
      conceptExplanation: 'Bollinger Bands expand when volatility rises and contract when volatility shrinks. A tight squeeze signals compressed energy that frequently precedes a sharp directional move.',
      whatToObserve: 'Watch the upper and lower Bollinger Bands pinch inward during the tight range, then flare outward on expansion.',
      phases: [
        { bars: 20, drift: 0.0002, vol: 0.0045 },
        { bars: 24, drift: 0.0001, vol: 0.0011, volMult: 0.6 },
        { bars: 22, drift: 0.0048, vol: 0.0038, volMult: 1.8 },
      ],
      buildAnnotations: (ds) => {
        const lo = swingLow(ds, 22, 42).price;
        const hi = swingHigh(ds, 22, 42).price;
        return [
          { type: 'zone', pane: 'price', fromIdx: 22, toIdx: 43, fromVal: lo, toVal: hi, color: 'rgba(139,169,255,0.14)', label: 'Volatility Squeeze', revealAt: 34 },
          { type: 'marker', index: 45, price: ds[45].close, position: 'above', color: '#3ce1bd', text: 'Expansion Breakout', revealAt: 46 },
        ];
      },
      milestones: [
        { candleIndex: 25, title: 'Volatility Contraction', text: 'Candle ranges shrink and the Bollinger Bands begin pinching together.' },
        { candleIndex: 42, title: 'Peak Squeeze', text: 'Bands are at their narrowest—a breakout is imminent, though direction is not yet known.' },
        { candleIndex: 48, title: 'Band Expansion', text: 'Strong volume candle breaks outside the upper band, launching a trend move.' },
      ],
      learningPoints: ['A squeeze predicts volatility expansion, not direction by itself.', 'Wait for a strong close outside the band with volume to confirm direction.'],
      expectedOutcome: 'Identify low-volatility Bollinger Squeezes and spot the ensuing expansion.',
    }),

    makeScenario({
      id: 'bollinger-breakout',
      title: 'Bollinger Band Breakout',
      category: 'Technical Indicators',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      basePrice: 990,
      indicators: ['BB'],
      initialVisible: 22,
      description: 'Learn how price breaking above the upper Bollinger Band with volume can "walk the band" in a strong trend.',
      objectives: ['Distinguish band breakout from mean-reversion', 'Observe "walking the band"', 'Watch middle band (20 SMA) as trailing support'],
      initialConditions: 'Price consolidates near the 20 SMA middle band before buyers break out.',
      conceptExplanation: 'Many beginners assume touching the upper Bollinger Band always means sell. In a strong breakout, price can ride ("walk") the upper band while the middle 20 SMA acts as support.',
      whatToObserve: 'Notice how candles hug the upper band during the impulse and find support at the middle band.',
      phases: [
        { bars: 24, drift: 0.0002, vol: 0.0022 },
        { bars: 18, drift: 0.0046, vol: 0.003, volMult: 1.7 },
        { bars: 8, drift: -0.0014, vol: 0.0022 },
        { bars: 16, drift: 0.0038, vol: 0.003, volMult: 1.4 },
      ],
      buildAnnotations: (ds) => [
        { type: 'marker', index: 26, price: ds[26].high, position: 'above', color: '#3ce1bd', text: 'Upper Band Breakout', revealAt: 27 },
        { type: 'marker', index: 49, price: ds[49].low, position: 'below', color: '#f6c77c', text: '20 SMA Mid-Band Support', revealAt: 50 },
      ],
      milestones: [
        { candleIndex: 26, title: 'Breakout Above Upper Band', text: 'Volume surges as price closes outside the upper band.' },
        { candleIndex: 36, title: 'Walking the Band', text: 'Price continues hugging the upper band rather than immediately reversing.' },
        { candleIndex: 49, title: 'Middle Band Retest', text: 'Pullback holds at the 20 SMA middle band before resuming higher.' },
      ],
      learningPoints: ['Upper band touches in strong trends mean strength, not automatic overbought.', 'The 20 SMA middle band often serves as pullback support during trends.'],
      expectedOutcome: 'Differentiate trend-following band breakouts from range-bound mean reversion.',
    }),

    makeScenario({
      id: 'vwap-support-resistance',
      title: 'VWAP Support and Resistance',
      category: 'Technical Indicators',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1410,
      indicators: ['VWAP'],
      initialVisible: 22,
      description: 'See how Volume Weighted Average Price (VWAP) acts as dynamic intraday support and resistance.',
      objectives: ['Understand volume-weighted fair value', 'Spot VWAP bounce in uptrend', 'Observe VWAP flip from support to resistance'],
      initialConditions: 'An intraday session opens with an upward drive, pulls back to VWAP, bounces, and later breaks below VWAP.',
      conceptExplanation: 'VWAP computes the average price weighted by volume. Institutions frequently benchmark executions against VWAP, making it a key dynamic magnet and support/resistance level.',
      whatToObserve: 'Track the gold/blue VWAP curve: first supporting pullbacks, then rejecting price once broken.',
      phases: [
        { bars: 18, drift: 0.0032, vol: 0.003, volMult: 1.4 },
        { bars: 10, drift: -0.0028, vol: 0.0024, volMult: 0.9 },
        { bars: 14, drift: 0.0026, vol: 0.003, volMult: 1.3 },
        { bars: 14, drift: -0.0038, vol: 0.0032, volMult: 1.5 },
        { bars: 6, drift: 0.0018, vol: 0.0024 },
        { bars: 12, drift: -0.0032, vol: 0.003, volMult: 1.3 },
      ],
      buildAnnotations: (ds) => [
        { type: 'marker', index: 28, price: ds[28].low, position: 'below', color: '#38d9ad', text: 'VWAP Support Bounce', revealAt: 29 },
        { type: 'marker', index: 61, price: ds[61].high, position: 'above', color: '#fc6f86', text: 'VWAP Resistance Flip', revealAt: 62 },
      ],
      milestones: [
        { candleIndex: 28, title: 'VWAP Support Hold', text: 'Pullback finds institutional buyers right at VWAP.' },
        { candleIndex: 52, title: 'Breakdown Below VWAP', text: 'Heavy selling drives price beneath VWAP.' },
        { candleIndex: 61, title: 'VWAP Acts as Resistance', text: 'Rebound stalls at VWAP, confirming bearish intraday shift.' },
      ],
      learningPoints: ['Above VWAP generally favors buyers; below VWAP favors sellers.', 'Broken VWAP support frequently flips into resistance.'],
      expectedOutcome: 'Use VWAP as a dynamic intraday fair-value benchmark.',
    }),
  ];

  // ==================== CATEGORY B: CANDLESTICK PATTERNS (13) ====================
  const candlesticks = [
    makeScenario({
      id: 'candle-doji',
      title: 'Doji',
      category: 'Candlestick Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      basePrice: 1000,
      indicators: ['EMA21'],
      initialVisible: 18,
      description: 'Learn how a Doji candle reflects equilibrium and indecision between buyers and sellers.',
      objectives: ['Identify open ≈ close with upper/lower wicks', 'Recognize indecision after a trend move', 'Wait for next-candle confirmation'],
      initialConditions: 'A steady rally slows down as price reaches a psychological ceiling.',
      conceptExplanation: 'A Doji forms when the open and close are virtually identical, leaving a thin horizontal line with upper and lower shadows. It signals indecision.',
      whatToObserve: 'Watch candle #31 print a tiny body with balanced wicks after an upward run, followed by bearish confirmation.',
      phases: [
        { bars: 30, drift: 0.0028, vol: 0.0028, volMult: 1.2 },
        { bars: 1, drift: 0, vol: 0.002 },
        { bars: 20, drift: -0.0026, vol: 0.003, volMult: 1.25 },
      ],
      candlePatches: {
        30: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 0.1, high: c.open + 14, low: c.open - 14, volume: c.volume * 1.4 }) },
      },
      buildAnnotations: (ds) => [
        { type: 'candle_highlight', index: 30, color: '#f6c77c', label: 'Doji (Indecision)', revealAt: 30 },
      ],
      milestones: [
        { candleIndex: 25, title: 'Preceding Uptrend', text: 'Buyers push price steadily higher into resistance.' },
        { candleIndex: 30, title: 'Doji Formation', text: 'Open and close finish almost equal—neither side won the bar.' },
        { candleIndex: 33, title: 'Confirmation Candle', text: 'Bearish follow-through confirms the Doji marked a pause/reversal.' },
      ],
      learningPoints: ['A Doji alone means indecision, not an automatic reversal.', 'Context and the following confirmation candle determine direction.'],
      expectedOutcome: 'Spot Doji indecision candles and wait for confirmation.',
    }),

    makeScenario({
      id: 'candle-hammer',
      title: 'Hammer',
      category: 'Candlestick Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      basePrice: 1200,
      indicators: ['EMA9'],
      initialVisible: 18,
      description: 'Observe a classic Hammer candle rejecting lower prices at the bottom of a downtrend.',
      objectives: ['Recognize small upper body + long lower wick', 'Understand intrabar seller rejection', 'Confirm reversal with next bullish candle'],
      initialConditions: 'Price slides steadily downward into a demand area.',
      conceptExplanation: 'A Hammer has a small real body near the top of the candle and a long lower wick (at least 2× the body). Sellers pushed price down sharply, but buyers forced it back near the open.',
      whatToObserve: 'Look at candle #30 where a long lower shadow rejects lower prices.',
      phases: [
        { bars: 29, drift: -0.003, vol: 0.0028, volMult: 1.2 },
        { bars: 1, drift: 0, vol: 0.002 },
        { bars: 22, drift: 0.0032, vol: 0.003, volMult: 1.4 },
      ],
      candlePatches: {
        29: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 3.2, high: c.open + 4.5, low: c.open - 22, volume: c.volume * 1.8 }) },
      },
      buildAnnotations: (ds) => [
        { type: 'candle_highlight', index: 29, color: '#38d9ad', label: 'Hammer', revealAt: 29 },
      ],
      milestones: [
        { candleIndex: 22, title: 'Downtrend Pressure', text: 'Sellers control the move downward.' },
        { candleIndex: 29, title: 'Hammer Forms', text: 'Long lower wick shows aggressive buying absorption at the lows.' },
        { candleIndex: 32, title: 'Bullish Follow-Through', text: 'Next candle closes higher, confirming buyer control.' },
      ],
      learningPoints: ['Hammers must appear after a decline to be meaningful.', 'The longer the lower wick, the stronger the rejection of lower prices.'],
      expectedOutcome: 'Identify Hammer reversal candles in downtrends.',
    }),

    makeScenario({
      id: 'candle-inverted-hammer',
      title: 'Inverted Hammer',
      category: 'Candlestick Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      basePrice: 1150,
      indicators: [],
      initialVisible: 18,
      description: 'See how an Inverted Hammer shows early buying attempts after a downtrend.',
      objectives: ['Identify small lower body + long upper wick after a decline', 'Distinguish Inverted Hammer from Shooting Star by trend context'],
      initialConditions: 'Market has been falling steadily.',
      conceptExplanation: 'An Inverted Hammer forms after a downtrend with a small body near the bottom and a long upper shadow. Buyers tested higher prices; if the next bar confirms upward, a reversal often follows.',
      whatToObserve: 'Observe candle #30 at the bottom of the decline.',
      phases: [
        { bars: 29, drift: -0.0028, vol: 0.0028 },
        { bars: 1, drift: 0, vol: 0.002 },
        { bars: 22, drift: 0.003, vol: 0.003, volMult: 1.35 },
      ],
      candlePatches: {
        29: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 2.8, high: c.open + 21, low: c.open - 1.5, volume: c.volume * 1.6 }) },
      },
      buildAnnotations: () => [{ type: 'candle_highlight', index: 29, color: '#3ce1bd', label: 'Inverted Hammer', revealAt: 29 }],
      milestones: [
        { candleIndex: 29, title: 'Inverted Hammer', text: 'Buyers test higher intrabar after a sustained decline.' },
        { candleIndex: 31, title: 'Confirmation Bar', text: 'Bullish close above the Inverted Hammer body confirms the turn.' },
      ],
      learningPoints: ['Shape is identical to Shooting Star—context (downtrend vs uptrend) defines it.', 'Always wait for a bullish confirmation candle.'],
      expectedOutcome: 'Distinguish Inverted Hammer by its downtrend context.',
    }),

    makeScenario({
      id: 'candle-shooting-star',
      title: 'Shooting Star',
      category: 'Candlestick Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      basePrice: 980,
      indicators: [],
      initialVisible: 18,
      description: 'Spot a bearish Shooting Star rejecting higher prices at the top of an uptrend.',
      objectives: ['Recognize small lower body + long upper wick at highs', 'Read supply rejection at resistance'],
      initialConditions: 'A strong uptrend pushes price into overhead supply.',
      conceptExplanation: 'A Shooting Star appears after an advance. Buyers spiked price sharply upward, but sellers overwhelmed them and drove the close back near the low.',
      whatToObserve: 'Look for the long upper wick at candle #30 followed by bearish continuation.',
      phases: [
        { bars: 29, drift: 0.003, vol: 0.0028 },
        { bars: 1, drift: 0, vol: 0.002 },
        { bars: 22, drift: -0.0032, vol: 0.003, volMult: 1.45 },
      ],
      candlePatches: {
        29: { fn: (c) => ({ time: c.time, open: c.open, close: c.open - 3.0, high: c.open + 22, low: c.open - 4.2, volume: c.volume * 1.8 }) },
      },
      buildAnnotations: () => [{ type: 'candle_highlight', index: 29, color: '#fc6f86', label: 'Shooting Star', revealAt: 29 }],
      milestones: [
        { candleIndex: 29, title: 'Shooting Star', text: 'Long upper shadow shows sharp rejection of higher prices.' },
        { candleIndex: 32, title: 'Bearish Confirmation', text: 'Price breaks below the Shooting Star low.' },
      ],
      learningPoints: ['Shooting Stars are bearish reversal warnings after uptrends.', 'Volume spike on the wick adds conviction.'],
      expectedOutcome: 'Identify Shooting Star supply rejections at market tops.',
    }),

    makeScenario({
      id: 'candle-hanging-man',
      title: 'Hanging Man',
      category: 'Candlestick Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      basePrice: 1050,
      indicators: [],
      initialVisible: 18,
      description: 'Understand how a Hammer-shaped candle at the top of an uptrend becomes a bearish Hanging Man.',
      objectives: ['Contrast Hanging Man (uptrend) vs Hammer (downtrend)', 'Require bearish confirmation candle'],
      initialConditions: 'Price has rallied consistently for 29 bars.',
      conceptExplanation: 'A Hanging Man has a small body near the top and a long lower wick, appearing after an uptrend. It reveals that sellers were able to push price down sharply intrabar, warning of fragile demand.',
      whatToObserve: 'Watch candle #30 form after the rally, then see the next candle confirm downward.',
      phases: [
        { bars: 29, drift: 0.0029, vol: 0.0026 },
        { bars: 1, drift: 0, vol: 0.002 },
        { bars: 22, drift: -0.003, vol: 0.003, volMult: 1.4 },
      ],
      candlePatches: {
        29: { fn: (c) => ({ time: c.time, open: c.open, close: c.open - 2.4, high: c.open + 1.5, low: c.open - 20, volume: c.volume * 1.6 }) },
      },
      buildAnnotations: () => [{ type: 'candle_highlight', index: 29, color: '#f6c77c', label: 'Hanging Man', revealAt: 29 }],
      milestones: [
        { candleIndex: 29, title: 'Hanging Man Forms', text: 'First sign of intrabar selling pressure at the highs.' },
        { candleIndex: 31, title: 'Bearish Confirmation', text: 'Next candle closes below the Hanging Man body, triggering reversal.' },
      ],
      learningPoints: ['Never short a Hanging Man without a bearish confirmation close.', 'Context determines whether a long lower wick is bullish or bearish.'],
      expectedOutcome: 'Recognize Hanging Man warnings at the end of uptrends.',
    }),

    makeScenario({
      id: 'candle-bullish-engulfing',
      title: 'Bullish Engulfing',
      category: 'Candlestick Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      featured: true,
      basePrice: 1300,
      indicators: [],
      initialVisible: 18,
      description: 'Watch a large bullish candle completely engulf the prior red candle’s body after a downtrend.',
      objectives: ['Spot two-candle bullish engulfing', 'See momentum shift in one decisive bar'],
      initialConditions: 'Sellers drive price down into support.',
      conceptExplanation: 'A Bullish Engulfing pattern consists of a small bearish candle followed by a larger bullish candle whose body completely covers the previous candle’s real body.',
      whatToObserve: 'Compare candle #29 (small red) and candle #30 (large green engulfing body).',
      phases: [
        { bars: 28, drift: -0.0028, vol: 0.0026 },
        { bars: 2, drift: 0, vol: 0.002 },
        { bars: 22, drift: 0.0034, vol: 0.003, volMult: 1.45 },
      ],
      candlePatches: {
        28: { fn: (c) => ({ time: c.time, open: c.open, close: c.open - 6, high: c.open + 2, low: c.open - 8, volume: c.volume }) },
        29: { fn: (c, _, ds) => { const p = ds[28]; return { time: c.time, open: p.close - 1.5, close: p.open + 9, high: p.open + 11, low: p.close - 3, volume: c.volume * 2.1 }; } },
      },
      buildAnnotations: () => [{ type: 'candle_highlight', index: 29, color: '#38d9ad', label: 'Bullish Engulfing', revealAt: 29 }],
      milestones: [
        { candleIndex: 28, title: 'Final Bearish Bar', text: 'Small red candle shows slowing selling momentum.' },
        { candleIndex: 29, title: 'Bullish Engulfing Bar', text: 'Buyers overwhelm sellers and engulf the prior body on strong volume.' },
      ],
      learningPoints: ['Engulfing patterns are stronger when backed by above-average volume.', 'Works best at support levels or after extended declines.'],
      expectedOutcome: 'Identify two-candle Bullish Engulfing reversals.',
      challenge: {
        pauseAt: 29,
        question: 'A strong green candle just engulfed the prior red candle at the lows. What is the highest-probability next development?',
        options: [
          'Bullish continuation as buyers follow through',
          'Instant gap down 50%',
          'Pattern disappears from history',
          'Volume drops to zero',
        ],
        correctIndex: 0,
        revealExplanation: 'The decisive engulfing bar shifted short-term order flow to buyers, leading to a sustained rally.',
        alternativesExplanation: 'In real markets, if an engulfing candle runs straight into nearby resistance, price can still stall or retest the midpoint first.',
      },
    }),

    makeScenario({
      id: 'candle-bearish-engulfing',
      title: 'Bearish Engulfing',
      category: 'Candlestick Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1020,
      indicators: [],
      initialVisible: 18,
      description: 'See a decisive red candle engulf the previous green candle’s body at the top of an uptrend.',
      objectives: ['Spot two-candle bearish engulfing', 'Observe supply overpowering demand'],
      initialConditions: 'Uptrend reaches resistance with a small bullish candle.',
      conceptExplanation: 'A Bearish Engulfing pattern forms when a small green candle is immediately followed by a large red candle whose body completely engulfs the prior body.',
      whatToObserve: 'Watch candle #30 open slightly above #29’s close and slam below #29’s open.',
      phases: [
        { bars: 28, drift: 0.0028, vol: 0.0026 },
        { bars: 2, drift: 0, vol: 0.002 },
        { bars: 22, drift: -0.0034, vol: 0.003, volMult: 1.45 },
      ],
      candlePatches: {
        28: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 6, high: c.open + 8, low: c.open - 2, volume: c.volume }) },
        29: { fn: (c, _, ds) => { const p = ds[28]; return { time: c.time, open: p.close + 1.5, close: p.open - 9, high: p.close + 3, low: p.open - 11, volume: c.volume * 2.1 }; } },
      },
      buildAnnotations: () => [{ type: 'candle_highlight', index: 29, color: '#fc6f86', label: 'Bearish Engulfing', revealAt: 29 }],
      milestones: [
        { candleIndex: 29, title: 'Bearish Engulfing', text: 'Sellers completely erase the prior bullish candle and shift momentum down.' },
      ],
      learningPoints: ['Stronger when occurring at major resistance or round numbers.', 'Look for volume expansion on the engulfing bar.'],
      expectedOutcome: 'Spot Bearish Engulfing reversal signals.',
    }),

    makeScenario({
      id: 'candle-morning-star',
      title: 'Morning Star',
      category: 'Candlestick Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      basePrice: 1250,
      indicators: [],
      initialVisible: 18,
      description: 'Explore the 3-candle Morning Star bottoming sequence: bearish bar, small star, strong bullish bar.',
      objectives: ['Recognize the 3-candle structure', 'Understand transition from selling to balance to buying'],
      initialConditions: 'Price is in a clear downtrend.',
      conceptExplanation: 'Morning Star is a 3-candle bullish reversal: (1) strong red candle, (2) small-bodied indecision "star" candle, and (3) strong green candle closing well into the first candle’s body.',
      whatToObserve: 'Track candles #28, #29, and #30 forming the bottoming trio.',
      phases: [
        { bars: 27, drift: -0.0027, vol: 0.0026 },
        { bars: 3, drift: 0, vol: 0.002 },
        { bars: 22, drift: 0.0032, vol: 0.003, volMult: 1.4 },
      ],
      candlePatches: {
        27: { fn: (c) => ({ time: c.time, open: c.open, close: c.open - 14, high: c.open + 2, low: c.open - 16, volume: c.volume * 1.4 }) },
        28: { fn: (c, _, ds) => { const p = ds[27]; return { time: c.time, open: p.close - 2, close: p.close - 0.5, high: p.close + 3, low: p.close - 6, volume: c.volume * 0.9 }; } },
        29: { fn: (c, _, ds) => { const p1 = ds[27], p2 = ds[28]; return { time: c.time, open: p2.close + 1, close: p1.open - 2, high: p1.open + 1, low: p2.close - 1, volume: c.volume * 1.9 }; } },
      },
      buildAnnotations: () => [{ type: 'candle_highlight', index: 28, color: '#38d9ad', label: 'Morning Star (3-Bar)', revealAt: 29 }],
      milestones: [
        { candleIndex: 27, title: 'Bar 1: Strong Red Candle', text: 'Bears appear firmly in control.' },
        { candleIndex: 28, title: 'Bar 2: Indecision Star', text: 'Small body shows selling pressure pausing.' },
        { candleIndex: 29, title: 'Bar 3: Bullish Confirmation', text: 'Large green candle reclaims most of Bar 1, completing the Morning Star.' },
      ],
      learningPoints: ['All 3 candles must complete before acting.', 'Stronger when Bar 3 closes above the midpoint of Bar 1.'],
      expectedOutcome: 'Identify 3-bar Morning Star bullish reversals.',
    }),

    makeScenario({
      id: 'candle-evening-star',
      title: 'Evening Star',
      category: 'Candlestick Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      basePrice: 960,
      indicators: [],
      initialVisible: 18,
      description: 'Observe the 3-candle Evening Star topping formation signaling a shift from bullish to bearish.',
      objectives: ['Recognize 3-candle Evening Star', 'See buyer exhaustion followed by strong supply'],
      initialConditions: 'A steady uptrend approaches a ceiling.',
      conceptExplanation: 'Evening Star is the bearish counterpart to Morning Star: (1) strong green candle, (2) small-bodied star at the peak, and (3) strong red candle closing deep into Bar 1.',
      whatToObserve: 'Watch candles #28–#30 at the top of the advance.',
      phases: [
        { bars: 27, drift: 0.0027, vol: 0.0026 },
        { bars: 3, drift: 0, vol: 0.002 },
        { bars: 22, drift: -0.0032, vol: 0.003, volMult: 1.4 },
      ],
      candlePatches: {
        27: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 14, high: c.open + 16, low: c.open - 2, volume: c.volume * 1.4 }) },
        28: { fn: (c, _, ds) => { const p = ds[27]; return { time: c.time, open: p.close + 2, close: p.close + 0.5, high: p.close + 6, low: p.close - 3, volume: c.volume * 0.9 }; } },
        29: { fn: (c, _, ds) => { const p1 = ds[27], p2 = ds[28]; return { time: c.time, open: p2.close - 1, close: p1.open + 2, high: p2.close + 1, low: p1.open - 1, volume: c.volume * 1.9 }; } },
      },
      buildAnnotations: () => [{ type: 'candle_highlight', index: 28, color: '#fc6f86', label: 'Evening Star (3-Bar)', revealAt: 29 }],
      milestones: [
        { candleIndex: 29, title: 'Evening Star Complete', text: 'Bar 3 slices deep into Bar 1, confirming sellers took over.' },
      ],
      learningPoints: ['Evening Stars warn of distribution at market tops.', 'Wait for Bar 3 close for confirmation.'],
      expectedOutcome: 'Spot 3-candle Evening Star reversals.',
    }),

    makeScenario({
      id: 'candle-marubozu',
      title: 'Marubozu',
      category: 'Candlestick Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      basePrice: 1080,
      indicators: [],
      initialVisible: 18,
      description: 'Learn how a Marubozu (full body, minimal/no wicks) shows total one-sided conviction.',
      objectives: ['Identify full-body conviction candle', 'Understand momentum continuation'],
      initialConditions: 'Market consolidates tightly before a sudden catalyst.',
      conceptExplanation: 'A Bullish Marubozu opens at its low and closes at its high with virtually no shadows, showing buyers controlled every moment of the session.',
      whatToObserve: 'Spot candle #27 breaking out of consolidation with a full green body and heavy volume.',
      phases: [
        { bars: 26, drift: 0.0002, vol: 0.002 },
        { bars: 1, drift: 0, vol: 0.002 },
        { bars: 20, drift: 0.0028, vol: 0.0028, volMult: 1.3 },
      ],
      candlePatches: {
        26: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 22, high: c.open + 22.2, low: c.open - 0.1, volume: c.volume * 2.4 }) },
      },
      buildAnnotations: () => [{ type: 'candle_highlight', index: 26, color: '#3ce1bd', label: 'Bullish Marubozu', revealAt: 26 }],
      milestones: [
        { candleIndex: 26, title: 'Marubozu Breakout', text: 'Zero/tiny wicks and large green body reflect complete buyer dominance.' },
      ],
      learningPoints: ['Marubozu candles often initiate or accelerate trends.', 'The midpoint of a Marubozu often acts as near-term support.'],
      expectedOutcome: 'Recognize Marubozu momentum candles.',
    }),

    makeScenario({
      id: 'candle-spinning-top',
      title: 'Spinning Top',
      category: 'Candlestick Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      basePrice: 1100,
      indicators: [],
      initialVisible: 16,
      description: 'See how a Spinning Top shows tug-of-war indecision before a shift in direction.',
      objectives: ['Identify small central body with upper and lower wicks', 'Recognize pause in trend'],
      initialConditions: 'Price advances steadily before buyers and sellers reach temporary stalemate.',
      conceptExplanation: 'A Spinning Top has a small body centered between noticeable upper and lower wicks. Neither bulls nor bears could hold control by the close.',
      whatToObserve: 'Observe candle #26 showing balance after an uptrend.',
      phases: [
        { bars: 25, drift: 0.0024, vol: 0.0025 },
        { bars: 2, drift: 0, vol: 0.002 },
        { bars: 20, drift: -0.0022, vol: 0.0028 },
      ],
      candlePatches: {
        25: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 2.2, high: c.open + 13, low: c.open - 11, volume: c.volume * 1.2 }) },
      },
      buildAnnotations: () => [{ type: 'candle_highlight', index: 25, color: '#f6c77c', label: 'Spinning Top', revealAt: 25 }],
      milestones: [
        { candleIndex: 25, title: 'Spinning Top Indecision', text: 'Both upper and lower wicks show two-way battle with a small final body.' },
      ],
      learningPoints: ['Spinning Tops signal a pause; wait for the next bar to show who wins.', 'Common during consolidation or before reversals.'],
      expectedOutcome: 'Interpret Spinning Top candles as indecision signals.',
    }),

    makeScenario({
      id: 'candle-bullish-pin-bar',
      title: 'Bullish Pin Bar',
      category: 'Candlestick Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      basePrice: 1340,
      indicators: [],
      initialVisible: 18,
      description: 'Observe a Bullish Pin Bar sweeping a key support level and snapping sharply back up.',
      objectives: ['Identify long lower tail (>= 2/3 of total range)', 'See stop-run rejection at support'],
      initialConditions: 'Price drops toward a prior demand zone.',
      conceptExplanation: 'A Bullish Pin Bar features a long lower tail protruding below a key level and a small body near the high, demonstrating aggressive rejection of lower prices.',
      whatToObserve: 'Watch the long lower wick at candle #29 reject the support zone.',
      phases: [
        { bars: 28, drift: -0.0025, vol: 0.0026 },
        { bars: 1, drift: 0, vol: 0.002 },
        { bars: 22, drift: 0.0033, vol: 0.0029, volMult: 1.4 },
      ],
      candlePatches: {
        28: { fn: (c) => ({ time: c.time, open: c.open, close: c.open + 4, high: c.open + 5.5, low: c.open - 28, volume: c.volume * 2.0 }) },
      },
      buildAnnotations: (ds) => [
        { type: 'hline', price: ds[28].open - 12, color: '#3ce1bd', label: 'Support Zone', revealAt: 22 },
        { type: 'candle_highlight', index: 28, color: '#38d9ad', label: 'Bullish Pin Bar', revealAt: 28 },
      ],
      milestones: [
        { candleIndex: 28, title: 'Pin Bar Rejection', text: 'Price probes below support, triggers stops, and snaps back above.' },
      ],
      learningPoints: ['Pin bars work best when the tail pokes clearly through a support/resistance level.', 'Longer tail = stronger rejection.'],
      expectedOutcome: 'Spot Bullish Pin Bars at support levels.',
    }),

    makeScenario({
      id: 'candle-bearish-pin-bar',
      title: 'Bearish Pin Bar',
      category: 'Candlestick Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      basePrice: 1010,
      indicators: [],
      initialVisible: 18,
      description: 'Watch a Bearish Pin Bar pierce resistance intrabar and close weakly near its low.',
      objectives: ['Identify long upper tail rejecting resistance', 'Spot failed breakout trap'],
      initialConditions: 'Buyers push price up toward overhead resistance.',
      conceptExplanation: 'A Bearish Pin Bar has a long upper wick sticking out above resistance and a small body near the bottom, showing sellers aggressively rejected higher prices.',
      whatToObserve: 'Watch candle #29 spike above resistance and close near its low.',
      phases: [
        { bars: 28, drift: 0.0025, vol: 0.0026 },
        { bars: 1, drift: 0, vol: 0.002 },
        { bars: 22, drift: -0.0033, vol: 0.0029, volMult: 1.4 },
      ],
      candlePatches: {
        28: { fn: (c) => ({ time: c.time, open: c.open, close: c.open - 4, high: c.open + 28, low: c.open - 5.5, volume: c.volume * 2.0 }) },
      },
      buildAnnotations: (ds) => [
        { type: 'hline', price: ds[28].open + 12, color: '#fc6f86', label: 'Resistance Zone', revealAt: 22 },
        { type: 'candle_highlight', index: 28, color: '#fc6f86', label: 'Bearish Pin Bar', revealAt: 28 },
      ],
      milestones: [
        { candleIndex: 28, title: 'Bearish Pin Bar', text: 'Upper wick rejects overhead resistance and traps late buyers.' },
      ],
      learningPoints: ['Bearish pin bars at resistance often trigger sharp pullbacks.', 'Confirm with break below the pin bar low.'],
      expectedOutcome: 'Identify Bearish Pin Bar rejections at resistance.',
    }),
  ];

  // ==================== CATEGORY C: CHART PATTERNS (13) ====================
  const chartPatterns = [
    makeScenario({
      id: 'pattern-head-and-shoulders',
      title: 'Head and Shoulders',
      category: 'Chart Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 7,
      featured: true,
      basePrice: 1000,
      indicators: ['SMA20'],
      initialVisible: 26,
      description: 'Watch a classic Left Shoulder, higher Head, Right Shoulder, and Neckline breakdown.',
      objectives: ['Identify Left Shoulder, Head, and Right Shoulder', 'Draw the Neckline support', 'Spot the confirmed neckline breakdown'],
      initialConditions: 'An uptrend forms its first peak (Left Shoulder) and pulls back to neckline support.',
      conceptExplanation: 'Head and Shoulders is a major bearish reversal pattern: a peak (Left Shoulder), a higher peak (Head), and a lower peak (Right Shoulder) resting on a shared support called the Neckline.',
      whatToObserve: 'Track the three peaks and watch price break decisively below the horizontal neckline.',
      phases: [
        { bars: 10, drift: 0.004, vol: 0.0024 },   // up to LS (bar 9)
        { bars: 8, drift: -0.0038, vol: 0.0022 },  // down to NL1 (bar 17)
        { bars: 11, drift: 0.0055, vol: 0.0026, volMult: 1.3 },  // up to Head (bar 28)
        { bars: 11, drift: -0.0052, vol: 0.0024 }, // down to NL2 (bar 39)
        { bars: 8, drift: 0.004, vol: 0.0022, volMult: 0.85 },   // up to RS (bar 47)
        { bars: 7, drift: -0.0042, vol: 0.0024 },  // down to NL3 (bar 54)
        { bars: 16, drift: -0.0048, vol: 0.0032, volMult: 1.6 }, // Neckline breakdown!
      ],
      buildAnnotations: (ds) => {
        const ls = swingHigh(ds, 6, 13);
        const nl1 = swingLow(ds, 14, 21);
        const hd = swingHigh(ds, 24, 32);
        const nl2 = swingLow(ds, 36, 43);
        const rs = swingHigh(ds, 44, 51);
        return [
          { type: 'marker', index: ls.index, price: ls.price, position: 'above', color: '#8ba9ff', text: 'Left Shoulder', revealAt: ls.index + 2 },
          { type: 'marker', index: hd.index, price: hd.price, position: 'above', color: '#f6c77c', text: 'Head', revealAt: hd.index + 2 },
          { type: 'marker', index: rs.index, price: rs.price, position: 'above', color: '#8ba9ff', text: 'Right Shoulder', revealAt: rs.index + 2 },
          { type: 'trendline', x1: nl1.index, y1: nl1.price, x2: nl2.index + 16, y2: nl2.price, color: '#fc6f86', label: 'Neckline', revealAt: nl2.index },
        ];
      },
      milestones: [
        { candleIndex: 17, title: 'Left Shoulder & Neckline', text: 'First peak pulls back to establish initial neckline support.' },
        { candleIndex: 28, title: 'The Head', text: 'Price surges to a higher high before sellers push it back to the neckline.' },
        { candleIndex: 47, title: 'Right Shoulder (Lower High)', text: 'Buyers fail to reach the Head—momentum is weakening on lighter volume.' },
        { candleIndex: 56, title: 'Neckline Breakdown', text: 'Price breaks below the neckline on expanding volume, completing the pattern.' },
      ],
      learningPoints: ['The pattern is only confirmed when the neckline breaks.', 'Right Shoulder volume is typically lighter than the Head.'],
      expectedOutcome: 'Identify Head & Shoulders structures and neckline breakdown confirmation.',
      challenge: {
        pauseAt: 52,
        question: 'The Right Shoulder just formed lower than the Head and price is testing the Neckline. What happens next?',
        options: [
          'Price breaks below the Neckline on rising volume',
          'Price immediately doubles in 2 bars',
          'Pattern turns into a horizontal line',
          'Neckline moves upward automatically',
        ],
        correctIndex: 0,
        revealExplanation: 'Weak buying on the Right Shoulder gave way to a decisive breakdown below the Neckline.',
        alternativesExplanation: 'In real markets, price sometimes bounces off the neckline into a range before breaking, or breaks and retests the neckline.',
      },
    }),

    makeScenario({
      id: 'pattern-inverse-head-and-shoulders',
      title: 'Inverse Head and Shoulders',
      category: 'Chart Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 7,
      basePrice: 1200,
      indicators: ['SMA20'],
      initialVisible: 26,
      description: 'Observe the bullish mirror image: Left Shoulder, deeper Head, higher Right Shoulder, and Neckline breakout.',
      objectives: ['Spot Inverse H&S bottoming structure', 'Identify Neckline resistance', 'Confirm breakout above Neckline'],
      initialConditions: 'A downtrend creates a first trough before dropping to a deeper low.',
      conceptExplanation: 'Inverse Head and Shoulders signals a bullish trend reversal when buyers form a higher Right Shoulder low and break above the Neckline.',
      whatToObserve: 'Track the three troughs and watch for the breakout above the Neckline.',
      phases: [
        { bars: 10, drift: -0.004, vol: 0.0024 },
        { bars: 8, drift: 0.0038, vol: 0.0022 },
        { bars: 11, drift: -0.0055, vol: 0.0026, volMult: 1.3 },
        { bars: 11, drift: 0.0052, vol: 0.0024 },
        { bars: 8, drift: -0.004, vol: 0.0022 },
        { bars: 7, drift: 0.0042, vol: 0.0024 },
        { bars: 16, drift: 0.0048, vol: 0.0032, volMult: 1.6 },
      ],
      buildAnnotations: (ds) => {
        const ls = swingLow(ds, 6, 13);
        const nl1 = swingHigh(ds, 14, 21);
        const hd = swingLow(ds, 24, 32);
        const nl2 = swingHigh(ds, 36, 43);
        const rs = swingLow(ds, 44, 51);
        return [
          { type: 'marker', index: ls.index, price: ls.price, position: 'below', color: '#8ba9ff', text: 'Left Shoulder', revealAt: ls.index + 2 },
          { type: 'marker', index: hd.index, price: hd.price, position: 'below', color: '#f6c77c', text: 'Head', revealAt: hd.index + 2 },
          { type: 'marker', index: rs.index, price: rs.price, position: 'below', color: '#8ba9ff', text: 'Right Shoulder', revealAt: rs.index + 2 },
          { type: 'trendline', x1: nl1.index, y1: nl1.price, x2: nl2.index + 16, y2: nl2.price, color: '#38d9ad', label: 'Neckline', revealAt: nl2.index },
        ];
      },
      milestones: [
        { candleIndex: 28, title: 'Deeper Head Trough', text: 'Sellers push to the lowest point before buyers step in.' },
        { candleIndex: 47, title: 'Higher Right Shoulder', text: 'Buyers defend a higher low, showing accumulation.' },
        { candleIndex: 56, title: 'Neckline Breakout', text: 'Strong close above the neckline confirms the bullish reversal.' },
      ],
      learningPoints: ['Higher Right Shoulder shows sellers are losing control.', 'Volume expansion on the neckline breakout adds reliability.'],
      expectedOutcome: 'Recognize Inverse Head and Shoulders bottom formations.',
    }),

    makeScenario({
      id: 'pattern-double-top',
      title: 'Double Top',
      category: 'Chart Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1050,
      indicators: [],
      initialVisible: 22,
      description: 'Watch price test the same resistance twice ("M" shape) and break below the neckline.',
      objectives: ['Identify two equal-region peaks', 'Mark the midpoint neckline', 'Wait for neckline breakdown'],
      initialConditions: 'An uptrend stalls at resistance, pulls back, and retests the high.',
      conceptExplanation: 'A Double Top ("M" pattern) forms when price hits resistance twice without breaking higher, then breaks below the intervening support trough.',
      whatToObserve: 'Look for Peak 1 and Peak 2 at similar heights, then watch the neckline break.',
      phases: [
        { bars: 14, drift: 0.0042, vol: 0.0024 },
        { bars: 10, drift: -0.0038, vol: 0.0022 },
        { bars: 10, drift: 0.0038, vol: 0.0022, volMult: 0.85 },
        { bars: 10, drift: -0.004, vol: 0.0024 },
        { bars: 16, drift: -0.0045, vol: 0.0032, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const p1 = swingHigh(ds, 10, 17);
        const nl = swingLow(ds, 19, 27);
        const p2 = swingHigh(ds, 29, 37);
        return [
          { type: 'hline', price: Math.max(p1.price, p2.price), color: '#fc6f86', label: 'Resistance (Double Top)', revealAt: p2.index },
          { type: 'hline', price: nl.price, color: '#f6c77c', label: 'Neckline Support', revealAt: nl.index + 4 },
          { type: 'marker', index: p1.index, price: p1.price, position: 'above', color: '#fc6f86', text: 'Top 1', revealAt: p1.index + 1 },
          { type: 'marker', index: p2.index, price: p2.price, position: 'above', color: '#fc6f86', text: 'Top 2', revealAt: p2.index + 1 },
        ];
      },
      milestones: [
        { candleIndex: 14, title: 'First Peak', text: 'Buyers meet strong supply at resistance.' },
        { candleIndex: 33, title: 'Second Peak Rejects', text: 'Price fails to break above Top 1, forming the M-top.' },
        { candleIndex: 45, title: 'Neckline Breakdown', text: 'Breaking the midpoint support confirms the Double Top.' },
      ],
      learningPoints: ['A Double Top is not confirmed until the neckline support breaks.', 'Two tops do not have to match to the exact paise.'],
      expectedOutcome: 'Identify Double Top reversals and neckline confirmation.',
    }),

    makeScenario({
      id: 'pattern-double-bottom',
      title: 'Double Bottom',
      category: 'Chart Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1220,
      indicators: [],
      initialVisible: 22,
      description: 'See price test support twice ("W" shape) before breaking upward through the neckline.',
      objectives: ['Spot two equal-region lows', 'Confirm breakout above the midpoint peak'],
      initialConditions: 'A downtrend finds support, bounces, and retests the low.',
      conceptExplanation: 'A Double Bottom ("W" pattern) shows sellers failing twice to push below a support level, followed by a bullish breakout above the intervening high.',
      whatToObserve: 'Track Bottom 1, the midpoint peak, Bottom 2, and the breakout.',
      phases: [
        { bars: 14, drift: -0.0042, vol: 0.0024 },
        { bars: 10, drift: 0.0038, vol: 0.0022 },
        { bars: 10, drift: -0.0038, vol: 0.0022, volMult: 0.85 },
        { bars: 10, drift: 0.004, vol: 0.0024 },
        { bars: 16, drift: 0.0045, vol: 0.0032, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const b1 = swingLow(ds, 10, 17);
        const nl = swingHigh(ds, 19, 27);
        const b2 = swingLow(ds, 29, 37);
        return [
          { type: 'hline', price: Math.min(b1.price, b2.price), color: '#38d9ad', label: 'Support (Double Bottom)', revealAt: b2.index },
          { type: 'hline', price: nl.price, color: '#f6c77c', label: 'Neckline Resistance', revealAt: nl.index + 4 },
        ];
      },
      milestones: [
        { candleIndex: 33, title: 'Second Bottom Holds', text: 'Buyers defend the prior low—sellers fail to make a new low.' },
        { candleIndex: 45, title: 'Neckline Breakout', text: 'Price breaks above the midpoint peak, confirming the Double Bottom.' },
      ],
      learningPoints: ['Wait for the neckline break rather than assuming every retest is a Double Bottom.', 'Volume increase on the breakout validates buyer conviction.'],
      expectedOutcome: 'Spot W-shaped Double Bottom reversals.',
    }),

    makeScenario({
      id: 'pattern-triple-top',
      title: 'Triple Top',
      category: 'Chart Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1080,
      indicators: [],
      initialVisible: 26,
      description: 'Observe three failed attempts to break resistance before support finally gives way.',
      objectives: ['Track three resistance rejections', 'Confirm support breakdown'],
      initialConditions: 'Price repeatedly tests an upper supply zone.',
      conceptExplanation: 'A Triple Top forms when price tests resistance three times and fails each time, exhausting buyers before breaking support.',
      whatToObserve: 'Count the three peaks near resistance before the final breakdown.',
      phases: [
        { bars: 12, drift: 0.0038, vol: 0.0022 },
        { bars: 9, drift: -0.0036, vol: 0.0022 },
        { bars: 9, drift: 0.0036, vol: 0.0022 },
        { bars: 9, drift: -0.0036, vol: 0.0022 },
        { bars: 9, drift: 0.0036, vol: 0.002 },
        { bars: 20, drift: -0.0044, vol: 0.003, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const p1 = swingHigh(ds, 8, 15);
        const p3 = swingHigh(ds, 41, 50);
        const sup = swingLow(ds, 16, 42);
        return [
          { type: 'hline', price: Math.max(p1.price, p3.price), color: '#fc6f86', label: 'Triple Top Resistance', revealAt: p3.index },
          { type: 'hline', price: sup.price, color: '#f6c77c', label: 'Support Floor', revealAt: 36 },
        ];
      },
      milestones: [
        { candleIndex: 30, title: 'Second Rejection', text: 'Buyers fail again at the ceiling.' },
        { candleIndex: 48, title: 'Third Rejection & Breakdown', text: 'After three failed pushes, sellers break the support floor.' },
      ],
      learningPoints: ['Repeated rejections without breaking out weaken buyer confidence.', 'Breakdown below the range floor confirms the Triple Top.'],
      expectedOutcome: 'Recognize Triple Top distribution ranges.',
    }),

    makeScenario({
      id: 'pattern-triple-bottom',
      title: 'Triple Bottom',
      category: 'Chart Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1260,
      indicators: [],
      initialVisible: 26,
      description: 'Watch buyers absorb supply three times at support before launching a breakout.',
      objectives: ['Track three support tests', 'Spot breakout above range ceiling'],
      initialConditions: 'Price repeatedly probes a demand floor.',
      conceptExplanation: 'A Triple Bottom demonstrates persistent demand at a support floor across three separate tests before buyers overwhelm overhead resistance.',
      whatToObserve: 'Watch three troughs hold the floor followed by a strong breakout.',
      phases: [
        { bars: 12, drift: -0.0038, vol: 0.0022 },
        { bars: 9, drift: 0.0036, vol: 0.0022 },
        { bars: 9, drift: -0.0036, vol: 0.0022 },
        { bars: 9, drift: 0.0036, vol: 0.0022 },
        { bars: 9, drift: -0.0036, vol: 0.002 },
        { bars: 20, drift: 0.0044, vol: 0.003, volMult: 1.5 },
      ],
      buildAnnotations: (ds) => {
        const b1 = swingLow(ds, 8, 15);
        const b3 = swingLow(ds, 41, 50);
        const res = swingHigh(ds, 16, 42);
        return [
          { type: 'hline', price: Math.min(b1.price, b3.price), color: '#38d9ad', label: 'Triple Bottom Support', revealAt: b3.index },
          { type: 'hline', price: res.price, color: '#f6c77c', label: 'Breakout Resistance', revealAt: 36 },
        ];
      },
      milestones: [
        { candleIndex: 48, title: 'Third Support Hold', text: 'Supply is absorbed at the floor for the third time.' },
        { candleIndex: 58, title: 'Bullish Breakout', text: 'Price clears resistance and launches upward.' },
      ],
      learningPoints: ['Three defenses of support show strong accumulation.', 'Confirm on a close above the range ceiling.'],
      expectedOutcome: 'Identify Triple Bottom accumulation structures.',
    }),

    makeScenario({
      id: 'pattern-ascending-triangle',
      title: 'Ascending Triangle',
      category: 'Chart Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1000,
      indicators: [],
      initialVisible: 22,
      description: 'Observe flat overhead resistance paired with rising higher lows squeezing toward a bullish breakout.',
      objectives: ['Identify flat resistance + rising support trendline', 'Understand buyer pressure building'],
      initialConditions: 'Price hits a flat resistance ceiling while each pullback ends higher than the last.',
      conceptExplanation: 'An Ascending Triangle shows sellers defending a fixed price ceiling while buyers step in higher and higher on every dip, squeezing price until resistance breaks.',
      whatToObserve: 'Watch the rising lower trendline converge into the flat top line before the breakout.',
      phases: [
        { bars: 12, drift: 0.0035, vol: 0.0022 },
        { bars: 8, drift: -0.003, vol: 0.002 },
        { bars: 8, drift: 0.0032, vol: 0.002 },
        { bars: 6, drift: -0.0022, vol: 0.0018 },
        { bars: 6, drift: 0.0024, vol: 0.0018 },
        { bars: 4, drift: -0.0012, vol: 0.0015 },
        { bars: 18, drift: 0.0046, vol: 0.003, volMult: 1.7 },
      ],
      buildAnnotations: (ds) => {
        const r = swingHigh(ds, 10, 42);
        const l1 = swingLow(ds, 15, 22);
        const l2 = swingLow(ds, 38, 45);
        return [
          { type: 'hline', price: r.price, color: '#fc6f86', label: 'Flat Resistance', revealAt: 28 },
          { type: 'trendline', x1: l1.index, y1: l1.price, x2: l2.index, y2: l2.price, color: '#38d9ad', label: 'Rising Support', revealAt: l2.index },
        ];
      },
      milestones: [
        { candleIndex: 28, title: 'Higher Low Forms', text: 'Buyers step in higher than the previous pullback.' },
        { candleIndex: 45, title: 'Apex Compression & Breakout', text: 'Coiled energy releases upward through flat resistance.' },
      ],
      learningPoints: ['Rising lows indicate growing buyer urgency.', 'Volume typically contracts inside the triangle and expands on breakout.'],
      expectedOutcome: 'Recognize Ascending Triangle bullish continuation/breakout setups.',
    }),

    makeScenario({
      id: 'pattern-descending-triangle',
      title: 'Descending Triangle',
      category: 'Chart Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1180,
      indicators: [],
      initialVisible: 22,
      description: 'See flat support tested repeatedly by lower highs until sellers break the floor.',
      objectives: ['Identify flat support + falling resistance trendline', 'Spot the downside breakdown'],
      initialConditions: 'Price bounces off a horizontal floor, but each bounce peaks lower.',
      conceptExplanation: 'A Descending Triangle reflects persistent selling pressure pushing lower highs into a fixed support floor until buyers give way.',
      whatToObserve: 'Track the descending upper trendline pressing price into horizontal support.',
      phases: [
        { bars: 12, drift: -0.0035, vol: 0.0022 },
        { bars: 8, drift: 0.003, vol: 0.002 },
        { bars: 8, drift: -0.0032, vol: 0.002 },
        { bars: 6, drift: 0.0022, vol: 0.0018 },
        { bars: 6, drift: -0.0024, vol: 0.0018 },
        { bars: 4, drift: 0.0012, vol: 0.0015 },
        { bars: 18, drift: -0.0046, vol: 0.003, volMult: 1.7 },
      ],
      buildAnnotations: (ds) => {
        const s = swingLow(ds, 10, 42);
        const h1 = swingHigh(ds, 15, 22);
        const h2 = swingHigh(ds, 38, 45);
        return [
          { type: 'hline', price: s.price, color: '#38d9ad', label: 'Flat Support', revealAt: 28 },
          { type: 'trendline', x1: h1.index, y1: h1.price, x2: h2.index, y2: h2.price, color: '#fc6f86', label: 'Falling Resistance', revealAt: h2.index },
        ];
      },
      milestones: [
        { candleIndex: 44, title: 'Support Weakens', text: 'Repeated tests exhaust buyers at the floor.' },
        { candleIndex: 48, title: 'Breakdown', text: 'Sellers slice cleanly below horizontal support.' },
      ],
      learningPoints: ['Lower highs show sellers willing to sell at lower prices.', 'Wait for a close below support to confirm.'],
      expectedOutcome: 'Spot Descending Triangle bearish breakdowns.',
    }),

    makeScenario({
      id: 'pattern-symmetrical-triangle',
      title: 'Symmetrical Triangle',
      category: 'Chart Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1120,
      indicators: [],
      initialVisible: 22,
      description: 'Watch lower highs and higher lows converge into a balanced coil before breaking out.',
      objectives: ['Draw converging trendlines', 'Understand neutral coil awaiting breakout direction'],
      initialConditions: 'After an upward move, volatility compresses symmetrically.',
      conceptExplanation: 'A Symmetrical Triangle forms when lower highs and higher lows converge. It represents equilibrium and contraction before the next expansion leg.',
      whatToObserve: 'Notice both trendlines sloping inward toward an apex.',
      phases: [
        { bars: 12, drift: 0.0038, vol: 0.0024 },
        { bars: 8, drift: -0.0028, vol: 0.002 },
        { bars: 7, drift: 0.0022, vol: 0.0018 },
        { bars: 6, drift: -0.0016, vol: 0.0016 },
        { bars: 5, drift: 0.0012, vol: 0.0014 },
        { bars: 18, drift: 0.0042, vol: 0.003, volMult: 1.65 },
      ],
      buildAnnotations: (ds) => {
        const h1 = swingHigh(ds, 9, 15);
        const h2 = swingHigh(ds, 24, 30);
        const l1 = swingLow(ds, 16, 23);
        const l2 = swingLow(ds, 30, 36);
        return [
          { type: 'trendline', x1: h1.index, y1: h1.price, x2: h2.index + 8, y2: h2.price - (h1.price - h2.price) * 0.4, color: '#fc6f86', label: 'Upper Trendline', revealAt: h2.index },
          { type: 'trendline', x1: l1.index, y1: l1.price, x2: l2.index + 8, y2: l2.price + (l2.price - l1.price) * 0.4, color: '#38d9ad', label: 'Lower Trendline', revealAt: l2.index },
        ];
      },
      milestones: [
        { candleIndex: 32, title: 'Coil Tightens', text: 'Price range narrows sharply near the apex.' },
        { candleIndex: 40, title: 'Directional Breakout', text: 'Volume surges as price exits the upper boundary.' },
      ],
      learningPoints: ['Symmetrical Triangles can break either way—let price confirm direction.', 'Breakouts ideally happen 50–75% of the way to the apex.'],
      expectedOutcome: 'Identify Symmetrical Triangle coils and trade the confirmed breakout.',
    }),

    makeScenario({
      id: 'pattern-bull-flag',
      title: 'Bull Flag',
      category: 'Chart Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 950,
      indicators: ['EMA9', 'EMA21'],
      initialVisible: 20,
      description: 'Observe a sharp flagpole rally, a controlled downward-sloping flag channel, and continuation breakout.',
      objectives: ['Identify flagpole impulse vs orderly pullback', 'Spot shrinking volume during the flag', 'Catch continuation breakout'],
      initialConditions: 'Strong buying creates a steep flagpole.',
      conceptExplanation: 'A Bull Flag is a brief, orderly downward-sloping consolidation after a sharp upward impulse (flagpole). Light profit-taking resets momentum before the next leg up.',
      whatToObserve: 'Notice the steep rise, gentle parallel pullback on lighter volume, and upper channel breakout.',
      phases: [
        { bars: 10, drift: 0.0004, vol: 0.002 },
        { bars: 14, drift: 0.0058, vol: 0.0028, volMult: 1.7 },
        { bars: 16, drift: -0.0015, vol: 0.0018, volMult: 0.7 },
        { bars: 18, drift: 0.0048, vol: 0.0028, volMult: 1.65 },
      ],
      buildAnnotations: (ds) => [
        { type: 'trendline', x1: 24, y1: ds[24].high, x2: 40, y2: ds[40].high, color: '#3ce1bd', label: 'Flag Upper Channel', revealAt: 38 },
        { type: 'trendline', x1: 25, y1: ds[25].low, x2: 39, y2: ds[39].low, color: '#8ba9ff', label: 'Flag Lower Channel', revealAt: 38 },
      ],
      milestones: [
        { candleIndex: 23, title: 'Flagpole Complete', text: 'Strong momentum impulse establishes the flagpole.' },
        { candleIndex: 35, title: 'Orderly Flag Pullback', text: 'Price drifts gently lower on declining volume—healthy digestion.' },
        { candleIndex: 42, title: 'Flag Breakout', text: 'Buyers break above the upper flag line to continue the uptrend.' },
      ],
      learningPoints: ['Pullbacks should be shallow and on lower volume than the flagpole.', 'Steep, disorderly sell-offs are not Bull Flags.'],
      expectedOutcome: 'Spot high-probability Bull Flag continuation patterns.',
    }),

    makeScenario({
      id: 'pattern-bear-flag',
      title: 'Bear Flag',
      category: 'Chart Patterns',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      basePrice: 1350,
      indicators: ['EMA9', 'EMA21'],
      initialVisible: 20,
      description: 'Watch a sharp drop, a weak upward-drifting relief channel, and a bearish continuation breakdown.',
      objectives: ['Recognize bearish flagpole + weak counter-bounce', 'Spot breakdown below lower flag channel'],
      initialConditions: 'Heavy selling creates a steep downward flagpole.',
      conceptExplanation: 'A Bear Flag forms when a sharp sell-off pauses into a gentle upward-sloping channel on weak volume before sellers resume pushing lower.',
      whatToObserve: 'Track the weak upward drift failing at the lower flag trendline.',
      phases: [
        { bars: 10, drift: -0.0003, vol: 0.002 },
        { bars: 14, drift: -0.0058, vol: 0.0028, volMult: 1.7 },
        { bars: 16, drift: 0.0015, vol: 0.0018, volMult: 0.7 },
        { bars: 18, drift: -0.0048, vol: 0.0028, volMult: 1.65 },
      ],
      buildAnnotations: (ds) => [
        { type: 'trendline', x1: 24, y1: ds[24].low, x2: 40, y2: ds[40].low, color: '#fc6f86', label: 'Flag Lower Support', revealAt: 38 },
      ],
      milestones: [
        { candleIndex: 23, title: 'Bearish Flagpole', text: 'Aggressive selling establishes the downward impulse.' },
        { candleIndex: 41, title: 'Flag Breakdown', text: 'Price breaks below the flag channel, continuing the downtrend.' },
      ],
      learningPoints: ['Weak bounces on light volume after sharp drops often resolve lower.', 'Breakdown below the flag support confirms continuation.'],
      expectedOutcome: 'Identify Bear Flag continuation setups.',
    }),

    makeScenario({
      id: 'pattern-rising-wedge',
      title: 'Rising Wedge',
      category: 'Chart Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1040,
      indicators: ['RSI'],
      initialVisible: 22,
      description: 'See how converging upward-sloping trendlines signal fading buying power and a bearish breakdown.',
      objectives: ['Identify narrowing upward channel', 'Notice shrinking upside progress', 'Confirm breakdown below lower wedge line'],
      initialConditions: 'Price grinds higher inside two upward-sloping, converging lines.',
      conceptExplanation: 'A Rising Wedge occurs when both highs and lows slope upward, but lows rise steeper than highs. It indicates narrowing buyer momentum and typically breaks downward.',
      whatToObserve: 'Watch the upper and lower lines converge while RSI softens, followed by a sharp drop.',
      phases: [
        { bars: 14, drift: 0.0028, vol: 0.0024 },
        { bars: 8, drift: -0.0012, vol: 0.002 },
        { bars: 10, drift: 0.002, vol: 0.0018 },
        { bars: 6, drift: -0.0008, vol: 0.0016 },
        { bars: 8, drift: 0.0014, vol: 0.0015 },
        { bars: 18, drift: -0.0046, vol: 0.0032, volMult: 1.6 },
      ],
      buildAnnotations: (ds) => [
        { type: 'trendline', x1: 12, y1: ds[12].high, x2: 44, y2: ds[44].high, color: '#fc6f86', label: 'Upper Wedge', revealAt: 36 },
        { type: 'trendline', x1: 21, y1: ds[21].low, x2: 44, y2: ds[44].low, color: '#f6c77c', label: 'Lower Wedge', revealAt: 36 },
      ],
      milestones: [
        { candleIndex: 36, title: 'Wedge Compression', text: 'Each new high makes less progress while support rises steeply.' },
        { candleIndex: 47, title: 'Bearish Breakdown', text: 'Price snaps below the lower wedge boundary.' },
      ],
      learningPoints: ['Rising Wedges look bullish on the surface but frequently resolve bearish.', 'Confirm with a clean break below the lower trendline.'],
      expectedOutcome: 'Spot Rising Wedge exhaustion patterns.',
    }),

    makeScenario({
      id: 'pattern-falling-wedge',
      title: 'Falling Wedge',
      category: 'Chart Patterns',
      difficulty: 'Intermediate',
      estimatedMinutes: 6,
      basePrice: 1260,
      indicators: ['RSI'],
      initialVisible: 22,
      description: 'Observe converging downward trendlines compressing before a bullish upward breakout.',
      objectives: ['Identify narrowing downward channel', 'Spot diminishing selling pressure', 'Confirm upside breakout'],
      initialConditions: 'Price slides lower inside two converging downward lines.',
      conceptExplanation: 'A Falling Wedge forms when lower highs and lower lows converge as downside momentum fades. A break above the upper trendline often triggers a brisk rally.',
      whatToObserve: 'Track the shrinking downward swings before buyers break the upper trendline.',
      phases: [
        { bars: 14, drift: -0.0028, vol: 0.0024 },
        { bars: 8, drift: 0.0012, vol: 0.002 },
        { bars: 10, drift: -0.002, vol: 0.0018 },
        { bars: 6, drift: 0.0008, vol: 0.0016 },
        { bars: 8, drift: -0.0014, vol: 0.0015 },
        { bars: 18, drift: 0.0046, vol: 0.0032, volMult: 1.6 },
      ],
      buildAnnotations: (ds) => [
        { type: 'trendline', x1: 21, y1: ds[21].high, x2: 44, y2: ds[44].high, color: '#38d9ad', label: 'Upper Wedge', revealAt: 36 },
        { type: 'trendline', x1: 12, y1: ds[12].low, x2: 44, y2: ds[44].low, color: '#8ba9ff', label: 'Lower Wedge', revealAt: 36 },
      ],
      milestones: [
        { candleIndex: 36, title: 'Downside Fading', text: 'Sellers make less progress on each new low.' },
        { candleIndex: 47, title: 'Bullish Breakout', text: 'Buyers break above the upper wedge line on rising volume.' },
      ],
      learningPoints: ['Falling Wedges indicate seller exhaustion.', 'Wait for an upward close above the upper trendline.'],
      expectedOutcome: 'Recognize Falling Wedge bullish reversal/continuation patterns.',
    }),
  ];

  return [...indicators, ...chartPatterns, ...candlesticks];
})();
