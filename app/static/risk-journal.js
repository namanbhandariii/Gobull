/* Personal risk controls + journal: runs against real authenticated backend APIs. */
'use strict';
(function(){
 const baseRender=renderPage;
 let currentScope='equity',journalScope='all';
 renderPage=async function(){
   if(state.page==='risk')return renderPersonalRisk();
   if(state.page==='journal')return renderTradingJournal();
   return baseRender();
 };
 const fields=[
  ['max_daily_loss','Daily realised loss limit (₹)','Block new exposure after this much realised loss today'],
  ['max_trade_risk_pct','Maximum risk per trade (%)','Entry-to-stop risk as a share of virtual account cash'],
  ['max_open_positions','Maximum simultaneous positions','0 means no personal limit'],
  ['max_trades_per_day','Maximum filled entry trades per day','Stop new entries after reaching this count'],
  ['max_order_notional','Maximum new exposure per order (₹)','For futures, uses full contract notional'],
  ['max_gross_exposure','Maximum total gross exposure (₹)','Based on recorded average entry values'],
  ['max_consecutive_losses','Maximum consecutive losing closes','Partial position exits count separately'],
 ];
 async function renderPersonalRisk(){
  const result=await api('/risk/'+currentScope),s=result.settings;
  $('#content').innerHTML=pageHeader('Personal Risk Controls','Your limits, your choice. Each account and market type has separate settings.')+`
  <div class="rj-banner">⛨ &nbsp; <strong>User-controlled risk protection</strong><span>Disabled until you enable it. Exits are always allowed; the server blocks only trades that increase exposure.</span></div>
  <div class="rj-tabs" role="group" aria-label="Risk market"><button class="rj-tab ${currentScope==='equity'?'selected':''}" data-rj-scope="equity">Equity</button><button class="rj-tab ${currentScope==='futures'?'selected':''}" data-rj-scope="futures">Futures Demo</button></div>
  <div class="rj-columns"><form id="rj-risk-form" class="rj-card">
    <div class="rj-heading"><h3>Custom limits</h3><label class="rj-switch"><input type="checkbox" name="enabled" ${s.enabled?'checked':''}><span>Enable my limits</span></label></div>
    <p class="rj-muted">Set any unused numeric limit to 0 for unlimited. All values are private to your account.</p>
    <label class="rj-check"><input type="checkbox" name="require_stop_loss" ${s.require_stop_loss?'checked':''}> Require an entry stop-loss for opening trades</label>
    <div class="rj-formgrid">${fields.map(([key,label,hint])=>`<label class="rj-field"><span>${esc(label)}</span><input name="${key}" type="number" min="0" step="${['max_trade_risk_pct','max_daily_loss','max_order_notional','max_gross_exposure'].includes(key)?'0.01':'1'}" value="${s[key]}"><small>${esc(hint)}</small></label>`).join('')}</div>
    <button class="rj-save" type="submit">Save My Risk Settings</button><span class="rj-muted" id="rj-save-state" role="status"></span>
   </form><div class="rj-card"><h3>Today's risk monitor</h3><div class="rj-monitor"><div><small>Realised P&amp;L today</small><strong class="${result.daily_realized_pnl<0?'rj-red':'rj-green'}">${signed(result.daily_realized_pnl)}</strong></div><div><small>Filled orders today</small><strong>${result.today_fills}</strong></div><div><small>Consecutive losing closes</small><strong>${result.consecutive_loss_closures}</strong></div><div><small>Risk protection</small><strong>${s.enabled?'Enabled':'Disabled'}</strong></div></div>
   <div class="rj-disclaimer"><strong>How protection works</strong><p>Risk gates are checked on the backend when orders fill, including pending and automated entries. Closing or reducing positions stays available even after a limit is reached.</p><p>Daily counters reset at midnight IST. Daily loss uses realised profits/losses, not floating P&amp;L. This is a virtual trading simulator; it does not guarantee liquidation or protect against market gaps.</p><p>Futures margin and quotes remain synthetic. These limits are personal settings, not exchange margin requirements.</p></div></div></div>`;
  $$('[data-rj-scope]').forEach(b=>b.onclick=()=>{currentScope=b.dataset.rjScope;renderPersonalRisk().catch(e=>toast(e.message,true))});
  $('#rj-risk-form').onsubmit=async(e)=>{e.preventDefault();const button=$('.rj-save');button.disabled=true;try{
    const form=new FormData(e.currentTarget);const payload={enabled:form.get('enabled')==='on',require_stop_loss:form.get('require_stop_loss')==='on'};
    for(const [key] of fields){const raw=String(form.get(key)||'0').trim();if(!raw||!Number.isFinite(Number(raw))||Number(raw)<0)throw Error('Enter a valid non-negative value for '+key);payload[key]=Number(raw)}
    await api('/risk/'+currentScope,{method:'PUT',body:JSON.stringify(payload)});toast('Your '+currentScope+' risk settings are saved');await renderPersonalRisk();
  }catch(err){toast(err.message,true);$('#rj-save-state').textContent=err.message}finally{button.disabled=false}};
 }
 async function renderTradingJournal(){
  const [list,metrics]=await Promise.all([api('/journal?scope='+journalScope+'&limit=250'),api('/journal/analytics?scope='+journalScope)]);
  const data=list.trades;
  $('#content').innerHTML=pageHeader('Professional Trading Journal','Filled trades are recorded automatically. Review entries, outcomes and your own notes.')+`
  <div class="rj-tabs">${[['all','All Trades'],['equity','Equity'],['futures','Futures Demo']].map(([key,label])=>`<button class="rj-tab ${journalScope===key?'selected':''}" data-rj-journal="${key}">${label}</button>`).join('')}</div>
  <div class="rj-kpis"><div><small>Recorded closures</small><b>${metrics.sample_size}</b></div><div><small>Net realised P&amp;L</small><b class="${metrics.net_pnl<0?'rj-red':'rj-green'}">${signed(metrics.net_pnl)}</b></div><div><small>Win rate</small><b>${metrics.win_rate_pct}%</b></div><div><small>Average result</small><b>${signed(metrics.avg_pnl)}</b></div><div><small>Profit factor</small><b>${metrics.profit_factor??'—'}</b></div><div><small>Max recorded drawdown</small><b>${INR(metrics.max_drawdown_amount)}</b></div></div>
  <div class="rj-card"><div class="rj-heading"><h3>Realised performance by closing trade</h3><span class="rj-muted">Cumulative P&amp;L · recorded exits, not daily portfolio equity</span></div>${equityCurve(metrics.curve)}</div>
  <div class="rj-card"><div class="rj-heading"><h3>Closed Trade Journal</h3><button type="button" id="rj-export" class="rj-edit">Export CSV ↓</button></div><span class="rj-muted">Newest first · up to 250 recorded closures</span>
  ${!data.length?'<p class="rj-muted">No completed trades recorded yet. Close an equity or futures position to create a journal entry.</p>':`<div class="rj-tablewrap"><table class="rj-table"><thead><tr><th>Closed</th><th>Instrument</th><th>Direction</th><th>Units</th><th>Entry → Exit</th><th>Net P&amp;L</th><th>Exit</th><th>Journal</th></tr></thead><tbody>${data.map(t=>`<tr><td>${date(t.exited_at)}</td><td><b>${esc(t.symbol)}</b><small>${esc(t.scope)}</small></td><td>${esc(t.direction)}</td><td>${t.qty}</td><td>${INR(t.entry_price)} → ${INR(t.exit_price)}</td><td class="${t.net_pnl>=0?'rj-green':'rj-red'}">${signed(t.net_pnl)}</td><td>${esc(t.exit_reason)}</td><td><button class="rj-edit" data-rj-edit="${t.id}">${t.notes?'Edit notes':'Add notes'}</button></td></tr>${t.notes?`<tr class="rj-notes"><td colspan="8">${esc(t.setup?`Setup: ${t.setup} · `:'')}${esc(t.notes)}</td></tr>`:''}`).join('')}</tbody></table></div>`}
  <p class="rj-muted">${esc(metrics.disclaimer)}</p></div>
  <div class="rj-card"><h3>Open journal lots (${list.open_lots.length})</h3><p class="rj-muted">Entry lots awaiting a closing fill. Pre-existing positions may have incomplete entry history.</p>${list.open_lots.length?`<div class="rj-tablewrap"><table class="rj-table"><thead><tr><th>Instrument</th><th>Market</th><th>Direction</th><th>Units remaining</th><th>Entry</th><th>Opened</th></tr></thead><tbody>${list.open_lots.map(t=>`<tr><td>${esc(t.symbol)}</td><td>${esc(t.scope)}</td><td>${t.direction>0?'LONG':'SHORT'}</td><td>${t.remaining}</td><td>${INR(t.entry_price)}</td><td>${date(t.opened_at)}</td></tr>`).join('')}</tbody></table></div>`:''}</div>`;
  $$('[data-rj-journal]').forEach(b=>b.onclick=()=>{journalScope=b.dataset.rjJournal;renderTradingJournal().catch(e=>toast(e.message,true))});
  $('#rj-export').onclick=async()=>{try{const response=await fetch('/api/journal/export.csv?scope='+journalScope,{credentials:'same-origin'});if(!response.ok)throw Error('CSV export failed');const blob=await response.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='gobull-trading-journal.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){toast(e.message,true)}};
  $$('[data-rj-edit]').forEach(b=>b.onclick=()=>editEntry(data.find(t=>t.id===Number(b.dataset.rjEdit))));
 }
 function equityCurve(curve){
   if(!curve||!curve.length)return '<p class="rj-muted">Complete some virtual trades to display an actual realised P&amp;L curve.</p>';
   const values=[0,...curve.map(p=>p.cumulative_pnl)],lo=Math.min(...values),hi=Math.max(...values),span=hi-lo||1;
   const points=values.map((v,i)=>`${(i/(values.length-1))*760},${160-(v-lo)/span*135}`).join(' ');
   return `<svg class="rj-chart" viewBox="0 0 760 180" preserveAspectRatio="none" role="img" aria-label="Cumulative realised trading profit and loss chart"><line x1="0" y1="160" x2="760" y2="160" stroke="#47516d" stroke-width="1"/><polyline points="${points}" fill="none" stroke="#e3b04b" stroke-width="3" vector-effect="non-scaling-stroke"/></svg><div class="rj-muted">${values.length-1} closures · recorded P&amp;L from ${INR(lo)} to ${INR(hi)}</div>`;
 }
 function editEntry(t){
  if(!t)return;
  const modal=document.createElement('div');modal.className='rj-modal';modal.innerHTML=`<div class="rj-dialog" role="dialog" aria-modal="true" aria-labelledby="rj-modal-title"><h3 id="rj-modal-title">Trade notes — ${esc(t.symbol)}</h3><p class="rj-muted">${esc(t.direction)} ${t.qty} · ${signed(t.net_pnl)}</p><form id="rj-note-form"><label>Trade setup<input name="setup" maxlength="120" value="${esc(t.setup)}" placeholder="Breakout, pullback…"></label><label>Mindset / emotion<input name="emotion" maxlength="80" value="${esc(t.emotion)}" placeholder="Calm, rushed…"></label><label>Tags<input name="tags" maxlength="200" value="${esc(t.tags)}" placeholder="discipline, trend"></label><label>What did you learn?<textarea name="notes" maxlength="3000" rows="5" placeholder="My trade review…">${esc(t.notes)}</textarea></label><div class="rj-dialog-actions"><button type="button" class="rj-cancel">Cancel</button><button type="submit" class="rj-save">Save Journal</button></div></form></div>`;
  document.body.appendChild(modal);const close=()=>modal.remove();modal.querySelector('.rj-cancel').onclick=close;modal.onclick=e=>{if(e.target===modal)close()};
  modal.querySelector('input').focus();modal.querySelector('form').onsubmit=async e=>{e.preventDefault();const form=new FormData(e.currentTarget);const payload=Object.fromEntries(['setup','emotion','tags','notes'].map(k=>[k,String(form.get(k)||'')]));try{await api('/journal/'+t.id,{method:'PUT',body:JSON.stringify(payload)});close();toast('Journal notes saved');await renderTradingJournal()}catch(err){toast(err.message,true)}};
 }
})();
