'use strict';

const el = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const normalize = value => String(value ?? '').normalize('NFKD').toLocaleLowerCase('en-US').replace(/[^a-z0-9]+/g,' ').trim();
const matches = (query, haystack) => normalize(query).split(' ').every(term => normalize(haystack).includes(term));
const dateLabel = iso => new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z'));
const stateNames = {AR:'Arkansas',AZ:'Arizona',CA:'California',CT:'Connecticut',FL:'Florida',GA:'Georgia',ID:'Idaho',IL:'Illinois',KS:'Kansas',LA:'Louisiana',MA:'Massachusetts',MI:'Michigan',MO:'Missouri',NC:'North Carolina',NE:'Nebraska',OH:'Ohio',OR:'Oregon',TX:'Texas',UT:'Utah',VA:'Virginia',WA:'Washington'};
const links = items => items?.length ? '<ul class="detail-links">'+items.map(renderLink).map(link=>'<li>'+link+'</li>').join('')+'</ul>' : '';
const safeUrl = value => {
  try { const url = new URL(value); return /^https?:$/.test(url.protocol) ? url.href : null; }
  catch { return null; }
};
function renderLink(item){
  const url = safeUrl(item.url);
  return url ? '<a href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">'+escape(item.title || item.text || url)+'</a>' : escape(item.text || item.title);
}
const state = {sites:[],figures:[],reviews:[],figuresBySite:new Map(),sitePage:0,figPage:0,returnHash:'',returnFocus:null};
const siteControls = ['site-query','site-state','site-housing','site-noise'];
const sitePageSize=12;
const figPageSize=6;

function controlsOptions(){
  const control=el('site-state');
  const selected=control.value;
  control.replaceChildren(new Option('All states',''));
  const list=[...new Set(state.sites.map(s=>s.state))];
  list.sort((a,b)=>(stateNames[a]||a).localeCompare(stateNames[b]||b));
  for(const code of list) control.append(new Option((stateNames[code]||code)+' ('+code+')',code));
  control.value=selected;
}

function card({title,tag,subtitle,image,href,action,chips=[]}){
  const img=image?'<a class="card-visual" href="'+href+'" tabindex="-1" aria-hidden="true"><img src="'+escape(image)+'?full=1" alt="" loading="lazy"></a>':'';
  const labels=chips.length?'<div class="chips">'+chips.map(c=>'<span class="chip '+escape(c.cls)+'">'+escape(c.text)+'</span>').join('')+'</div>':'';
  return '<article class="card">'+img+'<div class="card-body"><small>'+escape(tag)+'</small><h3>'+escape(title)+'</h3><p>'+escape(subtitle)+'</p>'+labels+'<a class="card-open" href="'+href+'" aria-label="'+escape(action+': '+title)+'">'+escape(action)+'</a></div></article>';
}

function pager(parent,page,count,size,callback){
  const pages=Math.ceil(count/size);
  if(pages<2){parent.replaceChildren();return;}
  parent.innerHTML='<button type="button" data-step="-1" '+(page===0?'disabled':'')+'>Previous</button><span>Page '+(page+1)+' of '+pages+'</span><button type="button" data-step="1" '+(page+1===pages?'disabled':'')+'>Next</button>';
  for(const button of parent.querySelectorAll('button')){
    button.addEventListener('click',()=>callback(page+Number(button.dataset.step)));
  }
}

function renderSites(){
  const [query,area,housing,noise]=siteControls.map(id=>el(id).value);
  const rows=state.sites.filter(s=>{
    const has=state.figuresBySite.has(s.id);
    return (!area||area===s.state) && (!housing||housing===s.housing) &&
      (!noise||(noise==='yes'&&has)||(noise==='no'&&!has)) &&
      matches(query,[s.id,s.title,s.operator,s.location,s.category,stateNames[s.state],...Object.values(s.detail||{})].join(' '));
  });
  el('site-total').textContent=rows.length+' '+(rows.length===1?'site':'sites');
  const slice=rows.slice(state.sitePage*sitePageSize,(state.sitePage+1)*sitePageSize);
  el('site-cards').innerHTML=slice.map(s=>card({
    title:s.title,tag:s.operator+' · '+s.id,subtitle:s.location,image:s.image,href:'#site='+encodeURIComponent(s.id),action:'View site record',
    chips:[{cls:s.housing.toLowerCase(),text:s.housing==='Inside'?'Housing inside ¼ mile':s.housing==='Outside'?'No housing identified inside':'Housing unresolved'},
      ...(state.figuresBySite.has(s.id)?[{cls:'exhibit',text:'FAA exhibit'}]:[])]
  })).join('')||'<p>No site records match these filters.</p>';
  pager(el('site-pages'),state.sitePage,rows.length,sitePageSize,page=>{
    state.sitePage=page;renderSites();el('directory').scrollIntoView();
  });
}

