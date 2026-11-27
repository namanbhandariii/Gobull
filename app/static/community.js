/* GOBULL Community: admin-only announcements, opted-in member reactions. */
'use strict';
const gbPreviousRenderCommunity = renderPage;
renderPage = async function(){
  if(state.page === 'community') return gbRenderCommunity();
  return gbPreviousRenderCommunity();
};
const gbCommunityDate = t => new Date(t*1000).toLocaleString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
let gbCommunityPage = 0;
async function gbRenderCommunity(page=0){
  gbCommunityPage=page;
  const data = await api('/community?page='+page+'&limit=12');
  if(state.page!=='community')return;
  const admin=state.user?.role==='admin';
  const content=$('#content');
  content.innerHTML=`<div class="gb-community">
    <div class="gb-community-head"><div><div class="eyebrow">GOBULL / ANNOUNCEMENTS</div><h1>Community</h1><p>Updates from the GOBULL team. Members can react, but only admins can post.</p></div><span class="gb-community-count">◉ ${data.member_count} members</span></div>
    <div class="gb-community-intro"><span class="gb-community-shield">✦</span><div><strong>GOBULL Announcements</strong><small>Admin-only posts · Members can react · No public replies or direct messages</small></div>${data.joined?'<button id="gb-cm-leave" class="btn secondary">Leave</button>':'<button id="gb-cm-join" class="btn primary">Join community</button>'}</div>
    ${admin?`<section class="gb-community-compose"><h2>Publish an announcement <span class="gb-community-admin">ADMIN</span></h2><form id="gb-cm-publish"><label for="gb-cm-title">Headline</label><input id="gb-cm-title" name="title" required minlength="1" maxlength="140" placeholder="What's new at GOBULL?"><label for="gb-cm-body">Message</label><textarea id="gb-cm-body" name="body" rows="5" required minlength="1" maxlength="3000" placeholder="Share a market update, learning tip or important announcement..."></textarea><div class="gb-community-compose-actions"><small>Plain text only · Maximum 3,000 characters</small><button type="submit" class="btn primary">Publish to community</button></div></form></section>`:''}
    <div class="gb-community-feedhead"><h2>Latest announcements</h2><button id="gb-cm-refresh" class="btn secondary">↻ Refresh</button></div>
    <div class="gb-community-posts">${data.posts.length?data.posts.map(p=>`<article class="gb-community-post" data-cm-post="${p.id}">
      <div class="gb-community-postmeta"><div class="gb-community-avatar">G</div><div><strong>${esc(p.author)} <span class="gb-community-admin">ADMIN</span></strong><small>${esc(gbCommunityDate(p.created_at))}</small></div>${p.pinned?'<span class="gb-community-pin">📌 Pinned</span>':''}</div>
      <h3>${esc(p.title)}</h3><p class="gb-community-message">${esc(p.body)}</p>
      <div class="gb-community-reacts">${data.allowed_reactions.map(e=>`<button type="button" class="gb-community-react ${p.my_reaction===e?'selected':''}" data-cm-reaction="${e}" data-cm-id="${p.id}" ${data.joined?'':'disabled title="Join the community first"'} aria-label="React with ${e}">${e} <span>${Number(p.reactions[e]||0)}</span></button>`).join('')}</div>
      ${admin?`<div class="gb-community-mod"><button type="button" data-cm-pin="${p.id}" data-pinned="${p.pinned?'true':'false'}">${p.pinned?'Unpin':'Pin announcement'}</button><button type="button" class="gb-community-delete" data-cm-delete="${p.id}">Delete</button></div>`:''}
    </article>`).join(''):'<div class="gb-community-empty"><strong>No announcements yet</strong><p>News from the GOBULL team will appear here.</p></div>'}</div>
    <div class="gb-community-pagination">${page>0?'<button type="button" class="btn secondary" id="gb-cm-prev">← Previous</button>':''}${(page+1)*data.limit<data.total?'<button type="button" class="btn secondary" id="gb-cm-next">Next →</button>':''}</div>
    <p class="gb-community-note">This is an educational community. Posts are announcements, not investment recommendations. Never share passwords, OTPs or account information.</p>
  </div>`;
  const update=()=>gbRenderCommunity(gbCommunityPage).catch(err=>toast(err.message,true));
  $('#gb-cm-refresh').onclick=update;
  if($('#gb-cm-join')) $('#gb-cm-join').onclick=async()=>{try{await post('/community/join',{});toast('You joined GOBULL Community');await update()}catch(e){toast(e.message,true)}};
  if($('#gb-cm-leave')) $('#gb-cm-leave').onclick=async()=>{if(!confirm('Leave the community? Your reactions will be removed.'))return;try{await post('/community/leave',{});toast('You left the community');await update()}catch(e){toast(e.message,true)}};
  if($('#gb-cm-publish')) $('#gb-cm-publish').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget;const button=form.querySelector('[type=submit]');button.disabled=true;try{await post('/community/posts',{title:form.querySelector('[name="title"]').value.trim(),body:form.querySelector('[name="body"]').value.trim()});toast('Announcement published');await gbRenderCommunity(0)}catch(err){toast(err.message,true);button.disabled=false}};
  $$('[data-cm-reaction]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const id=b.dataset.cmId;const emoji=b.dataset.cmReaction;const parent=b.closest('.gb-community-post');const selected=parent.querySelector('.gb-community-react.selected');await api('/community/posts/'+id+'/reaction',{method:'PUT',body:JSON.stringify({emoji:selected===b?null:emoji})});await update()}catch(err){toast(err.message,true);b.disabled=false}});
  $$('[data-cm-pin]').forEach(b=>b.onclick=async()=>{try{await api('/community/posts/'+b.dataset.cmPin+'/pin',{method:'PUT',body:JSON.stringify({pinned:b.dataset.pinned!=='true'})});await update()}catch(e){toast(e.message,true)}});
  $$('[data-cm-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('Permanently delete this announcement and all its reactions?'))return;try{await api('/community/posts/'+b.dataset.cmDelete,{method:'DELETE'});toast('Announcement deleted');await update()}catch(e){toast(e.message,true)}});
  if($('#gb-cm-prev'))$('#gb-cm-prev').onclick=()=>gbRenderCommunity(page-1).catch(e=>toast(e.message,true));
  if($('#gb-cm-next'))$('#gb-cm-next').onclick=()=>gbRenderCommunity(page+1).catch(e=>toast(e.message,true));
}
