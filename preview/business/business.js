'use strict';
const $=s=>document.querySelector(s),app=$('#app'), money=n=>'R '+Number(n).toLocaleString('en-ZA',{minimumFractionDigits:2,maximumFractionDigits:2}), esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tabs=[['overview','Overview'],['catalogue','Products'],['stock','Stock & suppliers'],['orders','Online orders'],['bargain','Bargain inbox'],['fulfilment','Fulfilment'],['support','Returns & warranty'],['reports','Reports'],['settings','Shop settings']];
let type=null,shop=null,state=null,page='overview',query='',timer;
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';clearTimeout(timer);timer=setTimeout(()=>$('#toast').style.display='none',3500)}
const storageKey=t=>'lmBusinessReview:'+t;
let snapshot,inventoryView='all';
function decode(raw,conf){
  if(raw===null)return fresh(conf);
  const data=JSON.parse(raw);
  if(!['products','orders','bargains','cases','receipts','history'].every(k=>Array.isArray(data?.[k])) ||
     !data.products.length || data.products.some(p=>!p || !Number.isInteger(p.qty)) ||
     [...data.orders,...data.bargains].some(x=>!data.products[x?.item]) ||
     data.cases.some(c=>!c))throw Error('Incomplete shop data');
  return data;
}
function displayName(data,conf){
  return typeof data.displayName==='string' && data.displayName.trim() ? data.displayName : conf.name;
}
function orderTask(o){
  if(o.cancellation?.state==='Pending')return 'cancel';
  if(o.issue)return '';
  if(o.status==='Ready')return 'ready';
  if(o.status==='Handed to LocalRide')return 'dispatch';
  if(o.connected&&o.status==='Paid · demo')return 'accept';
  return ['Paid · demo','Accepted','Preparing'].includes(o.status)?'prepare':'';
}
function tasks(data){
  const work=data.orders.map(orderTask);
  return [
    ...Object.entries({cancel:'Cancellation requests',accept:'Orders to accept',ready:'Ready for handover',
      prepare:'Orders to prepare',dispatch:'Track deliveries'}).map(([kind,label])=>
      ['orders',label,work.filter(k=>k===kind).length,kind]).filter(row=>row[2]||row[3]==='prepare'),
    ['bargain','Open Bargains',data.bargains.filter(b=>b.status==='Open').length],
    ['support','Cases awaiting review',data.cases.filter(c=>c.status==='Awaiting review').length]
  ];
}
function shopSummary(t){
  try{
    const raw=localStorage.getItem(storageKey(t));

    const data=decode(raw,shops[t]);
    const count=tasks(data).reduce((n,row)=>n+row[2],0);
    return '<small class="business-summary">'+esc(displayName(data,shops[t]))+'</small>'+
      '<span class="pending">'+(count?count+(count===1?' task':' tasks'):'Up to date')+'</span>';
  }catch{return '<small>Saved workspace unavailable</small>'}
}
function closeEditor(){document.querySelector('.modal')?.remove()}
function save(){
  try{
    if(localStorage.getItem(storageKey(type))!==snapshot){
      select(type);toast('This shop changed in another tab. Review the latest details and try again.');return false;
    }
    if(window.sharedShop) return window.sharedShop.write(type,state,snapshot);
    const next=JSON.stringify(state);
    localStorage.setItem(storageKey(type),next);
    snapshot=next;
    return true;
  }catch{
    closeEditor();
    state=null;
    render();
    toast('Changes could not be saved. Check browser storage and reopen the shop.');
    return false;
  }
}
function select(t){
  if(typeof localAccess!=='undefined'&&t!==localAccess.kind)return;
  if(!Object.hasOwn(shops,t))return choose();
  closeEditor();
  type=t;shop=shops[t];inventoryView='all';page='overview';query='';supportOrder='';
  snapshot=undefined;
  try{
    snapshot=localStorage.getItem(storageKey(t));
    state=decode(snapshot,shop);
  }catch{state=null}
  location.hash=t;
  expireDue();
  render();
}
function go(p,filter='all',search=''){
  inventoryView=filter;
  const changed=p!==page;
  page=p;query=search;render();
  if(changed)app.querySelector('.work')?.classList.add('page-in');
  window.scrollTo({top:0,behavior:'instant'});
}
function available(p){return p.qty-p.reserved}
// One labelled icon set for shop selection, navigation and common actions.
const symbols={
  history:'M3 11a9 9 0 1 1 2 7M3 4v7h7M12 7v5l4 2',
  alert:'M12 3L2 21h20zM12 9v5m0 3v.2',
  plus:'M4 12h16M12 4v16',minus:'M4 12h16',
  variant:'M3 4h11v11H3zM9 19v2h12V9h-3M6 9.5h5M8.5 7v5',
  price:'M3 3h9l10 10-9 9L3 12zM8 8h.1M11 15l4-4',
  supplier:'M3 21V7l9-4 9 4v14M1 21h22M8 21V11h8v10M8 15h8',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  show:'M2 12Q12-3 22 12Q12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  hide:'M3 3l18 18M9 6q8-2 13 6l-3 4M5 8l-3 4q5 8 13 6',
  messages:'M21 10a9 7 0 0 1-11 7l-6 3 1-5a9 7 0 1 1 16-5M8 9h8M8 12h5',
  furniture:'M5 10V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M6 14v-2a2 2 0 0 0-4 0v5q0 2 2 2h16q2 0 2-2v-5a2 2 0 0 0-4 0v2zM5 19v2m14-2v2',
  electronics:'M2 4h20v13H2zM12 17v3m-5 0h10',
  fashion:'M8 3l-6 3 2 6 3-2v11h10V10l3 2 2-6-6-3a4 4 0 0 1-8 0z',
  hardware:'M21 6a6 6 0 0 1-8 8l-7 7a2 2 0 0 1-3-3l7-7a6 6 0 0 1 8-8l-4 4 3 3z',
  general:'M4 11v10h16V11M2 9l2-6h16l2 6a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0zM9 21v-6h6v6',
  pawn:'M12 2l9 4v6q0 6-9 10-9-4-9-10V6zM8 12l3 3 5-6',
  switchShop:'M3 7h17l-4-4m5 14H4l4 4',
  overview:'M3 10l9-7 9 7v10H15v-7H9v7H3z',
  catalogue:'M3 4h18v16H3zM9 4v16m4-11h4m-4 5h3',
  stock:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M8 4.5l9 5',
  orders:'M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6m-6 4h4',
  clip:'M20 11l-8 8a6 6 0 0 1-9-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  negotiate:'M3 8h17l-5-5M21 16H4l5 5',
  send:'M3 3l19 9-19 9 3-9zM6 12h16',
  bargain:'M3 3h9l10 10-9 9L3 12zM8 8h.1M11 15l4-4',
  fulfilment:'M3 17V5h12v12H9m6-9h4l3 5v4h-2m-5 0h1M9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0m11 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  support:'M9 4L3 10l6 6M3 10h12a6 6 0 0 1 0 12h-4',
  reports:'M3 3v18h18M8 16v-5m5 5V5m5 11V9',
  team:'M15 21v-2a6 6 0 0 0-12 0v2M9 11a4 4 0 1 1 0-8 4 4 0 1 1 0 8M16 4a4 4 0 0 1 0 7M17 14q5 1 5 7',
  shield:'M12 2l9 4v6q0 6-9 10-9-4-9-10V6zM8 12l3 3 5-6',
  settings:'M3 7h5m5 0h8M3 17h10m5 0h3M8 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M13 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0',
  check:'M4 12l5 5L20 6',
  card:'M2 5h20v14H2zM2 10h20M6 15h4',
  close:'M6 6l12 12M6 18L18 6',
  next:'M9 5l7 7-7 7',receive:'M4 13v7h16v-7M12 3v12m-5-5 5 5 5-5'
};
function glyph(name){
  return '<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"><path d="'+symbols[name]+'"/></svg>';
}
function navItem([k,label]){
  const short={overview:'Home',catalogue:'Products',stock:'Stock',orders:'Orders',bargain:'Bargains',
    fulfilment:'Handover',special:{fashion:'Sizes',electronics:'Serials',general:'Offers',hardware:'Quotes',furniture:'Storage'}[type],
    support:'Returns',reports:'Reports',settings:'Settings'};
  return '<button data-page="'+k+'" '+(page===k?'aria-current="page"':'')+'>'+
    glyph(k==='special'?type:k)+'<span class="wide-label">'+esc(label)+'</span><span class="short-label">'+short[k]+'</span></button>';
}
function brand(){return '<div class="brand"><img src="/brand/localmarket-mark.svg" alt=""><div>LocalMarket <small>Business Dashboard</small></div></div>'}
function choose(){
  closeEditor();state=null;type=null;shop=null;location.hash='choose';
  document.title='LocalMarket Dashboard · Choose business';
  const specialist=window.sharedShop?'':'<a class="choice specialist" href="/" style="--a:#00634e;--soft:#e5f3ec"><span class="choiceicon">'+glyph('pawn')+'</span><h2>Pawn & second-hand</h2><small>Specialist workspace</small><b>Open ↗</b></a>';
  app.innerHTML='<section class="picker">'+brand()+'<div class="hero"><h1>What kind of business?</h1><p>Choose a shop to see its sales and tasks.</p></div>'+
    '<div class="choices">'+Object.entries(shops).map(([k,s])=>
    '<button class="choice" data-type="'+k+'" style="--a:'+s.color+';--soft:'+s.soft+'"><span class="choiceicon">'+glyph(k)+'</span>'+
    '<h2>'+esc(s.title)+'</h2>'+shopSummary(k)+'<b>'+glyph('next')+'</b></button>').join('')+specialist+
    '</div><details class="note"><summary>About these demo shops</summary><p>Fictional shops only. No registration or licence checks. Pawn, restricted goods and finance require separate checks.</p></details></section>';
  window.scrollTo(0,0);
}
function header(){
  const label=page==='chat'?'Messages':tabs.find(x=>x[0]===page)?.[1]||shop.special;
  return '<div class="mast"><div><h1>'+esc(label)+'</h1><p>'+esc(displayName(state,shop))+'</p></div><div class="actions">'+
    (window.shopChat?.button()||'')+'<button data-act="choose" aria-label="Change business">'+glyph('switchShop')+'<span class="wide-label">Change business</span><span class="short-label">Switch</span></button></div></div>';
}
function render(){if(!shop)return choose();document.title='LocalMarket Dashboard · '+shop.title;if(!state){
  app.innerHTML=panel(esc(shop.title),'<p>Cannot open this fictional shop. Check your browser storage or choose another business. Resetting removes only this shop’s saved demo data.</p><div class="actions"><button data-type="'+type+'">Try again</button><button data-act="choose">Change business</button>'+(snapshot!==undefined?'<button data-act="reset">Reset fictional shop</button>':'')+'</div>');
  return;
}
const theme=shopTheme();
app.innerHTML='<div class="shell '+type+'" style="--accent:'+theme.color+';--soft:'+theme.soft+';--bg:'+theme.bg+'"><aside class="side">'+brand()+'<div class="shopbadge">'+(state.profile?.mark||state.profile?.tagline?shopIdentity(displayName(state,shop),state.profile):'<b>'+esc(displayName(state,shop))+'</b>')+'<small>'+esc(shop.title)+' · Owner demo</small></div><nav aria-label="Business navigation">'+[...tabs.slice(0,6),['special',shop.special],...tabs.slice(6)].map(navItem).join('')+'</nav><div class="sub">Review only · no live account</div></aside><section class="work">'+header()+views[page]()+'</section></div>'}
function card(p,i){return '<article class="product"><img src="/business/images/p'+p.image+'.webp" alt="Illustrative demo product"><div class="pbody"><span class="badge '+(p.published?'listed':'draft')+'">'+(p.published?'Listed (demo)':'Draft')+'</span><h3>'+esc(p.name)+'</h3><p class="muted">'+esc(p.variant)+' · '+esc(p.id)+'</p><p><strong>'+money(p.price)+'</strong> · '+available(p)+' available</p><button data-act="toggle" data-id="'+i+'">'+(p.published?'Unlist demo':'List demo')+'</button>'+
  '</div></article>'}