function renderFigures(){
  const q=el('fig-query').value;
  const rows=state.figures.filter(x=>matches(q,[x.title,...x.sites,...x.sites.map(id=>state.sites.find(s=>s.id===id)?.title)].join(' ')));
  const slice=rows.slice(state.figPage*figPageSize,(state.figPage+1)*figPageSize);
  el('fig-cards').innerHTML=slice.map(x=>card({
    title:x.title,tag:x.sites.join(' · '),subtitle:x.notes[0]?.slice(0,150)+(x.notes[0]?.length>150?'…':'')||'FAA contour figure',
    image:x.image,href:'#exhibit='+encodeURIComponent(x.id),action:'View contours'
  })).join('')||'<p>No FAA exhibits match this search.</p>';
  pager(el('fig-pages'),state.figPage,rows.length,figPageSize,page=>{
    state.figPage=page;renderFigures();el('noise').scrollIntoView();
  });
}

function expandSections(parent,sections){
  const inline = list => list.map(renderLink).join('');
  function blockHtml(b){
    if(b.type==='subhead')return '<h3>'+inline(b.runs)+'</h3>';
    if(b.type==='paragraph')return '<p>'+inline(b.runs)+'</p>';
    return '<div class="table-wrap"><table><tbody>'+b.rows.map((r,i)=>'<tr>'+r.map(c=>{
      const tag=i===0?'th':'td';
      return '<'+tag+(i===0?' scope="col"':'')+'>'+c.map(p=>'<p>'+inline(p)+'</p>').join('')+'</'+tag+'>';
    }).join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  parent.innerHTML=sections.map(s=>'<details><summary>'+escape(s.title)+'</summary><div class="expanded">'+s.blocks.map(blockHtml).join('')+'</div></details>').join('');
}

function siteDetail(s){
  const fields=Object.entries(s.detail||{}).map(([k,v])=>'<div><dt>'+escape(k)+'</dt><dd>'+escape(v)+'</dd></div>').join('');
  const figs=state.figuresBySite.get(s.id);
  const sources=(s.sources||[]).length?'<h3>Source records</h3>'+links(s.sources):'';
  const latest=s.lastUpdate?'<p><strong>Verified update on '+escape(dateLabel(s.lastUpdate.checked))+'</strong> '+escape(s.lastUpdate.summary)+'</p>':'';
  return '<p class="kicker">'+escape(s.category+' · '+s.id)+'</p><h2 id="detail-title">'+escape(s.title)+'</h2><p>'+escape(s.operator+' · '+s.location)+'</p>'+
    (s.coordinates?'<p>'+escape(s.coordinates)+'</p>':'')+
    (s.image?'<figure class="detail-image"><a href="'+escape(s.image)+'?full=1" target="_blank" rel="noopener noreferrer"><img src="'+escape(s.image)+'?full=1" alt="'+escape('Atlas aerial exhibit for '+s.title)+'"></a><figcaption>'+escape(s.caption)+'</figcaption></figure>':'')+
    latest+'<dl class="detail-fields">'+fields+'</dl>'+
    (figs?'<h3>Related FAA noise exhibits</h3><ul class="detail-links">'+figs.map(f=>'<li><a href="#exhibit='+encodeURIComponent(f.id)+'">'+escape(f.title)+'</a></li>').join('')+'</ul>':'')+sources;
}

function figureDetail(f){
  return '<p class="kicker">FAA noise exhibit</p><h2 id="detail-title">'+escape(f.title)+'</h2><figure class="detail-image"><a href="'+escape(f.image)+'?full=1" target="_blank" rel="noopener noreferrer"><img src="'+escape(f.image)+'?full=1" alt="'+escape('Modeled FAA noise exhibit for '+f.title)+'"></a><figcaption><a href="'+escape(f.image)+'?full=1" target="_blank" rel="noopener noreferrer">Open full exhibit image</a></figcaption></figure>'+
    f.notes.map(n=>'<p>'+escape(n)+'</p>').join('')+
    '<p class="detail-action">'+f.sites.map(id=>'<a href="#site='+encodeURIComponent(id)+'">Site record '+escape(id)+'</a>').join(' &nbsp; ')+'</p>'+
    (f.sources.length?'<h3>Source records</h3>'+links(f.sources):'');
}

function openFromHash(){
  const dialog=el('detail');
  let raw;
  try{raw=decodeURIComponent(location.hash);}catch{return;}
  const [kind,key]=raw.slice(1).split('=');
  if(!key || !['site','exhibit'].includes(kind)){if(dialog.open)dialog.close();return;}
  const record=kind==='site'?state.sites.find(s=>s.id===key):state.figures.find(f=>f.id===key);
  if(!record)return;
  el('detail-content').innerHTML=kind==='site'?siteDetail(record):figureDetail(record);
  if(!dialog.open){
    state.returnFocus=document.activeElement;
    if(!state.returnHash)state.returnHash=kind==='site'?'#directory':'#noise';
    dialog.showModal();
  }
  dialog.querySelector('button').focus();
  dialog.scrollTop=0;
}

function applyReviews(reviews){
  const sites=new Map(state.sites.map(s=>[s.id,s]));
  for(const review of [...reviews].sort((a,b)=>a.checked.localeCompare(b.checked))){
    for(const change of review.changes){
      const prev=sites.get(change.id);
      if(!prev&&change.action!=='add')continue;
      const next={...prev,id:change.id};
      for(const field of ['title','state','operator','location','housing','category']){
        if(change[field])next[field]=change[field];
      }
      next.detail={...prev?.detail,...change.detail};
      next.sources=[...new Map([...(prev?.sources||[]),...change.sources].map(x=>[x.url,x])).values()];
      next.lastUpdate={checked:review.checked,summary:change.summary};
      sites.set(next.id,next);
    }
  }
  state.sites=[...sites.values()];
}

function renderReviews(reviews){
  const front=el('review-status');
  if(!reviews.length){el('review-log').innerHTML='<p>No monthly reviews have been posted yet.</p>';return;}
  const latest=reviews.find(r=>r.kind==='review');
  if(latest)front.textContent='Reviewed '+dateLabel(latest.checked);
  else front.textContent='Web edition published '+dateLabel(reviews[0].checked);
  el('review-log').innerHTML=reviews.map(r=>'<article class="review-card"><time datetime="'+escape(r.checked)+'">'+escape(dateLabel(r.checked))+'</time><h3>'+
    (r.kind==='publication'?'Web edition published':'Monthly source review')+'</h3><p>'+escape(r.summary)+'</p>'+
    (r.changes.length?'<ul>'+r.changes.map(c=>'<li><a href="#site='+encodeURIComponent(c.id)+'">'+escape(c.title||c.id)+'</a> '+escape(c.summary)+'</li>').join('')+'</ul>':'')+
    links(r.sources)+'</article>').join('');
}

siteControls.forEach(id=>el(id).addEventListener(id==='site-query'?'input':'change',()=>{state.sitePage=0;renderSites();}));
el('fig-query').addEventListener('input',()=>{state.figPage=0;renderFigures();});
window.addEventListener('hashchange',openFromHash);
document.addEventListener('click',e=>{
  const link=e.target.closest('a[href^="#site="],a[href^="#exhibit="]');
  if(link&&!el('detail').open&&!location.hash.includes('='))state.returnHash=location.hash;
});
el('detail').addEventListener('close',()=>{
  if(location.hash.includes('='))history.replaceState(null,'',state.returnHash||'#directory');
  if(state.returnFocus?.isConnected)state.returnFocus.focus();
  state.returnHash='';
});
async function requestJson(path){
  const response=await fetch(path);
  if(!response.ok)throw new Error('Request failed');
  return response.json();
}
async function boot(){
  try{
    const [atlas,reviews]=await Promise.all([requestJson('/atlas.json'),requestJson('/api/reviews').catch(()=>null)]);
    state.sites=atlas.sites;
    state.figures=atlas.exhibits;
    for(const f of state.figures) for(const id of f.sites){
      const group=state.figuresBySite.get(id)||[];group.push(f);state.figuresBySite.set(id,group);
    }
    if(reviews){
      state.reviews=reviews.entries;
      applyReviews(state.reviews);
      renderReviews(state.reviews);
    }else el('review-log').innerHTML='<p>Review history is temporarily unavailable. The baseline atlas is available.</p>';
    controlsOptions();
    renderSites();
    renderFigures();
    expandSections(el('noise-methods'),atlas.noiseMethods);
    expandSections(el('public-records'),atlas.sources.filter(s=>!['Reading the atlas','Site index'].includes(s.title)));
    expandSections(el('method-records'),[...atlas.sources.filter(s=>s.title==='Reading the atlas'),...atlas.companion]);
    openFromHash();
  }catch{
    const error='<p>The atlas could not load. Reload this page to try again.</p>';
    el('site-cards').innerHTML=error;
    el('fig-cards').innerHTML=error;
    el('review-log').innerHTML=error;
  }
}
boot();