function panel(title,body){return '<section class="panel"><h2>'+title+'</h2>'+body+'</section>'}
function stats(){return [['Listed demo products',state.products.filter(p=>p.published).length,'Review catalogue'],[shop.stockLabel,state.products.reduce((n,p)=>n+available(p),0),'Excludes reservations'],['Online orders',state.orders.filter(o=>!['Delivered','Collected','Cancelled','Rejected'].includes(o.status)).length,'Synthetic only'],['Needs attention',state.products.filter(lowStock).length+state.orders.filter(o=>o.cancellation?.state==='Pending').length+state.cases.filter(c=>c.status==='Awaiting review').length,shop.attention]].map(x=>'<div class="metric"><span>'+esc(x[0])+'</span><b>'+x[1]+'</b><span>'+esc(x[2])+'</span></div>').join('')}
function salesSummary(orders){
  const counts=[0,0,0];
  let cents=0;
  for(const o of orders){
    if(['Rejected','Cancelled'].includes(o.status))continue;
    if(['Collected','Delivered'].includes(o.status)){
      counts[0]++;
      cents+=Math.round(orderGoods(o)*100);
    }else counts[o.status==='Pending payment'?2:1]++;
  }
  return {counts,total:cents/100};
}
function salesOverview({counts,total}=salesSummary(state.orders)){
  const labels=['completed','in progress','unpaid'];
  const link=page==='overview'?'<button data-page="reports">'+glyph('reports')+' Reports</button>':'';
  return '<section class="sales"><div><small>Completed sales · all time</small><strong>'+money(total)+'</strong>'+link+'</div>'+
    '<div class="sales-track" aria-hidden="true">'+counts.map(n=>'<i style="flex:'+n+'"></i>').join('')+'</div>'+
    '<div class="sales-counts">'+counts.map((n,i)=>'<span>'+n+' '+labels[i]+'</span>').join('')+'</div>'+
    '<small>Demo goods only · before fees and refunds</small></section>';
}
function overview(){
  const jobs=tasks(state).filter(row=>row[2]>0);
  const next=(window.bargainInbox?'<div id="bid-task"></div>':'')+jobs.map(([key,label,count,kind])=>{
    const focus=key==='orders'?state.orders.findIndex(o=>orderTask(o)===kind):-1;
    const context=key==='support'?state.cases.find(c=>c.order&&c.status==='Awaiting review')?.order:'';
    return '<button class="job" data-page="'+key+'" '+(focus>=0?'data-focus="'+focus+'" ':'')+'data-context="'+esc(context||'')+'">'+glyph(key)+
      '<span>'+esc(label)+'</span><b>'+count+'</b>'+glyph('next')+'</button>';
  }).join('');
  const inventory=state.products.map((p,i)=>({p,i})).sort((a,b)=>available(a.p)-available(b.p)).map(({p,i})=>
    '<div class="row inventory-line"><img loading="lazy" src="/business/images/p'+p.image+'.webp" alt=""><div><strong>'+esc(p.name)+'</strong><small>'+
    esc(p.variant)+'</small><small class="'+(lowStock(p)?'low':'')+'">'+available(p)+' available · '+p.reserved+' reserved</small></div>'+
    '<button data-act="receive" data-id="'+i+'">'+glyph('receive')+'Receive stock</button></div>').join('');
  return connectionNotice()+salesOverview()+'<div class="panels daily">'+
    panel('Next actions',next+'<p class="caught-up">No pending tasks</p>')+
    panel('Stock check',(state.products.some(lowStock)?'<button class="stock-alert" data-page="stock" data-view="low">'+glyph('alert')+' Low stock · '+state.products.filter(lowStock).length+' to review '+glyph('next')+'</button>':'')+inventory+'<button class="manage" data-page="catalogue">'+glyph('catalogue')+' Manage catalogue</button>')+
    '</div><div class="metrics">'+stats()+'</div>'+panel(type==='fashion'?'Featured collection':'Catalogue preview',
      '<div class="gridcards">'+state.products.slice(0,3).map(card).join('')+'</div>');
}
const lowStock=p=>available(p)<=2;
function stockLabel(p){
  const n=available(p);
  return lowStock(p)?'<span class="stock-warn">'+glyph('alert')+(n?'Low · '+n+' left':'Out of stock')+'</span>':'<span class="in-stock">'+n+' available</span>';
}
function skuIdentity(p){
  return '<div class="sku-name"><img loading="lazy" alt="" src="/business/images/p'+p.image+'.webp"><div>'+
    '<h3>'+esc(p.name)+'</h3><span>'+esc(p.variant)+'</span><small>'+esc(p.id)+'</small></div></div>';
}
function matchesSku(p){
  return normalized([p.name,p.variant,p.id].join(' ')).includes(normalized(query));
}
function skuSearch(){
  return '<label class="sku-search">'+glyph('search')+'<input id="filter" type="search" aria-label="Search products" placeholder="Name, variant or SKU" value="'+esc(query)+'"></label>';
}
function catalogue(){
  const cards=state.products.map((p,i)=>{
    if(!matchesSku(p))return '';
    const action=(key,icon,text)=>'<button data-act="'+key+'" data-id="'+i+'">'+glyph(icon)+text+'</button>';
    return '<article class="product sku-card">'+skuIdentity(p)+
      '<div class="sku-figures"><strong>'+money(p.price)+'</strong>'+stockLabel(p)+
      '<span class="badge '+(p.published?'listed':'draft')+'">'+(p.published?'Listed':'Draft')+'</span></div>'+
      '<div class="sku-tools">'+action('price','price','Edit price')+action('variant','variant','Add variant')+
      action('toggle',p.published?'hide':'show',p.published?'Unlist':'List')+'</div></article>';
  }).join('');
  return '<div class="sku-controls">'+skuSearch()+'<button class="primary" data-act="newproduct">'+glyph('plus')+'Add product</button></div>'+
    '<div class="sku-list">'+(cards||'<p role="status">No products match this search.</p>')+'</div>';
}
function stock(){
  const low=state.products.filter(lowStock).length;
  const tab=(key,label,icon)=>'<button data-inventory="'+key+'" aria-pressed="'+(inventoryView===key)+'">'+glyph(icon)+label+'</button>';
  const tabs='<div class="stock-tabs">'+tab('all','Stock','stock')+tab('low','Low ('+low+')','alert')+tab('suppliers','Suppliers','supplier')+'</div>';
  if(inventoryView==='suppliers')return tabs+receivingHistory();
  const rows=state.products.map((p,i)=>({p,i})).filter(({p})=>matchesSku(p)&&(inventoryView==='all'||lowStock(p)))
    .sort((a,b)=>available(a.p)-available(b.p)).map(({p,i})=>
    '<article class="stock-card">'+skuIdentity(p)+
    '<div class="stock-stats"><span>On hand<b>'+p.qty+'</b></span><span>Reserved<b>'+p.reserved+'</b></span>'+
    '<span>Available<b>'+available(p)+'</b></span></div><div class="stock-foot">'+(lowStock(p)?stockLabel(p):'<small>'+esc(p.location||shop.location)+'</small>')+
    '<button class="primary" data-act="receive" data-id="'+i+'">'+glyph('receive')+'Receive stock</button></div></article>').join('');
  return tabs+skuSearch()+'<div class="inventory sku-list">'+(rows||
    '<p role="status">'+(inventoryView==='low'&&!low?'No low stock. Every variant has more than two available.':'No products match this search.')+'</p>')+'</div>';
}
const normalized=value=>value.trim().replace(/\s+/g,' ').toLowerCase();
function supplierDirectory(){
  const directory=new Map();
  for(const r of state.receipts){
    const key=normalized(r.supplier);
    if(!directory.has(key))directory.set(key,{name:r.supplier,receipts:[],skus:new Set()});
    const supplier=directory.get(key);
    supplier.receipts.push(r);
    if(r.sku)supplier.skus.add(r.sku);
  }
  return [...directory.values()];
}
function receivingHistory(){
  const suppliers=supplierDirectory();
  if(!suppliers.length)return panel('Suppliers','<p>Receive stock to add your first supplier.</p><button data-inventory="all">'+glyph('stock')+' Choose a product</button>');
  return '<div class="supplier-list">'+suppliers.map(({name,receipts,skus},i)=>{
    const history=receipts.map(r=>'<div class="receipt-row"><div><strong>'+esc(r.name)+'</strong>'+
      (r.sku?'<small>'+esc(r.variant)+' · '+esc(r.sku)+'</small>':'')+
      '<small>'+[r.reference,r.at&&new Date(r.at).toLocaleString('en-ZA')].filter(Boolean).map(esc).join(' · ')+'</small></div><b>+'+esc(r.qty)+'</b></div>').join('');
    return '<details class="panel supplier" '+(i===0?'open':'')+'><summary>'+glyph('supplier')+'<span>'+esc(name)+
      '<small>Receipts · '+receipts.length+' · Identified SKUs · '+skus.size+'</small></span>'+glyph('next')+'</summary>'+history+'</details>';
  }).join('')+'</div>';
}
function stockError(name,message){
  const form=$('#demoform');
  form.querySelector('[aria-invalid]')?.oninput();
  const input=form.elements[name];
  input.focus();
  input.select();
  input.setAttribute('aria-invalid','true');
  input.setAttribute('aria-describedby','stock-error');
  const warning=$('#stock-error')||document.createElement('small');
  warning.id='stock-error';
  warning.setAttribute('role','alert');
  warning.textContent=message;
  (input.closest('.qty-step')||input).after(warning);
  input.oninput=()=>{
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
    warning.remove();
  };
  return false;
}
function skuEditor(p,icon,action){
  const form=$('#demoform'),dialog=form.closest('.modal');
  dialog.classList.add('sku-editor');
  dialog.style.setProperty('--accent',shop.color);
  dialog.style.setProperty('--soft',shop.soft);
  const heading=dialog.querySelector('h2');
  heading.id='sku-editor-title';
  heading.innerHTML=glyph(icon)+heading.innerHTML;
  dialog.querySelector('[role=dialog]').setAttribute('aria-labelledby',heading.id);
  if(p)heading.insertAdjacentHTML('afterend',skuIdentity(p));
  form.querySelector('[type=submit]').innerHTML=glyph('check')+action;
  dialog.onkeydown=e=>{if(e.key==='Escape')$('#cancel').click()};
  return form;
}
function receivePreview(p){
  const form=skuEditor(p,'receive','Receive stock');
  const {qty,supplier}=form.elements;
  qty.inputMode='numeric';
  qty.select();
  const options=supplierDirectory();
  if(options.length){
    const list=document.createElement('datalist');
    list.id='supplier-options';
    for(const o of options)list.append(new Option(o.name,o.name));
    supplier.setAttribute('list',list.id);
    supplier.after(list);
    supplier.onfocus=()=>supplier.select();
    const recent=document.createElement('div');
    recent.className='supplier-picks';
    for(const {name} of options.slice(0,3)){
      const pick=document.createElement('button');
      pick.type='button';
      pick.textContent=name;
      pick.onclick=()=>{
        supplier.value=name;
        supplier.dispatchEvent(new Event('input',{bubbles:true}));
        form.elements.reference.focus();
      };
      recent.append(pick);
    }
    supplier.closest('label').after(recent);
  }
  const controls=document.createElement('div');
  controls.className='qty-step';
  controls.innerHTML='<button type="button" aria-label="Decrease quantity">'+glyph('minus')+'</button><button type="button" aria-label="Increase quantity">'+glyph('plus')+'</button>';
  const label=qty.closest('label');
  label.htmlFor=qty.id='units-in';
  label.after(controls);
  controls.firstChild.after(qty);
  controls.onclick=e=>{
    const button=e.target.closest('button');
    if(!button)return;
    qty.value=Math.max(1,Math.min(10000,Number(qty.value)+(button===controls.firstChild?-1:1)));
    qty.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const result=document.createElement('output');
  result.className='sku-result';
  controls.after(result);
  function refresh(){
    const n=Number(qty.value),before=available(p);
    const valid=Number.isSafeInteger(n)&&n>0&&n<=10000&&Number.isSafeInteger(n+p.qty);
    result.innerHTML=valid?'<span>Available <b>'+before+' → '+(before+n)+'</b></span><span>'+p.reserved+' reserved</span>'+
      '<span class="unit-track"><i style="width:'+(100*before/(before+n))+'%"></i></span>':'Check quantity';
  }
  qty.addEventListener('input',refresh);
  refresh();
}
function pricePreview(p){
  const form=skuEditor(p,'price','Save price');
  const field=form.elements.price;
  field.inputMode='decimal';
  field.select();
  const result=document.createElement('output');
  result.className='sku-result';
  field.closest('label').after(result);
  function refresh(){
    const amount=field.valueAsNumber;
    const diff=Math.round(amount*100)-Math.round(p.price*100);
    result.innerHTML=field.validity.valid&&Number.isSafeInteger(diff)?
      '<span>Current '+money(p.price)+'</span><b>'+(diff===0?'Unchanged':(diff>0?'+ ':'− ')+money(Math.abs(diff)/100))+'</b>':'Enter a valid price from R 1.';
  }
  field.addEventListener('input',refresh);
  refresh();
}
function variantPreview(parent){
  const form=skuEditor(parent,'variant','Save draft');
  form.elements.variant.placeholder={furniture:'Queen · walnut',electronics:'Model 42 · blue',fashion:'UK 10 · navy',general:'Box of 12',hardware:'Bag · 20 kg'}[type];
  form.elements.price.inputMode='decimal';
  if(parent){
    const existing=state.products.filter(p=>normalized(p.name)===normalized(parent.name)).map(p=>esc(p.variant));
    form.elements.variant.closest('label').insertAdjacentHTML('afterend','<details class="sku-existing"><summary>Existing variants ('+existing.length+')</summary>'+existing.join('<br>')+'</details>');
  }
}
function receiveStock(p){
  const previous=state.receipts.find(r=>r.sku===p.id);
  modal('Receive stock',[
    {name:'qty',label:'Quantity received',type:'number',min:1,value:1},
    {name:'supplier',label:'Fictional supplier',value:previous?.supplier||'Sample supplier'},
    {name:'reference',label:'Delivery note reference (optional)',optional:true}
  ],d=>{
    const qty=Number(d.qty),supplier=d.supplier.trim(),reference=d.reference.trim();
    if(!supplier)return stockError('supplier','Enter a supplier name.');
    if(!Number.isSafeInteger(qty) || qty<1 || qty>10000 || !Number.isSafeInteger(p.qty+qty)){
      return stockError('qty','Enter 1 to 10,000 whole units.');
    }
    if(reference && state.receipts.some(r=>r.sku===p.id && normalized(r.supplier)===normalized(supplier) &&
        normalized(r.reference||'')===normalized(reference))){
      return stockError('reference','Already received this SKU on this delivery note. Check the reference.');
    }
    p.qty+=qty;
    state.receipts.unshift({sku:p.id,name:p.name,variant:p.variant,qty,supplier,reference,at:Date.now()});
  });
  receivePreview(p);
}
const priceField=value=>({name:'price',label:'Selling price (R)',type:'number',min:1,step:'0.01',value});
function sellingPrice(value){
  const amount=Number(value);
  if(!/^\d+(?:\.\d{1,2})?$/.test(value) || amount<1 || !Number.isSafeInteger(Math.round(amount*100))){
    toast('Enter at least R 1 with up to two decimal places.');return null;
  }
  return amount;
}
function editPrice(p){
  modal('Edit price',[priceField(p.price)],d=>{
    const price=sellingPrice(d.price);
    if(price===null)return false;
    // Orders and Bargains retain their own quoted amounts.
    p.price=price;
  });
  pricePreview(p);
}
const specLabels={
  furniture:'Dimensions / weight / handling',
  electronics:'Serial recording / warranty notes',
  fashion:'Size range / collection',
  general:'Pack size / shelf details',
  hardware:'Pack weight / handling'
};
function addProduct(parent){
  const name=parent?[]:[{name:'name',label:'Product name',value:'Sample new item'}];
  modal(parent?'Add variant':'Add product',[
    ...name,{name:'variant',label:shop.attributes,value:parent?'':'Demo variant'},
    priceField(parent?.price??100),{name:'qty',label:'Quantity',type:'number',min:0,value:parent?0:5},
    {name:'spec',label:specLabels[type],optional:true}
  ],d=>{
    const name=parent?.name??d.name.trim(),variant=d.variant.trim(),price=sellingPrice(d.price),qty=Number(d.qty);
    if(price===null)return false;
    if(!name)return stockError('name','Enter a product name.');
    if(!variant)return stockError('variant','Enter the variant details.');
    if(!Number.isSafeInteger(qty)||qty<0)return stockError('qty','Use a whole quantity of zero or more.');
    if(state.products.some(p=>normalized(p.name)===normalized(name) && normalized(p.variant)===normalized(variant))){
      return stockError('variant','This variant already exists. Receive stock for its SKU.');
    }
    const id='LM-'+String(state.products.length+1).padStart(4,'0');
    state.products.push({id,name,price,qty,reserved:0,variant,spec:d.spec.trim()||'Illustrative only',
      location:shop.location,published:false,image:parent?.image??shop.products[0][0]});
    query='';
  });
  variantPreview(parent);
}
const paidStatus='Paid · demo';
function nextStatus(o){
  if(o.connected && o.issue)return null;
  if(o.connected && o.status===paidStatus)return 'Accepted';
  if(o.connected && o.status==='Accepted')return 'Preparing';
  if(!['Collection','LocalRide'].includes(o.method))return null;
  switch(o.status){
    case 'Pending payment':return paidStatus;
    case paidStatus:return 'Preparing';
    case 'Preparing':return 'Ready';
    case 'Ready':return o.method==='Collection'?'Collected':'Handed to LocalRide';
    case 'Handed to LocalRide':return o.method==='LocalRide'?'Delivered':null;
    default:return null;
  }
}
function connectionNotice(){
  return navigator.onLine?'':'<div class="note" role="status">Offline · Review saved orders. Reconnect and check the current status before continuing. No payment or handover is queued.</div>';
}
function orderButton(o,i){
  const next=nextStatus(o),payment=o.status==='Pending payment';
  const verbs={Preparing:'Start preparing',Ready:'Mark ready',Collected:'Confirm collection',
    'Handed to LocalRide':'Confirm LocalRide handover',Delivered:'Confirm delivery',Accepted:'Accept order'};
  const decision=(action,label)=>'<button data-act="decision" data-decision="'+action+'" data-id="'+i+
    '" data-ref="'+esc(o.id)+'" '+(navigator.onLine?'':'disabled')+'>'+glyph(action==='approve'?'check':'close')+' '+label+'</button>';
  if(o.connected && ['Cancelled','Rejected'].includes(o.status))
    return '<strong>Stock released</strong><p>No refund confirmed. Review payment separately.</p>';
  if(o.connected && o.cancellation?.state==='Pending')
    return '<div class="cancel-note"><p>'+esc(o.cancellation.details)+
      '</p><small>Stock stays reserved. Approval releases stock without issuing a refund.</small></div><div class="actions">'+
      decision('approve','Approve cancellation')+decision('decline','Decline cancellation')+'</div>';
  const reject=o.connected && o.status===paidStatus?decision('reject','Reject order'):'';
  if(o.connected && o.issue)return '<strong>Merchant issue · review pending</strong>'+reject;
  if(!next)return ['Delivered','Collected'].includes(o.status)?'':'<strong>Closed demo order</strong>';
  return '<button '+(payment?'':'class="primary" ')+'data-act="'+(payment?'payorder':'advance')+
    '" data-id="'+i+'" data-order="'+esc(o.id)+'" data-from="'+esc(o.status)+'" data-shop="'+type+'" '+
    (navigator.onLine?'':'disabled')+'>'+glyph(payment?'card':next==='Preparing'?'stock':next==='Handed to LocalRide'?'fulfilment':next==='Collected'?'general':'check')+' '+
    (payment?'Simulate verified payment':verbs[next]||next)+'</button>'+reject;
}
function orderHistory(o){
  if(!o.events?.length)return '';
  return '<details><summary>'+glyph('history')+'History</summary>'+o.events.slice().reverse().map(e=>
    '<p>'+esc(e.status)+' · '+esc(new Date(e.at).toLocaleString('en-ZA'))+'</p>').join('')+'</details>';
}
// Bargain prices are the accepted goods total. Standard orders store a unit price.
const orderGoods=o=>o.connected?o.goods/100:o.bargain?o.price:o.price*o.qty;
function orderProgress(o){
  const cancelled=['Cancelled','Rejected'].includes(o.status);
  const delayed=o.cancellation?.state==='Pending'||o.issue;
  const pickup=o.method==='Collection';
  const steps=[paidStatus,...(o.connected?['Accepted']:[]),'Preparing','Ready',
    ...(pickup?['Collected']:['Handed to LocalRide','Delivered'])];
  const index=steps.indexOf(o.status)+1;
  const status=o.cancellation?.state==='Pending'?'Cancellation requested':o.issue&&!cancelled?'Review needed':
    o.status===paidStatus?(o.connected?'Awaiting acceptance':'Paid · demo'):
    o.status==='Ready'?(pickup?'Ready for collection':'Ready for LocalRide'):o.status;
  const icon=cancelled?'close':delayed?'alert':o.status==='Pending payment'?'card':
    o.status==='Preparing'?'stock':o.status==='Handed to LocalRide'?'fulfilment':index===steps.length?'check':'orders';
  return '<div class="order-stage '+(cancelled?'stopped':delayed||!index?'paused':'')+'" role="status">'+
    '<div>'+glyph(icon)+'<b>'+esc(status)+'</b><span>'+glyph(pickup?'general':'fulfilment')+esc(o.method)+'</span></div>'+
    (cancelled?'':'<div class="stage-line" aria-hidden="true"><i style="width:'+index*100/steps.length+'%"></i></div>')+'</div>';
}
function orderItems(o){
  const p=state.products[o.item];
  const lines=o.connected?o.lines:[{name:p.name,sku:p.id,variant:p.variant,qty:o.qty}];
  return lines.map(l=>{
    const item=state.products.find(x=>x.id===l.sku);
    return '<div class="order-line">'+(item?'<img loading="lazy" alt="" src="/business/images/p'+item.image+'.webp">':'')+
      '<div><h3>'+esc(l.name)+'</h3><small>'+esc(l.variant)+' · '+esc(l.sku)+'</small>'+
      (o.connected&&lines.length>1?'<small>'+money(l.amount/100)+(o.bargain?' line total':' each')+'</small>':'')+
      '</div><b>× '+l.qty+'</b></div>';
  }).join('');
}
function orderPanel(o,i,handover){
  const paused=o.cancellation?.state==='Pending';
  const canHandOver=['Ready','Handed to LocalRide'].includes(o.status)&&!o.issue&&!paused;
  const actions=!handover||canHandOver||paused?orderButton(o,i):'';
  const detail=handover?
    '<button data-page="orders" data-focus="'+i+'">'+glyph('orders')+'Order details</button>':
    '<button data-page="support" data-context="'+esc(o.id)+'">'+glyph('support')+'Order support</button>';
  return '<section class="panel merchant-order" data-index="'+i+'">'+
    '<div class="order-ref"><h2>'+esc(o.id)+'</h2><strong>'+money(orderGoods(o))+'</strong></div>'+
    orderProgress(o)+orderItems(o)+
    (o.status==='Pending payment'?'<small>Wait for payment before handover.</small>':'')+
    (canHandOver?'<small class="handover-hint">'+(o.status==='Handed to LocalRide'?'Confirm only after delivery.':'Check the order number and items before handing over.')+'</small>':'')+
    (actions?'<div class="workflow-actions">'+actions+'</div>':'')+
    '<div class="order-links">'+detail+orderHistory(o)+'</div></section>';
}
function orders(){
  return connectionNotice()+'<div class="ordercards">'+state.orders.map((o,i)=>orderPanel(o,i,false)).join('')+'</div>';
}
function fulfilment(){
  const priority=o=>o.cancellation?.state==='Pending'?0:orderTask(o)==='ready'?1:orderTask(o)==='dispatch'?2:
    ['Collected','Delivered','Cancelled','Rejected'].includes(o.status)?4:3;
  const rows=state.orders.map((o,i)=>({o,i})).sort((a,b)=>priority(a.o)-priority(b.o));
  return connectionNotice()+'<div class="ordercards">'+rows.map(({o,i})=>orderPanel(o,i,true)).join('')+'</div>';
}
function refreshOrders(){
  if(!state || !['orders','fulfilment','bargain','support'].includes(page) || $('.modal'))return;
  try{
    const raw=localStorage.getItem(storageKey(type));
    if(raw!==snapshot){
      state=decode(raw,shop);
      snapshot=raw;
    }
  }catch{state=null}
  expireDue();
  render();
}
window.addEventListener('online',refreshOrders);
window.addEventListener('offline',refreshOrders);

// Count all outstanding claims on this SKU, including unpaid Bargain holds.
function stockReady(item,qty){
  const p=state.products[item];
  if(!p || !Number.isSafeInteger(qty) || qty<1 || !Number.isSafeInteger(p.qty) ||
     !Number.isSafeInteger(p.reserved) || p.qty<p.reserved || p.reserved<0)return false;
  const claims=state.orders.filter(o=>[paidStatus,'Accepted','Preparing','Ready'].includes(o.status))
    .flatMap(o=>o.connected?o.lines:[o]).filter(l=>l.item===item)
    .concat(state.bargains.filter(b=>b.item===item && b.status==='Reserved'));
  return p.reserved>=claims.reduce((total,x)=>total+x.qty,0);
}
function commitOrder(button){
  const d=button.dataset;
  if(!navigator.onLine || !button.isConnected || d.shop!==type || location.hash!=='#'+type || !state)return;
  try{
    if(localStorage.getItem(storageKey(type))!==snapshot){
      refreshOrders();toast('Shop updated. Review current orders before continuing.');return;
    }
  }catch{refreshOrders();return}
  if(d.act==='bargainpay' && expireDue()){render();return}
  if(!state)return;
  let o;
  if(d.act==='bargainpay'){
    const b=state.bargains[d.id];
    if(!b || !termsMatch(b) || b.status!=='Reserved' || b.id!==d.order || b.reservedUntil!==Number(d.until) ||
       !(b.reservedUntil>Date.now()) || state.orders.some(x=>x.bargain===b.id)){
      refreshOrders();return;
    }
    if(!stockReady(b.item,b.qty))return toast('Check reserved stock before payment.');
    o={id:'ORD-'+(103+state.orders.length),item:b.item,qty:b.qty,price:b.offer,method:'Collection',status:paidStatus,bargain:b.id};
    b.status='Converted';
    recordQuote(b,'Payment verified',b.offer);
    delete b.reservedUntil;
    state.orders.push(o);
  }else{
    o=state.orders[d.id];
    if(!o || o.id!==d.order || o.status!==d.from || (o.status==='Pending payment')!==(d.act==='payorder'))return;
    if(o.connected && window.sharedShop)return window.sharedShop.advance(type,o);
    const next=nextStatus(o),p=state.products[o.item];
    if(!next)return;
    if(next!=='Delivered' && !stockReady(o.item,o.qty))return toast('Check stock and reservations before continuing.');
    if(next===paidStatus){
      if(available(p)<o.qty)return toast('Stock unavailable');
      p.reserved+=o.qty;
    }
    if(next==='Collected' || next==='Handed to LocalRide'){
      p.qty-=o.qty;
      p.reserved-=o.qty;
    }
    o.status=next;
  }
  o.events??=[];
  o.events.push({status:o.status,at:Date.now()});
  if(!save())return;
  render();
  toast(d.act==='bargainpay'?'Mock Bargain converted to paid order':
    d.act==='payorder'?'Demo payment verified; stock reserved':'Demo order: '+o.status);
  // A second tap in the same position must not trigger the newly rendered next step.
  const nextButton=Array.from(app.querySelectorAll('[data-order]')).find(el=>el.dataset.order===o.id);
  if(nextButton){
    nextButton.disabled=true;
    setTimeout(()=>{if(nextButton.isConnected && navigator.onLine)nextButton.disabled=false},500);
  }
}
// Do not queue competing decisions for a single request. The losing tab only
// refreshes after the shop writer finishes, even if both tabs read the same snapshot.
async function withBargainLock(request,run){
  if(!navigator.locks)return run();
  const key=storageKey(type),owner=state;
  return navigator.locks.request(key+':decision:'+request,{ifAvailable:true},lock=>
    navigator.locks.request(key+':orders',()=>{
      if(owner!==state)return;
      if(lock)return run();
      closeEditor();
      refreshOrders();
      toast('Another decision was in progress. Review the updated Bargain.');
    }));
}
async function submitOrder(button){
  if(button.disabled || !navigator.onLine)return;
  button.disabled=true;
  try{
    const run=()=>commitOrder(button);
    if(button.dataset.act==='bargainpay')await withBargainLock(button.dataset.order,run);
    else if(navigator.locks)await navigator.locks.request(storageKey(type)+':orders',run);
    else run();
  }finally{if(button.isConnected && navigator.onLine)button.disabled=false}
}
const stamp=ms=>new Date(ms).toLocaleString('en-ZA');
function recordQuote(b,label,total){
  b.revision=(b.revision||0)+1;
  b.log??=[];
  b.log.push({at:Date.now(),label,total,quote:b.terms?.id});
}
function termsMatch(b){
  const t=b.terms;
  // Earlier preview versions stored only the goods total.
  return Number.isFinite(b.offer) && b.offer>0 && (!t ||
    (t.sku===state.products[b.item].id && t.qty===b.qty && t.total===b.offer && t.request===b.id));
}
function setTerms(b,total){
  b.offer=total;
  b.terms={id:b.id+'-Q'+((b.revision||0)+1),request:b.id,sku:state.products[b.item].id,qty:b.qty,total};
}
function reopen(b,label){
  if(b.status==='Reserved'){
    if(!stockReady(b.item,b.qty))return false;
    state.products[b.item].reserved-=b.qty;
  }
  recordQuote(b,label,b.offer);
  for(const key of ['offer','terms','reservedUntil','quoteUntil'])delete b[key];
  b.status=b.requestUntil<=Date.now()?'Expired':'Open';
  return true;
}
function expireDue(){
  if(!state)return false;
  let changed=false;
  const now=Date.now();
  for(const b of state.bargains){
    if(['Reserved','Reserved elsewhere'].includes(b.status) && b.reservedUntil<=now){
      if(reopen(b,'Unpaid hold expired'))changed=true;
    }else if(b.status==='Counter sent' && (b.quoteUntil<=now || b.requestUntil<=now)){
      reopen(b,'Counteroffer expired');changed=true;
    }else if(b.status==='Open' && b.requestUntil<=now){
      b.status='Expired';recordQuote(b,'Request expired');changed=true;
    }
  }
  if(changed && !save())return false;
  return changed;
}
function bidProduct(name,qty,detail,p){
  return '<div class="bid-product">'+(p?'<img alt="" src="/business/images/p'+p.image+'.webp">':glyph('stock'))+
    '<div><strong>'+esc(name)+' × '+qty+'</strong><small>'+esc(detail)+'</small></div></div>';
}
function bidComparison(budget,offer,all=false,fee=0){
  const total=offer+(all?fee:0),scale=Math.max(budget,total),delta=total-budget;
  const row=(label,value)=>'<div class="bid-value"><span>'+label+'</span><b>'+money(value/100)+'</b></div>'+
    '<div class="bid-track"><i style="width:'+100*value/scale+'%"></i></div>';
  return '<div class="bid-compare">'+row(all?'All-in budget':'Goods budget',budget)+
    row(all?'Your offer incl. ride':'Your goods offer',total)+
    '<strong class="'+(delta>0?'over':'')+'">'+(delta?money(Math.abs(delta)/100)+(delta>0?' above budget':' below budget'):'On budget')+'</strong>'+
    (fee?'<small>Goods '+money(offer/100)+' · Ride '+money(fee/100)+' · Buyer pays '+money((offer+fee)/100)+'</small>':'')+'</div>';
}
function previewBid(output,budget,cents,all=false,fee=0){
  const previous=Number(output.dataset.cents)||budget;
  const end=cents+(all?fee:0);
  output.innerHTML=bidComparison(budget,cents,all,fee);
  output.dataset.cents=end;
  if(previous===end||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const price=output.querySelectorAll('b')[1],start=performance.now();
  price.setAttribute('aria-label',price.textContent);
  function tick(now){
    if(!price.isConnected)return;
    const left=Math.max(0,1-(now-start)/250);
    price.textContent=money(Math.round(end+(previous-end)*left**3)/100);
    if(left)requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
function bargain(){
  return connectionNotice()+(window.bargainInbox?.mount()||'')+'<div class="ordercards">'+state.bargains.map((b,i)=>{
    const p=state.products[b.item],open=b.status==='Open',sent=b.status==='Counter sent';
    const button=(act,text,primary=false)=>'<button '+(primary?'class="primary" ':'')+
      'data-act="'+act+'" data-id="'+i+'" data-shop="'+type+'" data-request="'+esc(b.id)+
      '" data-rev="'+(b.revision||0)+'" '+(navigator.onLine?'':'disabled')+'>'+glyph(act==='counter'?'negotiate':act==='decline'?'close':act==='exact'?'check':'next')+' '+text+'</button>';
    let actions='';
    if(open)actions='<div class="actions">'+button('exact','Accept exact match',true)+
      button('counter','Counteroffer')+button('decline','Decline')+'</div>';
    if(sent){
      actions=bidComparison(Math.round(b.budget*100),Math.round(b.offer*100))+
        '<small>'+(b.quoteUntil?'Valid until '+stamp(b.quoteUntil)+' · ':'')+'No stock held</small><div class="actions">'+
        button('buyeraccept','Simulate buyer accepting')+button('counter','Revise quote')+'</div>';
    }
    if(open || sent)actions+='<details><summary>Competing shop preview</summary>'+
      button('rival','Simulate another shop matching first')+'</details>';
    if(b.status==='Reserved')actions='<p>60-minute demo hold · '+money(b.offer)+' · not paid</p><p>Pay by '+stamp(b.reservedUntil)+'</p>'+
      '<button data-act="bargainpay" data-shop="'+type+'" data-order="'+esc(b.id)+'" data-until="'+b.reservedUntil+'" data-id="'+i+'" '+(navigator.onLine?'':'disabled')+'>Simulate verified payment → order</button> '+button('expire','Release hold');
    if(b.status==='Reserved elsewhere')actions='<p>Another shop matched first. No stock held here. Review after '+stamp(b.reservedUntil)+'.</p>';
    if(b.status==='Expired' && i===state.bargains.length-1)actions=button('sampleRequest','New sample request');
    const log=b.log?.length?'<details><summary>Quote history</summary>'+b.log.map(e=>
      '<p>'+esc(e.label)+(e.total!=null?' · '+money(e.total):'')+'<br><small>'+esc(e.quote||b.id)+' · '+stamp(e.at)+'</small></p>').join('')+'</details>':'';
    return '<section class="panel negotiation"><div class="bid-heading"><strong>'+glyph(b.status==='Reserved'?'stock':sent?'clock':'bargain')+' '+esc(b.status)+'</strong><small>'+esc(b.id)+'</small></div>'+
      bidProduct(p.name,b.qty,p.variant+' · '+available(p)+' available',p)+
      (!sent?'<div class="bid-budget">Goods budget '+money(b.budget)+'</div>':'')+
      (open?'<small>Matching holds stock for 60 minutes.</small>':'')+
      ((open||sent)&&b.requestUntil?'<small>Closes '+stamp(b.requestUntil)+'</small>':'')+(actions||'<small>No further action.</small>')+log+'</section>';
  }).join('')+'</div>';
}
function commitBargain(d,total){
  if(!state || page!=='bargain' || type!==d.shop || location.hash!=='#'+type || !navigator.onLine)return;
  try{
    if(localStorage.getItem(storageKey(type))!==snapshot){
      closeEditor();refreshOrders();toast('Bargain changed. Review the latest terms.');return;
    }
  }catch{closeEditor();refreshOrders();return}
  if(expireDue() || !state){closeEditor();render();return}
  const b=state.bargains[d.id],a=d.act;
  if(!b || b.id!==d.request || (b.revision||0)!==Number(d.rev))return;
  const p=state.products[b.item],open=b.status==='Open',sent=b.status==='Counter sent';
  if(a==='sampleRequest' && b.status==='Expired' && b===state.bargains.at(-1)){
    state.bargains.push({id:'BR-'+(201+state.bargains.length),item:b.item,qty:b.qty,
      budget:Math.round(p.price*b.qty*.9),status:'Open',requestUntil:Date.now()+1440*60000});
  }else if(a==='expire' && b.status==='Reserved'){
    if(!reopen(b,'Hold released'))return toast('Check reserved stock.');
  }else if(a==='decline' && open){
    b.status='Declined';recordQuote(b,'Declined');
  }else if(a==='rival' && (open||sent)){
    recordQuote(b,sent?'Counteroffer withdrawn · another shop matched':'Another shop matched',b.offer);
    delete b.offer;delete b.terms;delete b.quoteUntil;
    b.status='Reserved elsewhere';b.reservedUntil=Date.now()+60*60000;
  }else if(a==='counter' && (open||sent)){
    if(sent && b.offer===total)return toast('This quote is already current.');
    if(!Number.isSafeInteger(b.qty)||b.qty<1 || available(p)<b.qty)return toast('Not enough stock');
    setTerms(b,total);b.status='Counter sent';
    b.quoteUntil=Math.min(Date.now()+120*60000,b.requestUntil??Infinity);
    recordQuote(b,sent?'Revised quote':'Counteroffer sent',total);
  }else if((a==='exact' && open) || (a==='buyeraccept' && sent)){
    if(!stockReady(b.item,b.qty) || available(p)<b.qty)return toast('Not enough stock');
    if(open)setTerms(b,b.budget);
    if(!termsMatch(b))return toast('Review the current quote.');
    p.reserved+=b.qty;
    b.status='Reserved';b.reservedUntil=Date.now()+60*60000;
    delete b.quoteUntil;
    recordQuote(b,open?'Exact match reserved':'Counteroffer accepted',b.offer);
  }else return;
  closeEditor();
  update(b.status==='Reserved'?'60-minute fictional hold created; no payment':'Demo Bargain updated');
}
function bargainAction(button){
  const d={...button.dataset};
  const submit=async total=>{
    if(!navigator.onLine)return toast('Reconnect to review the current quote.');
    const editor=d.act==='counter'?$('.modal'):null;
    const run=()=>{if(button.isConnected && (!editor || editor.isConnected))commitBargain(d,total)};
    await withBargainLock(d.request,run);
  };
  if(d.act!=='counter')return submit();
  const b=state.bargains[d.id],p=state.products[b.item];
  modal('Send a counteroffer (demo)',[{...priceField(b.offer??p.price*b.qty),name:'offer',label:'Goods total in rand'}],data=>{
    const total=sellingPrice(data.offer);
    if(total!==null)submit(total);
    else $('#demoform [name=offer]').focus();
    return false;
  });
  const form=$('#demoform'),input=form.elements.offer;
  form.querySelector('[type=submit]').textContent='Send demo counteroffer';
  const summary=document.createElement('div');
  summary.setAttribute('role','status');
  form.prepend(summary);
  form.insertAdjacentHTML('afterbegin',bidProduct(p.name,b.qty,p.variant,p));
  const preview=()=>{
    if(!input.validity.valid||Number(input.value)<1)summary.textContent='Enter a valid goods total';
    else previewBid(summary,Math.round(b.budget*100),Math.round(Number(input.value)*100));
  };
  input.addEventListener('input',preview);
  preview();
}
function special(){return panel(esc(shop.special),'<p>'+esc(shop.detail)+'</p>'+state.products.map(p=>'<div class="row"><div><strong>'+esc(p.name)+'</strong><p class="muted">'+esc(p.variant)+' · '+esc(p.spec)+'</p></div><span class="badge">'+esc(p.location)+'</span></div>').join('')+'<div class="note">These are category-specific sample fields. Real product identifiers, safety documents, delivery quotes, supplier contracts and warranties still require verified records.</div>')}
let supportOrder='';
const caseTypes=['Order question','Request a return','Request a refund','Dispute','Damage or defect','Missing or wrong item','Delivery problem'];
const supportTips={
  furniture:'Check dimensions, finish and condition at handover.',
  electronics:'Check the model, warranty notes and reported fault.',
  fashion:'Check the size, colour and condition of the item.',
  general:'Check the SKU, pack size and quantity received.',
  hardware:'Check the unit, specification and any transport damage.'
};
const restrictedDetails=/https?:|www\.|@|\d(?:[\s-]*\d){6}|whats\s*app|pay me/i;
const supportKey=()=>storageKey(type)+':caseDrafts';
function drafts(){
  try{return JSON.parse(sessionStorage.getItem(supportKey()))||{}}catch{return {}}
}
function storeDraft(key,value){
  try{
    const all=drafts();
    if(value)all[key]=value;else delete all[key];
    sessionStorage.setItem(supportKey(),JSON.stringify(all));
  }catch{toast('Draft storage unavailable in this tab.')}
}
function supportForm(key,reply,linked=false){
  const draft=drafts()[key]||{};
  const options=caseTypes.map(t=>'<option '+(draft.reason===t?'selected':'')+'>'+t+'</option>').join('');
  return '<form class="support-form" data-draft="'+esc(key)+'" data-shop="'+type+'">'+
    (linked?'<input type="hidden" name="sender" value="Merchant">':reply?'<label>Message from<select name="sender"><option>Merchant</option><option '+
      (draft.sender==='Sample buyer'?'selected':'')+'>Sample buyer</option></select></label>':
      '<label>Request type<select name="reason">'+options+'</select></label>')+
    '<label>'+(reply?'Message':'Sample buyer request')+
    '<input name="message" required maxlength="300" autocomplete="off" value="'+esc(draft.message||'')+'"></label>'+
    '<label><input type="checkbox" name="evidence" '+(draft.evidence?'checked':'')+'> Sample evidence · no upload</label>'+
    '<div class="actions">'+(reply?'<button type="button" data-act="quick">'+glyph('bargain')+' Quick reply</button>':'')+
    '<button type="submit" class="primary" '+(navigator.onLine?'':'disabled')+'>'+
    (reply?'Add demo message':'Record demo request')+'</button></div></form>';
}
const linkedReasons=['Request a return','Dispute','Request a refund'];
function approvedGoods(o){
  return state.cases.filter(c=>c.connected && c.order===o.id).reduce((sum,c)=>sum+(c.approval?.amount||0),0);
}
function refundBar(total,approved){
  return '<div class="refund-track" aria-hidden="true"><i style="width:'+100*approved/total+'%"></i></div>';
}
function refundSummary(o){
  const approved=approvedGoods(o);
  if(!approved)return '';
  const net=o.goods-approved;
  return '<div class="refund-box"><div class="refund-pair"><b>Simulated refunds approved</b><strong>'+money(approved/100)+'</strong></div>'+
    refundBar(o.goods,approved)+'<div class="refund-pair">Remaining goods <b>'+money(net/100)+'</b></div>'+
    '<small>Projected commission '+money(Math.round(net*5/100)/100)+' · Delivery unchanged. No money moved.</small></div>';
}
function caseRow(c){
  const o=state.orders.find(x=>x.id===c.order),pending=c.status==='Awaiting review';
  const entries=c.entries||[],last=entries.at(-1),proof=entries.filter(e=>e.evidence);
  const log=entries.map(e=>'<li><div class="refund-pair"><b>'+esc(e.sender)+'</b><small>'+stamp(e.at)+'</small></div>'+
    '<p>'+esc(e.message)+'</p>'+(e.evidence?'<small class="case-proof">'+glyph('clip')+' Sample evidence · no file uploaded</small>':'')+'</li>').join('');
  const icon=c.title==='Dispute'?'alert':c.title==='Request a refund'?'card':'support';
  const canRefund=c.connected&&o&&!c.approval&&pending&&approvedGoods(o)<o.goods;
  const disabled=navigator.onLine?'':'disabled';
  return '<article class="case-card" data-case="'+esc(c.id)+'">'+
    '<div class="refund-pair"><strong>'+glyph(icon)+' '+esc(c.title)+'</strong><span class="case-state '+(pending?'waiting':'')+'">'+esc(c.status)+'</span></div>'+
    '<small>'+esc(c.id)+(o?' · '+esc(c.stage)+' at submission':'')+'</small>'+
    (c.approval?'<div class="refund-pair">Approved on this case <b>'+money(c.approval.amount/100)+'</b></div>':'')+
    (last?'<div class="case-latest"><small>'+esc(last.sender)+' · '+stamp(last.at)+'</small><div>“'+esc(last.message)+'”</div>'+
      '</div>':'')+
    (proof.length?'<button class="case-proof" data-act="evidence" data-case-id="'+esc(c.id)+'">'+glyph('clip')+' Preview evidence notes ('+proof.length+')'+glyph('next')+'</button>':'')+
    (o?'<details class="case-thread" '+(drafts()['reply:'+c.id]?'open':'')+'><summary>'+glyph('clock')+' Timeline & reply ('+entries.length+')</summary>'+
      '<ol class="case-log">'+log+'</ol>'+supportForm('reply:'+c.id,true,c.connected)+'</details>':'')+
    (pending?'<div class="case-actions">'+(canRefund?'<button class="primary" data-act="refund" data-case-id="'+esc(c.id)+'" '+disabled+'>'+glyph('card')+' Review refund</button>':'')+
      '<button data-act="reviewcase" data-case-id="'+esc(c.id)+'" data-shop="'+type+'" '+disabled+'>'+glyph('check')+
      (canRefund?' Review without refund':' Mark reviewed')+'</button></div>':'<small class="reviewed">Review recorded</small>')+'</article>';
}
function support(){
  const o=state.orders.find(x=>x.id===supportOrder)||state.orders[0];
  const legacy=state.cases.filter(c=>!c.order).map(caseRow).join('');
  const notice=navigator.onLine?'':'<p class="note">Offline · Drafts stay in this tab. Reconnect to submit or review.</p>';
  if(!o)return panel('Returns and after-sales',notice+legacy);
  const list=state.orders.map(x=>'<option value="'+esc(x.id)+'" '+(x===o?'selected':'')+'>'+
    esc(x.id)+' · '+esc(state.products[x.item].name)+' ('+state.cases.filter(c=>c.order===x.id&&c.status==='Awaiting review').length+' pending)</option>').join('');
  const key='new:'+o.id;
  const cases=state.cases.filter(c=>c.order===o.id).sort((a,b)=>Number(b.status==='Awaiting review')-Number(a.status==='Awaiting review'));
  return '<section class="case-board">'+notice+'<div class="panel case-order">'+
    '<label for="support-order">Order</label><select id="support-order">'+list+'</select>'+orderItems(o)+
    '<div class="refund-pair"><small>'+esc(o.status)+' · Goods</small><strong>'+money(orderGoods(o))+'</strong></div>'+
    (o.connected?refundSummary(o):'')+'</div>'+cases.map(caseRow).join('')+
    '<div class="panel case-new"><details '+(drafts()[key]?'open':'')+'><summary>New demo request</summary>'+
    '<p>'+supportTips[type]+' Use fictional details only. No messages leave this device.</p>'+supportForm(key,false)+'</details></div>'+
    (legacy?'<h3>Other sample cases</h3>'+legacy:'')+'</section>';
}
app.addEventListener('change',e=>{
  if(e.target.id==='support-order'){
    supportOrder=e.target.value;render();$('#support-order').focus({preventScroll:true});
  }
});
app.addEventListener('input',e=>{
  const form=e.target.closest('form[data-draft]');
  if(!form || form.dataset.shop!==type)return;
  const data=Object.fromEntries(new FormData(form));
  storeDraft(form.dataset.draft,restrictedDetails.test(data.message)?null:data);
});
app.addEventListener('submit',e=>{
  if(!e.target.matches('form[data-draft]'))return;
  e.preventDefault();
  submitSupport(e.target,'message');
});
async function submitSupport(el,action){
  const shopId=type,key=el.dataset.draft;
  const data=key?Object.fromEntries(new FormData(el)):{};
  const text=data.message?.trim();
  if(key && (!text || text.length>300 || restrictedDetails.test(text)))
    return toast('Use sample details only. Omit contact and payment information.');
  const run=()=>{
    if(!navigator.onLine || !el.isConnected || type!==shopId || el.dataset.shop!==type ||
       location.hash!=='#'+type || page!=='support' || !state)return;
    try{
      if(localStorage.getItem(storageKey(type))!==snapshot){
        refreshOrders();toast('Case changed. Review the latest details before continuing.');return;
      }
    }catch{refreshOrders();return}
    const review=action==='review';
    const o=state.orders.find(x=>x.id===$('#support-order')?.value);
    const at=Date.now();
    const id=review?el.dataset.caseId:key.slice('reply:'.length);
    let c=state.cases.find(x=>x.id===id);
    if(o?.connected && window.sharedShop && (c?.connected || (key==='new:'+o.id && linkedReasons.includes(data.reason)))){
      if(c && c.order!==o.id)return;
      return window.sharedShop.review(o,{task:review?'review':c?'reply':'open',reason:data.reason,caseId:c?.id,
        revision:c?.entries.length,details:text,file:!!data.evidence},key);
    }
    if(review){
      if(!c || c.status!=='Awaiting review' || (c.order && c.order!==o?.id))return;
      c.status='Reviewed · no refund';
      (c.entries??=[]).push({at,sender:'Review',message:'Reviewed · no refund'});
    }else{
      if(!o)return;
      let sender='Sample buyer';
      if(key==='new:'+o.id){
        if(!caseTypes.includes(data.reason))return;
        if(state.cases.some(x=>x.order===o.id && x.title===data.reason))
          return toast('This issue already has a case. Add a message to that case.');
        c={id:'CASE-'+(11+state.cases.length),order:o.id,stage:o.status,title:data.reason,entries:[]};
        state.cases.push(c);
      }else{
        if(!c || c.order!==o.id || key!=='reply:'+c.id || !['Merchant','Sample buyer'].includes(data.sender))return;
        sender=data.sender;
        const last=c.entries.at(-1);
        if(last?.sender===sender && last.message===text && !!last.evidence===!!data.evidence)
          return toast('That message is already recorded.');
      }
      c.entries.push({at,sender,message:text,evidence:!!data.evidence});
      if(sender==='Sample buyer')c.status='Awaiting review';
    }
    if(!save())return;
    // Keep any newer edits typed while this submission waited for another tab.
    if(key && JSON.stringify(data)===JSON.stringify(Object.fromEntries(new FormData(el))))storeDraft(key,null);
    render();
    const thread=Array.from(app.querySelectorAll('[data-case]')).find(row=>row.dataset.case===c.id)?.querySelector('details');
    if(thread)thread.open=true;
    toast(review?'Demo support review recorded':'Saved to demo case '+c.id);
  };
  if(navigator.locks)await navigator.locks.request(storageKey(type)+':orders',run);
  else run();
}
// Report by completed sale in South African time. Refunds follow the original sale.
const reportingDay=ms=>new Date(ms+7200000).toISOString().slice(0,10);
function reportRange(key,from,to,now=Date.now()){
  const today=reportingDay(now),day=86400000;
  switch(key){
    case 'today':return [today,today];
    case 'yesterday':return [reportingDay(now-day),reportingDay(now-day)];
    case 'week':return [reportingDay(now-(new Date(today).getUTCDay()+6)%7*day),today];
    case 'month':return [today.slice(0,8)+'01',today];
    case 'custom':return [from,to];
    default:return [];
  }
}
function reportTotals(data,[from,to]){
  const refunds=new Map(),sold=new Map(),sales=[];
  let gross=0,approved=0,commission=0,units=0,undated=0;
  for(const c of data.cases){
    if(c.connected&&c.approval)refunds.set(c.order,(refunds.get(c.order)||0)+c.approval.amount);
  }
  for(const o of data.orders){
    if(!['Delivered','Collected'].includes(o.status))continue;
    const at=o.events?.findLast(e=>e.status===o.status)?.at;
    const day=Number.isFinite(at)?reportingDay(at):'';
    if(!day)undated++;
    if(from&&(!day||day<from||day>to))continue;
    const goods=Math.round(orderGoods(o)*100),refund=o.connected?refunds.get(o.id)||0:0;
    const fee=Math.round((goods-refund)*5/100);
    gross+=goods;approved+=refund;commission+=fee;
    sales.push({id:o.id,method:o.method,goods,refund,fee,day,at});
    const p=data.products[o.item];
    for(const l of o.connected?o.lines:[{sku:p.id,name:p.name,variant:p.variant,qty:o.qty}]){
      const item=sold.get(l.sku)||{name:l.name,variant:l.variant,sku:l.sku,qty:0};
      item.qty+=l.qty;units+=l.qty;sold.set(l.sku,item);
    }
  }
  return {gross,approved,commission,units,undated,net:gross-approved-commission,
    sales:sales.sort((a,b)=>(b.at||0)-(a.at||0)),sold:[...sold.values()].sort((a,b)=>b.qty-a.qty)};
}
function reportMoney(n){return money(n/100)}
function reportLine(title,value,kind=''){
  return '<div class="report-line '+kind+'"><span>'+title+'</span><b>'+value+'</b></div>';
}
function reportTrack(value,max){
  return '<div class="report-track" aria-hidden="true"><i style="width:'+(max?100*value/max:0)+'%"></i></div>';
}
function reportStock(){
  const stock=state.products,low=stock.filter(lowStock).sort((a,b)=>available(a)-available(b));
  const held=stock.reduce((n,p)=>n+p.reserved,0),left=stock.reduce((n,p)=>n+available(p),0);
  return '<section class="panel report-stock"><h2>'+glyph('stock')+' Stock now</h2>'+
    reportLine('Available',left+(left===1?' unit':' units'))+reportTrack(left,left+held)+
    reportLine('Reserved',held+(held===1?' unit':' units'))+
    (low.length?'<h3>Running low · '+low.length+'</h3>'+low.slice(0,3).map(p=>
      '<div class="report-item"><img alt="" src="/business/images/p'+p.image+'.webp"><span>'+esc(p.name)+
      '<small>'+esc(p.variant)+'</small></span><b>'+(available(p)?available(p)+' left':'Out')+'</b></div>').join(''):
      '<small>All variants have more than two available.</small>')+
    '<button data-page="stock" data-view="'+(low.length?'low':'all')+'">'+(low.length?'Review low stock':'View stock')+glyph('next')+'</button></section>';
}
function reportContent(r){
  const {gross,approved,commission,net,sales,sold,units}=r;
  const minus=n=>(n?'− ':'')+reportMoney(n);
  const methods=['Collection','LocalRide'].map(method=>{
    const part=sales.filter(o=>o.method===method);
    return reportLine(glyph(method==='Collection'?'general':'fulfilment')+' '+method+' · '+part.length,
      reportMoney(part.reduce((n,o)=>n+o.goods,0)));
  }).join('');
  const items=sold.map(l=>reportLine(esc(l.name)+'<small>'+esc(l.variant)+' · '+esc(l.sku)+'</small>','× '+l.qty)).join('');
  const transactions=sales.map(o=>'<div class="report-sale">'+reportLine(esc(o.id),reportMoney(o.goods))+
    '<small>'+esc(o.day||'Date unknown')+' · '+esc(o.method)+' · Refund '+reportMoney(o.refund)+' · Fee '+reportMoney(o.fee)+'</small></div>').join('');
  return '<div class="report-main"><section class="panel report-hero"><span>'+glyph('reports')+' Completed sales</span>'+
    '<strong data-sales="'+gross+'">'+reportMoney(gross)+'</strong>'+
    '<div><span>Orders<b>'+sales.length+'</b></span><span>Items sold<b>'+units+'</b></span><span>Average sale<b>'+
    (sales.length?reportMoney(Math.round(gross/sales.length)):'—')+'</b></span></div></section>'+
    (!sales.length?'<p class="report-empty">No completed sales in this period.</p>':'')+
    '<section class="panel report-breakdown"><h2>Sales breakdown</h2>'+
    '<div class="report-split" aria-hidden="true">'+[net,approved,commission].map(n=>'<i style="flex:'+n+'"></i>').join('')+'</div>'+
    reportLine('Approved refunds',minus(approved),'deduct')+
    reportLine('Commission · 5%',minus(commission),'fee')+
    reportLine('After deductions',reportMoney(net),'net')+
    '<small>Estimated fee on each sale after refunds. Excludes delivery, tax and costs.</small>'+
    (sales.length?'<details class="profit"><summary>'+glyph('reports')+' Estimate profit</summary>'+
    '<label>Total cost of items sold (R)<input inputmode="decimal" id="report-cost" autocomplete="off" placeholder="Enter cost for these sales"></label>'+
    '<small>Practice estimate only. Costs aren’t recorded. Excludes overhead and tax.</small><output aria-live="polite"></output></details>':'')+
    '</section></div><div class="report-side"><section class="panel"><h2>Completed sales by method</h2>'+methods+
    (sales.length?'<details><summary>'+glyph('catalogue')+' Items sold · '+units+'</summary>'+items+'</details>'+
    '<details><summary>'+glyph('orders')+' Transactions · '+sales.length+'</summary>'+transactions+'</details>':'')+
    '</section>'+reportStock()+'</div>';
}
function reportProfit(input,net){
  const value=input.value.trim().replace(',','.'),out=input.closest('details').querySelector('output');
  if(!/^\d{1,10}(\.\d{1,2})?$/.test(value)){
    out.textContent=value?'Use a positive amount or zero, with up to two decimal places.':'';
    return;
  }
  const cost=Math.round(Number(value)*100),profit=net-cost,max=Math.max(net,cost);
  out.innerHTML=reportLine('After deductions',reportMoney(net))+reportTrack(net,max)+
    reportLine('Cost of goods',reportMoney(cost))+reportTrack(cost,max)+
    reportLine(profit<0?'Estimated loss':'Estimated profit',reportMoney(Math.abs(profit)),profit<0?'loss':'net');
}
const reportPeriods=new Map();
function reports(){
  const today=reportingDay(Date.now());
  const periods={all:'All time',today:'Today',yesterday:'Yesterday',week:'This week',month:'This month',custom:'Custom dates'};
  queueMicrotask(()=>{
    const root=$('.report-board');
    if(!root||root.dataset.ready)return;
    root.dataset.ready='1';
    const period=$('#report-period'),custom=$('.report-custom'),from=$('#report-from'),to=$('#report-to'),body=$('.report-grid');
    const saved=reportPeriods.get(type);
    if(saved){period.value=saved.key;from.value=saved.from;to.value=saved.to}
    function update(){
      reportPeriods.set(type,{key:period.value,from:from.value,to:to.value});
      custom.hidden=period.value!=='custom';
      if(!custom.hidden&&(!from.value||!to.value||from.value>to.value)){
        $('.report-note').textContent='';
        body.innerHTML='<p role="status">Choose a start date on or before the end date.</p>';return;
      }
      const range=reportRange(period.value,from.value,to.value),r=reportTotals(state,range);
      body.innerHTML=reportContent(r);
      $('.report-note').textContent='Demo · Completed goods sales · SA time. Refunds follow the sale date.'+
        (range.length&&r.undated?' Undated sales excluded: '+r.undated+'.':'');
      const cost=$('#report-cost');
      if(cost)cost.oninput=()=>reportProfit(cost,r.net);
      const total=root.querySelector('[data-sales]');
      if(!r.gross||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
      const start=performance.now();
      total.setAttribute('aria-label',reportMoney(r.gross));
      function tick(now){
        if(!total.isConnected)return;
        const left=Math.max(0,Math.min(1,1-(now-start)/450));
        total.textContent=reportMoney(Math.round(r.gross*(1-left**3)));
        if(left)requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }
    period.onchange=from.onchange=to.onchange=update;update();
  });
  return '<div class="report-board"><div class="report-filter"><label for="report-period">'+glyph('history')+' Sales period</label>'+
    '<select id="report-period">'+Object.entries(periods).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></div>'+
    '<div class="report-custom" hidden><label>From<input type="date" id="report-from" value="'+today+'"></label>'+
    '<label>To<input type="date" id="report-to" value="'+today+'"></label></div>'+
    '<div class="report-grid"></div><small class="report-note"></small>'+
    '<h2>Shop now</h2><div class="metrics">'+stats()+'</div></div>';
}
const views={chat:()=>window.shopChat.view(),overview,catalogue,stock,orders,bargain,fulfilment,special,support,reports,settings};
function modal(title,fields,fn){
  closeEditor();
  const owner=state;
  const m=document.createElement('div');m.className='modal';m.innerHTML='<div class="panel" role="dialog" aria-modal="true"><h2>'+title+'</h2><form id="demoform"><div class="formgrid">'+fields.map(f=>'<label>'+esc(f.label)+'<input name="'+f.name+'" type="'+(f.type||'text')+'" '+(f.min!==undefined?'min="'+f.min+'"':'')+' value="'+esc(f.value??'')+'" '+(f.optional?'':'required ')+(f.step?'step="'+f.step+'"':'')+'></label>').join('')+'</div><div class="actions" style="margin-top:14px"><button type="submit" class="primary">Save demo</button><button type="button" id="cancel">Cancel</button></div></form></div>';document.body.append(m);m.querySelector('#cancel').onclick=()=>{m.remove();if(page==='bargain')refreshOrders()};m.querySelector('input')?.focus();m.querySelector('form').onsubmit=e=>{e.preventDefault();
  if(!m.isConnected || owner!==state || location.hash!=='#'+type){m.remove();return}
  const data=Object.fromEntries(new FormData(e.target));if(fn(data)!==false){m.remove();save();render()}}}
function update(msg){if(save()){render();toast(msg)}}
setInterval(()=>{if(type&&expireDue()){if(page==='bargain')closeEditor();render();toast('Bargain availability updated')}},1000);
app.addEventListener('input',e=>{if(e.target.id==='filter'){query=e.target.value;let pos=e.target.selectionStart;render();let f=$('#filter');f.focus();f.setSelectionRange(pos,pos)}});
app.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;let t=b.dataset.type,p=b.dataset.page,a=b.dataset.act,i=Number(b.dataset.id);if(t){select(t);window.scrollTo({top:0,behavior:'instant'});return}if(b.dataset.inventory){
   inventoryView=b.dataset.inventory;query='';render();
   $('.stock-tabs [aria-pressed=true]')?.focus({preventScroll:true});
   return;
 }if(p){
   if(p==='support')supportOrder=b.dataset.context||'';
   go(p,b.dataset.view);
   if(b.dataset.focus!==undefined){
     const card=app.querySelector('.merchant-order[data-index="'+Number(b.dataset.focus)+'"]');
     if(card){card.tabIndex=-1;card.focus();card.scrollIntoView({block:'center'})}
   }
   return;
 }if(a==='choose')return typeof localAccess==='undefined'?choose():localAccess.signOut();
 if(a==='accounts')return localAccess.team();
 if(!shop || location.hash!=='#'+type)return;
 if(a==='reset'){
   if(snapshot!==undefined && confirm('Reset this fictional shop only?')){state=fresh(shop);if(save()){try{sessionStorage.removeItem(supportKey())}catch{} supportOrder='';render();toast('Fictional shop reset')}}
   return;
 }
 if(!state)return;
 if(expireDue() || !state)return render();
 if(['profile','hours','roles','privacy'].includes(a))return profileEditor(a);
 if(a==='screen')return hideShopScreen();
 if(a==='toggle'){state.products[i].published=!state.products[i].published;return update('Demo listing updated')}
 if(a==='receive')return receiveStock(state.products[i]);
 if(a==='price')return editPrice(state.products[i]);
 if(a==='variant')return addProduct(state.products[i]);
 if(a==='newproduct')return addProduct();
 if(a==='decision'){
   const o=state.orders[i],action=b.dataset.decision;
   if(!o?.connected||o.id!==b.dataset.ref||!navigator.onLine||!window.sharedShop)return;
   const label=b.textContent.trim();
   modal(esc(label)+' · '+esc(o.id),[],()=>{
     closeEditor();
     window.sharedShop.advance(type,o,action);
     return false;
   });
   const form=$('#demoform');
   form.querySelector('[type=submit]').textContent=label;
   form.querySelector('#cancel').textContent='Go back';
   form.closest('.modal').classList.add('order-confirm');
   form.querySelector('.formgrid').innerHTML=orderItems(o)+'<strong>Goods · '+money(orderGoods(o))+'</strong><p>'+(action==='decline'?'The order will remain active and stock stays reserved.':
     'This closes the order and releases its stock. Payment review is separate.')+'</p>';
   return;
 }
 if(['payorder','advance','bargainpay'].includes(a))return submitOrder(b);
 if(['exact','counter','decline','buyeraccept','expire','rival','sampleRequest'].includes(a))return bargainAction(b);
 if(a==='evidence'){
   const c=state.cases.find(x=>x.id===b.dataset.caseId);
   if(!c)return;
   const dialog=document.createElement('dialog');
   dialog.className='case-evidence';
   dialog.setAttribute('aria-label','Evidence notes');
   dialog.innerHTML='<h2>Evidence notes</h2><small>'+esc(c.id)+' · '+esc(c.order)+'</small>'+
     '<p>Sample notes only. No photos or documents were uploaded.</p>'+
     c.entries.filter(e=>e.evidence).map(e=>'<article><strong>'+esc(e.sender)+'</strong><small>'+stamp(e.at)+'</small><p>'+esc(e.message)+'</p></article>').join('')+
     '<form method="dialog"><button class="primary">Close preview</button></form>';
   app.append(dialog);
   dialog.onclose=()=>dialog.remove();
   dialog.showModal();
   return;
 }
 if(a==='refund'){
   const c=state.cases.find(x=>x.connected&&x.id===b.dataset.caseId);
   const o=state.orders.find(x=>x.connected&&x.id===c?.order);
   if(!o||!window.sharedShop||c.approval||!navigator.onLine)return;
   const previous=approvedGoods(o);
   modal('Review simulated refund',[
     {name:'target',label:'New total approved for this order (R)',type:'number',min:(previous+1)/100,step:'0.01'}
   ],d=>{
     const target=Math.round(Number(d.target)*100);
     if(!/^\d+(?:\.\d{1,2})?$/.test(d.target)||!Number.isSafeInteger(target)||target<=previous||target>o.goods){
       toast('Enter a higher total within the original goods amount.');return false;
     }
     if(state.profile?.confirmRefund&&!confirm('Approve an additional '+money((target-previous)/100)+' for '+o.id+'? Simulation only.'))return false;
     closeEditor();
     window.sharedShop.review(o,{task:'approve',caseId:c.id,revision:c.entries.length,target,previous});
     return false;
   });
   const form=$('#demoform'),input=form.elements.target,submit=form.querySelector('[type=submit]');
   form.classList.add('refund-editor');
   input.max=o.goods/100;
   input.inputMode='decimal';
   const remaining=o.goods-previous;
   form.insertAdjacentHTML('afterbegin','<small>'+esc(c.id)+' · '+esc(o.id)+'</small>'+
     '<div class="refund-pair">Original goods <b>'+money(o.goods/100)+'</b></div>'+
     '<div class="refund-pair">Already approved <b>'+money(previous/100)+'</b></div>');
   const choices=document.createElement('div');
   choices.className='refund-choices';
   choices.innerHTML=(remaining>1?'<button type="button" data-add="'+Math.round(remaining/2)+'">Half remaining</button>':'')+
     '<button type="button" data-add="'+remaining+'">All remaining</button>';
   const note=document.createElement('div');
   note.className='refund-box';
   note.innerHTML='<div class="refund-pair">Additional approval <strong></strong></div>'+refundBar(o.goods,previous)+
     '<div class="refund-pair">Remaining goods <b></b></div><small>Delivery excluded. No money will move.</small>';
   input.closest('.formgrid').after(choices,note);
   submit.setAttribute('aria-live','polite');
   const amount=note.querySelector('strong'),track=note.querySelector('i');
   let current=0,frame;
   const update=()=>{
     const cents=Math.round(input.valueAsNumber*100);
     const valid=input.validity.valid&&/^\d+(?:\.\d{1,2})?$/.test(input.value)&&cents>previous&&cents<=o.goods;
     const target=valid?cents:previous,extra=target-previous;
     submit.disabled=!valid;
     submit.textContent='Approve simulated refund'+(valid?' · '+money(extra/100):'');
     track.style.width=100*target/o.goods+'%';
     note.querySelector('b').textContent=money((o.goods-target)/100);
     note.querySelector('small').textContent=!valid&&input.value?'Enter '+money((previous+1)/100)+' to '+money(o.goods/100)+'.':'Delivery excluded. No money will move.';
     cancelAnimationFrame(frame);
     const start=performance.now(),from=current;
     function draw(t){
       if(!amount.isConnected)return;
       const left=Math.min(1,Math.max(0,1-(t-start)/240));
       current=Math.round(extra+(from-extra)*left**3);
       amount.textContent=money(current/100);
       if(left)frame=requestAnimationFrame(draw);
     }
     draw(start+(matchMedia('(prefers-reduced-motion: reduce)').matches||from===extra?240:0));
   };
   choices.onclick=e=>{
     const add=Number(e.target.dataset.add);
     if(!add)return;
     input.value=((previous+add)/100).toFixed(2);update();
   };
   input.addEventListener('input',update);update();
   return;
 }
 if(a==='reviewcase')return submitSupport(b,'review');
 if(a==='quick'){
   const field=b.form.elements.message;
   if(!field.value.trim()){
     field.value='Thanks for contacting us. Please confirm the item and describe the issue here.';
     field.dispatchEvent(new Event('input',{bubbles:true}));
   }
   field.focus();
 }

});
const initial=location.hash.slice(1);
if(window.sharedShop){
  document.querySelector('.review a')?.remove();
  if(typeof localAccess==='undefined')document.querySelector('.review').insertAdjacentHTML('beforeend','<b>LocalMarket Business</b>');
  window.sharedShop.start();
}
else select(initial);
window.addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(h!==type && (type || h!=='choose'))select(h)});
