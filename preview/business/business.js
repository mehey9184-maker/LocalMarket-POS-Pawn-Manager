'use strict';
const $=s=>document.querySelector(s),app=$('#app'), money=n=>'R '+Number(n).toLocaleString('en-ZA',{minimumFractionDigits:2,maximumFractionDigits:2}), esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tabs=[['overview','Overview'],['catalogue','Catalogue'],['stock','Stock & suppliers'],['orders','Online orders'],['bargain','Bargain inbox'],['fulfilment','Fulfilment'],['support','Returns & warranty'],['reports','Reports'],['settings','Shop settings']];
let type=null,shop=null,state=null,page='overview',query='',timer;
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';clearTimeout(timer);timer=setTimeout(()=>$('#toast').style.display='none',3500)}
const storageKey=t=>'lmBusinessReview:'+t;
let snapshot;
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
function tasks(data){
  return [
    ['orders','Orders to prepare',data.orders.filter(o=>o.cancellation?.state!=='Pending' && ['Paid · demo','Accepted','Preparing'].includes(o.status)).length],
    ...(data.orders.some(o=>o.cancellation?.state==='Pending')?
      [['orders','Cancellation requests',data.orders.filter(o=>o.cancellation?.state==='Pending').length]]:[]),
    ['bargain','Open Bargains',data.bargains.filter(b=>b.status==='Open').length],
    ['support','Cases awaiting review',data.cases.filter(c=>c.status==='Awaiting review').length]
  ];
}
function shopSummary(t){
  try{
    const raw=localStorage.getItem(storageKey(t));
    if(raw===null)return '';
    const data=decode(raw,shops[t]);
    return '<small class="business-summary">'+esc(displayName(data,shops[t]))+' · '+
      tasks(data).reduce((n,row)=>n+row[2],0)+' tasks pending</small>';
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
  if(!Object.hasOwn(shops,t))return choose();
  closeEditor();
  type=t;shop=shops[t];page='overview';query='';supportOrder='';
  snapshot=undefined;
  try{
    snapshot=localStorage.getItem(storageKey(t));
    state=decode(snapshot,shop);
  }catch{state=null}
  location.hash=t;
  expireDue();
  render();
}
function go(p){page=p;query='';render();window.scrollTo({top:0})}
function available(p){return p.qty-p.reserved}
function brand(){return '<div class="brand"><img src="/brand/localmarket-mark.svg" alt=""><div>LocalMarket <small>Business Dashboard</small></div></div>'}
function choose(){closeEditor();state=null;type=null;shop=null;location.hash='choose';document.title='LocalMarket Dashboard · Choose business';app.innerHTML='<section class="picker">'+brand()+'<div class="hero"><span class="eyebrow">Business setup · step 1</span><h1>What kind of business are you running?</h1><p>Your answer determines the dashboard layout, catalogue fields, tools and operating workflows. Switch between these fictional businesses to see the difference.</p></div><div class="choices">'+Object.entries(shops).map(([k,s])=>'<button class="choice" data-type="'+k+'" style="--a:'+s.color+';--soft:'+s.soft+'"><span class="choiceicon">'+s.icon+'</span><h2>'+s.title+'</h2><p>'+s.intro+'</p>'+shopSummary(k)+'<b>Preview this business →</b></button>').join('')+'<a class="choice" href="/" style="--a:#00634e;--soft:#e5f3ec"><span class="choiceicon">▣</span><h2>Pawn & second-hand specialist</h2><p>Open the existing POS and pawn workspace with collateral, identity, vault and register tools.</p><b>Open specialist dashboard ↗</b></a></div><div class="note"><strong>One business platform, different workspaces.</strong> Business type controls presentation and eligible modules, not the verification of a licence or authority. Pawn, restricted goods and finance require separate checks. No real registration occurs here.</div></section>'}
function header(){let label=tabs.find(x=>x[0]===page)?.[1]||shop.special;return '<div class="mast"><div><span class="eyebrow">'+esc(shop.title)+'</span><h1>'+esc(label)+'</h1><p>'+esc(displayName(state,shop))+' · fictional review shop</p></div><div class="actions"><button data-act="choose">Change business</button><a class="btn" href="/">Specialist workspace ↗</a></div></div>'}
function render(){if(!shop)return choose();document.title='LocalMarket Dashboard · '+shop.title;if(!state){
  app.innerHTML=panel(esc(shop.title),'<p>Cannot open this fictional shop. Check your browser storage or choose another business. Resetting removes only this shop’s saved demo data.</p><div class="actions"><button data-type="'+type+'">Try again</button><button data-act="choose">Change business</button>'+(snapshot!==undefined?'<button data-act="reset">Reset fictional shop</button>':'')+'</div>');
  return;
}
app.innerHTML='<div class="shell '+type+'" style="--accent:'+shop.color+';--soft:'+shop.soft+';--bg:'+shop.bg+'"><aside class="side">'+brand()+'<div class="shopbadge"><b>'+esc(displayName(state,shop))+'</b><small>'+esc(shop.title)+' · Owner demo</small></div><nav aria-label="Business navigation">'+[...tabs.slice(0,6),['special',shop.special],...tabs.slice(6)].map(([k,v])=>'<button data-page="'+k+'" '+(page===k?'aria-current="page"':'')+'>'+esc(v)+'</button>').join('')+'</nav><div class="sub">Review only · no live account</div></aside><section class="work">'+header()+views[page]()+'</section></div>'}
function card(p,i){return '<article class="product"><img src="/business/images/p'+p.image+'.webp" alt="Illustrative demo product"><div class="pbody"><span class="badge">'+(p.published?'Listed (demo)':'Draft')+'</span><h3>'+esc(p.name)+'</h3><p class="muted">'+esc(p.variant)+' · '+esc(p.id)+'</p><p><strong>'+money(p.price)+'</strong> · '+available(p)+' available</p><button data-act="toggle" data-id="'+i+'">'+(p.published?'Unlist demo':'List demo')+'</button>'+
  (page==='catalogue'?'<div class="actions sku-actions"><button data-act="price" data-id="'+i+'">Edit price</button><button data-act="variant" data-id="'+i+'">Add variant</button></div>':'')+'</div></article>'}
function panel(title,body){return '<section class="panel"><h2>'+title+'</h2>'+body+'</section>'}
function stats(){return [['Listed demo products',state.products.filter(p=>p.published).length,'Review catalogue'],[shop.stockLabel,state.products.reduce((n,p)=>n+available(p),0),'Excludes reservations'],['Online orders',state.orders.filter(o=>!['Delivered','Collected','Cancelled','Rejected'].includes(o.status)).length,'Synthetic only'],['Needs attention',state.products.filter(p=>available(p)<=2).length+state.orders.filter(o=>o.cancellation?.state==='Pending').length+state.cases.filter(c=>c.status==='Awaiting review').length,shop.attention]].map(x=>'<div class="metric"><span>'+esc(x[0])+'</span><b>'+x[1]+'</b><span>'+esc(x[2])+'</span></div>').join('')}
function overview(){return '<section class="banner"><div><span class="eyebrow" style="color:inherit">Your workspace</span><h2>'+esc(shop.hero)+'</h2><p>'+esc(shop.detail)+'</p><button class="btn" data-page="catalogue">Manage catalogue →</button></div><img src="/business/images/p'+state.products[0].image+'.webp" alt="Illustrative product"></section><div class="metrics">'+stats()+'</div><div class="panels">'+panel('Today’s tasks','<div class="row"><div><strong>'+esc(shop.special)+'</strong><p class="muted">'+esc(shop.attention)+'</p></div><button data-page="special">Open workspace</button></div><div class="row"><div><strong>Prepare paid orders</strong><p class="muted">Collection or LocalRide only.</p></div><button data-page="orders">Orders</button></div><div class="row"><div><strong>Review a Bargain</strong><p class="muted">No automatic payment.</p></div><button data-page="bargain">Bargains</button></div>')+panel('Inventory watch',state.products.map((p,i)=>'<div class="row"><div><strong>'+esc(p.name)+'</strong><small>'+available(p)+' available · '+p.reserved+' reserved</small></div><button data-page="stock">Stock</button></div>').join(''))+'</div>'+panel(type==='fashion'?'Featured collection':'Catalogue preview','<div class="gridcards">'+state.products.slice(0,3).map(card).join('')+'</div>')}
function catalogue(){let matching=state.products.map((p,i)=>[p,i]).filter(([p])=>(p.name+' '+p.variant+' '+p.id).toLowerCase().includes(query.toLowerCase()));return panel('Products and variants','<p class="muted">Manage sample product listings, prices and business-specific details. Never use demo imagery as verified stock.</p><div class="controls"><input id="filter" aria-label="Search products" placeholder="Search SKU, model, variant…" value="'+esc(query)+'"><button class="primary" data-act="newproduct">Add sample product</button></div><div class="gridcards">'+matching.map(([p,i])=>card(p,i)).join('')+'</div>')}
function stock(){return panel('Stock and receiving','<p class="muted">Receive stock from a supplier into '+esc(shop.location.toLowerCase())+'. Reserved stock is never counted as available.</p><div class="table-wrap"><table><thead><tr><th>Product / SKU</th><th>'+esc(shop.attributes)+'</th><th>On hand</th><th>Reserved</th><th>Available</th><th>Action</th></tr></thead><tbody>'+state.products.map((p,i)=>'<tr><td><strong>'+esc(p.name)+'</strong><br><small>'+p.id+'</small></td><td>'+esc(p.variant)+'</td><td>'+p.qty+'</td><td>'+p.reserved+'</td><td>'+available(p)+'</td><td><button data-act="receive" data-id="'+i+'">Receive stock</button></td></tr>').join('')+'</tbody></table></div>')+receivingHistory()}
const normalized=value=>value.trim().replace(/\s+/g,' ').toLowerCase();
function receivingHistory(){
  const suppliers=new Map();
  const rows=state.receipts.map(r=>{
    const key=normalized(r.supplier);
    if(!suppliers.has(key))suppliers.set(key,{name:r.supplier,count:0,skus:new Set()});
    const summary=suppliers.get(key);
    summary.count++;
    if(r.sku)summary.skus.add(r.sku);
    const identity=r.sku?'<small>'+esc(r.sku)+' · '+esc(r.variant)+'</small>':'';
    const reference=r.reference?' · '+esc(r.reference):'';
    const stamp=r.at?'<br><small>'+esc(new Date(r.at).toLocaleString('en-ZA'))+'</small>':'';
    return '<div class="row"><div><strong>'+esc(r.name)+'</strong>'+identity+'</div><span>+'+
      esc(r.qty)+' units · '+esc(r.supplier)+reference+stamp+'</span></div>';
  }).join('');
  const directory=[...suppliers.values()].map(s=>'<div class="row"><strong>'+esc(s.name)+
    '</strong><span>Receipts · '+s.count+' · Identified SKUs · '+s.skus.size+'</span></div>').join('');
  return (directory?panel('Suppliers',directory):'')+
    panel('Sample receiving history',rows||'<p class="empty">No receiving entries yet.</p>');
}
function receiveStock(p){
  const previous=state.receipts.find(r=>r.sku===p.id);
  modal('Receive stock – '+esc(p.name)+' · '+esc(p.variant)+' · '+esc(p.id),[
    {name:'qty',label:'Quantity received',type:'number',min:1,value:1},
    {name:'supplier',label:'Fictional supplier',value:previous?.supplier||'Sample supplier'},
    {name:'reference',label:'Delivery note reference (optional)',optional:true}
  ],d=>{
    const qty=Number(d.qty),supplier=d.supplier.trim(),reference=d.reference.trim();
    if(!supplier || !Number.isSafeInteger(qty) || qty<1 || qty>10000 || !Number.isSafeInteger(p.qty+qty)){
      toast('Enter a supplier and 1 to 10,000 whole units.');return false;
    }
    if(reference && state.receipts.some(r=>r.sku===p.id && normalized(r.supplier)===normalized(supplier) &&
        normalized(r.reference||'')===normalized(reference))){
      toast('Already received this SKU on this supplier delivery note.');return false;
    }
    p.qty+=qty;
    state.receipts.unshift({sku:p.id,name:p.name,variant:p.variant,qty,supplier,reference,at:Date.now()});
  });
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
  modal('Edit price – '+esc(p.id)+' · '+esc(p.variant),[priceField(p.price)],d=>{
    const price=sellingPrice(d.price);
    if(price===null)return false;
    // Orders and Bargains retain their own quoted amounts.
    p.price=price;
  });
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
  modal(parent?'Add variant – '+esc(parent.name):'Add fictional product',[
    ...name,{name:'variant',label:shop.attributes,value:parent?'':'Demo variant'},
    priceField(parent?.price??100),{name:'qty',label:'Quantity',type:'number',min:0,value:parent?0:5},
    {name:'spec',label:specLabels[type],optional:true}
  ],d=>{
    const name=parent?.name??d.name.trim(),variant=d.variant.trim(),price=sellingPrice(d.price),qty=Number(d.qty);
    if(price===null)return false;
    if(!name || !variant || !Number.isSafeInteger(qty) || qty<0){
      toast('Enter a product, variant and whole stock quantity.');return false;
    }
    if(state.products.some(p=>normalized(p.name)===normalized(name) && normalized(p.variant)===normalized(variant))){
      toast('That variant already exists. Receive stock against its SKU.');return false;
    }
    const id='LM-'+String(state.products.length+1).padStart(4,'0');
    state.products.push({id,name,price,qty,reserved:0,variant,spec:d.spec.trim()||'Illustrative only',
      location:shop.location,published:false,image:parent?.image??shop.products[0][0]});
    query='';
  });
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
  const decision=(action,label)=>'<button data-act="decision" data-decision="'+action+'" data-id="'+i+
    '" data-ref="'+esc(o.id)+'" '+(navigator.onLine?'':'disabled')+'>'+label+'</button>';
  if(o.connected && ['Cancelled','Rejected'].includes(o.status))
    return '<strong>Stock released</strong><p>No refund confirmed. Review payment separately.</p>';
  if(o.connected && o.cancellation?.state==='Pending')
    return '<div class="note"><strong>Cancellation requested</strong><p>'+esc(o.cancellation.details)+
      '</p><small>Stock stays reserved during review. No automatic refund.</small></div><div class="actions">'+
      decision('approve','Approve cancellation')+decision('decline','Decline cancellation')+'</div>';
  const reject=o.connected && o.status===paidStatus?decision('reject','Reject order'):'';
  if(o.connected && o.issue)return '<strong>Merchant issue · review pending</strong>'+reject;
  if(!next)return '<strong>Closed demo order</strong>';
  return '<button '+(payment?'':'class="primary" ')+'data-act="'+(payment?'payorder':'advance')+
    '" data-id="'+i+'" data-order="'+esc(o.id)+'" data-from="'+esc(o.status)+'" data-shop="'+type+'" '+
    (navigator.onLine?'':'disabled')+'>'+(payment?'Simulate verified payment':next==='Accepted'?'Accept order':next)+'</button>'+reject;
}
function orderHistory(o){
  if(!o.events?.length)return '';
  return '<details><summary>Order history</summary>'+o.events.map(e=>
    '<p>'+esc(e.status)+' · '+esc(new Date(e.at).toLocaleString('en-ZA'))+'</p>').join('')+'</details>';
}
// Bargain prices are the accepted goods total. Standard orders store a unit price.
const orderGoods=o=>o.connected?o.goods/100:o.bargain?o.price:o.price*o.qty;
function orders(){
  return connectionNotice()+'<div class="ordercards">'+state.orders.map((o,i)=>{
    const p=state.products[o.item];
    const summary=o.connected?o.lines.map(l=>'<h3>'+esc(l.name)+' × '+l.qty+'</h3><small>'+esc(l.sku)+' · '+esc(l.variant)+' · '+money(l.amount/100)+' each</small>').join(''):
      '<h3>'+esc(p.name)+' × '+o.qty+'</h3><small>'+esc(p.id)+' · '+esc(p.variant)+'</small>';
    return panel(esc(o.id),'<div class="statusline"><span class="badge">'+esc(o.status)+'</span><span class="badge">'+esc(o.method)+'</span></div>'+summary+'<p>'+money(orderGoods(o))+' · demo merchandise</p><p class="muted">'+
      (o.status==='Pending payment'?'Await payment confirmation. Unpaid goods cannot be handed over.':'One merchant order. Payment state is synthetic.')+'</p>'+
      orderButton(o,i)+orderHistory(o)+
      '<p><button data-page="support" data-context="'+esc(o.id)+'">Order support</button></p>');
  }).join('')+'</div>';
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
function bargain(){
  return connectionNotice()+'<div class="ordercards">'+state.bargains.map((b,i)=>{
    const p=state.products[b.item],open=b.status==='Open',sent=b.status==='Counter sent';
    const button=(act,text,primary=false)=>'<button '+(primary?'class="primary" ':'')+
      'data-act="'+act+'" data-id="'+i+'" data-shop="'+type+'" data-request="'+esc(b.id)+
      '" data-rev="'+(b.revision||0)+'" '+(navigator.onLine?'':'disabled')+'>'+text+'</button>';
    let actions='';
    if(open)actions='<div class="actions">'+button('exact','Accept exact match',true)+
      button('counter','Counteroffer')+button('decline','Decline')+'</div>';
    if(sent){
      const delta=Math.round(b.offer*100)-Math.round(b.budget*100);
      actions='<p>Counteroffer '+money(b.offer)+' · '+(delta?money(Math.abs(delta)/100)+(delta>0?' above budget':' below budget'):'On budget')+
        '</p><small>'+(b.quoteUntil?'Valid until '+stamp(b.quoteUntil)+' · ':'')+'No stock held</small><div class="actions">'+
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
    return panel(esc(b.id),'<span class="badge">'+esc(b.status)+'</span><h3>'+esc(p.name)+' × '+b.qty+'</h3><small>'+esc(p.id)+' · '+esc(p.variant)+'</small><p>Requested goods budget <strong>'+money(b.budget)+'</strong></p><p class="muted">One merchant · goods budget excludes delivery · '+available(p)+' available</p>'+
      ((open||sent)&&b.requestUntil?'<p>Request closes '+stamp(b.requestUntil)+'</p>':'')+(actions||'<p>No further action.</p>')+log);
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
    return false;
  });
}
function fulfilment(){return connectionNotice()+panel('Collection and LocalRide','<p>Merchant prepares items for collection or LocalRide handover. Merchant-arranged delivery is not available.</p>'+state.orders.map((o,i)=>'<div class="row"><div><strong>'+esc(o.id)+' · '+esc(state.products[o.item].name)+'</strong><small>'+esc(state.products[o.item].id)+' · '+esc(state.products[o.item].variant)+' × '+o.qty+'</small><p>'+esc(o.method)+' · '+esc(o.status)+'</p></div><button data-page="orders" data-focus="'+i+'">Order details</button></div>').join(''))}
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
    '<div class="actions">'+(reply?'<button type="button" data-act="quick">Quick reply</button>':'')+
    '<button type="submit" class="primary" '+(navigator.onLine?'':'disabled')+'>'+
    (reply?'Add demo message':'Record demo request')+'</button></div></form>';
}
const linkedReasons=['Request a return','Dispute','Request a refund'];
function approvedGoods(o){
  return state.cases.filter(c=>c.connected && c.order===o.id).reduce((sum,c)=>sum+(c.approval?.amount||0),0);
}
function refundSummary(o){
  const approved=approvedGoods(o);
  if(!approved)return '';
  const net=o.goods-approved;
  return '<p>Simulated refunds approved: '+money(approved/100)+' · Remaining goods: '+money(net/100)+
    ' · Projected commission: '+money(Math.round(net*5/100)/100)+'</p><small>Delivery unchanged. No money moved.</small>';
}
function caseRow(c){
  const o=state.orders.find(x=>x.id===c.order);
  const log=(c.entries||[]).map(e=>'<li><strong>'+esc(e.sender)+'</strong> · '+stamp(e.at)+
    '<p>'+esc(e.message)+'</p>'+(e.evidence?'<small>Sample evidence recorded</small>':'')+'</li>').join('');
  return '<div class="row" data-case="'+esc(c.id)+'"><div><strong>'+esc(c.id)+' · '+esc(c.title)+'</strong>'+
    (o?'<small>'+esc(o.id)+' · '+esc(c.stage)+' at submission</small>':'')+'<p>'+esc(c.status)+'</p></div>'+
    (c.status==='Awaiting review'?'<button data-act="reviewcase" data-case-id="'+esc(c.id)+'" data-shop="'+type+'" '+
      (navigator.onLine?'':'disabled')+'>Mark reviewed</button>':'<span class="badge">Review recorded</span>')+
    (c.connected && o && !c.approval && c.status==='Awaiting review' && approvedGoods(o)<o.goods?
      '<button data-act="refund" data-case-id="'+esc(c.id)+'" '+(navigator.onLine?'':'disabled')+'>Approve simulated refund</button>':'')+
    (o?'<details class="case-thread" '+(drafts()['reply:'+c.id]?'open':'')+'><summary>Messages and history ('+
      (c.entries||[]).length+')</summary><ol>'+log+'</ol>'+supportForm('reply:'+c.id,true,c.connected)+'</details>':'')+'</div>';
}
function support(){
  const o=state.orders.find(x=>x.id===supportOrder)||state.orders[0];
  const intro='<p class="muted">Record and review a request. No automatic refund or promise of legal coverage.</p>';
  const legacy=state.cases.filter(c=>!c.order).map(caseRow).join('');
  const notice=navigator.onLine?'':'<p class="note">Offline · Drafts stay in this tab. Reconnect to submit or review.</p>';
  if(!o)return panel('Returns and after-sales',intro+legacy);
  const p=state.products[o.item];
  const list=state.orders.map(x=>'<option value="'+esc(x.id)+'" '+(x===o?'selected':'')+'>'+
    esc(x.id)+' · '+esc(state.products[x.item].name)+' ('+state.cases.filter(c=>c.order===x.id&&c.status==='Awaiting review').length+' pending)</option>').join('');
  const key='new:'+o.id;
  return panel('Returns and after-sales',intro+notice+legacy+
    '<label>Order<select id="support-order">'+list+'</select></label>'+
    '<p>'+(o.connected?o.lines.map(l=>esc(l.sku)+' · '+esc(l.variant)+' × '+l.qty).join('<br>'):esc(p.id)+' · '+esc(p.variant)+' × '+o.qty)+' · '+esc(o.status)+' · '+money(orderGoods(o))+'</p>'+
    (o.connected?refundSummary(o):'')+
    '<p class="muted">'+supportTips[type]+' Use fictional details only. No messages leave this device.</p>'+
    '<details '+(drafts()[key]?'open':'')+'><summary>New demo request</summary>'+supportForm(key,false)+'</details>'+
    state.cases.filter(c=>c.order===o.id).map(caseRow).join(''));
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
function reports(){let total=state.orders.filter(o=>['Collected','Delivered'].includes(o.status)).reduce((sum,o)=>sum+orderGoods(o),0);return '<div class="metrics">'+stats()+'</div>'+panel('Demo reporting','<p>Completed order merchandise: <strong>'+money(total)+'</strong></p><p>Illustrative 5% marketplace commission: '+money(total*.05)+' · GST/VAT, fee, refund and settlement not calculated here.</p><p class="muted">This is not profit, payment reconciliation or a financial statement.</p>')}
function settings(){return panel('Business profile','<p><strong>'+esc(displayName(state,shop))+'</strong></p><p>Business type: '+esc(shop.title)+'</p><p class="muted">Owner preview. No real staff permissions, merchant records, registration, licence or provider connection are changed.</p><div class="actions"><button data-act="profile">Edit demo name</button><button data-act="choose">Compare business types</button><button data-act="reset">Reset fictional shop</button></div>')+
  panel('Pending work',tasks(state).map(([route,label,count])=>
    '<div class="row"><strong>'+label+'</strong><button data-page="'+route+'">'+count+' · Open</button></div>').join(''))
}
const views={overview,catalogue,stock,orders,bargain,fulfilment,special,support,reports,settings};
function modal(title,fields,fn){
  closeEditor();
  const owner=state;
  const m=document.createElement('div');m.className='modal';m.innerHTML='<div class="panel" role="dialog" aria-modal="true"><h2>'+title+'</h2><form id="demoform"><div class="formgrid">'+fields.map(f=>'<label>'+esc(f.label)+'<input name="'+f.name+'" type="'+(f.type||'text')+'" '+(f.min!==undefined?'min="'+f.min+'"':'')+' value="'+esc(f.value??'')+'" '+(f.optional?'':'required ')+(f.step?'step="'+f.step+'"':'')+'></label>').join('')+'</div><div class="actions" style="margin-top:14px"><button type="submit" class="primary">Save demo</button><button type="button" id="cancel">Cancel</button></div></form></div>';document.body.append(m);m.querySelector('#cancel').onclick=()=>{m.remove();if(page==='bargain')refreshOrders()};m.querySelector('input')?.focus();m.querySelector('form').onsubmit=e=>{e.preventDefault();
  if(!m.isConnected || owner!==state || location.hash!=='#'+type){m.remove();return}
  const data=Object.fromEntries(new FormData(e.target));if(fn(data)!==false){m.remove();save();render()}}}
function update(msg){if(save()){render();toast(msg)}}
setInterval(()=>{if(type&&expireDue()){if(page==='bargain')closeEditor();render();toast('Bargain availability updated')}},1000);
app.addEventListener('input',e=>{if(e.target.id==='filter'){query=e.target.value;let pos=e.target.selectionStart;render();let f=$('#filter');f.focus();f.setSelectionRange(pos,pos)}});
app.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;let t=b.dataset.type,p=b.dataset.page,a=b.dataset.act,i=Number(b.dataset.id);if(t)return select(t);if(p){
   if(p==='support')supportOrder=b.dataset.context||'';
   go(p);
   if(b.dataset.focus!==undefined){
     const card=app.querySelectorAll('.ordercards .panel')[Number(b.dataset.focus)];
     if(card){card.tabIndex=-1;card.focus();card.scrollIntoView({block:'center'})}
   }
   return;
 }if(a==='choose')return choose();
 if(!shop || location.hash!=='#'+type)return;
 if(a==='reset'){
   if(snapshot!==undefined && confirm('Reset this fictional shop only?')){state=fresh(shop);if(save()){try{sessionStorage.removeItem(supportKey())}catch{} supportOrder='';render();toast('Fictional shop reset')}}
   return;
 }
 if(!state)return;
 if(expireDue() || !state)return render();
 if(a==='profile')return modal('Edit fictional shop name',[{name:'displayName',label:'Demo display name',value:displayName(state,shop)}],d=>{
   const name=d.displayName.trim();
   if(!name || name.length>48){toast('Use 1 to 48 characters.');return false}
   state.displayName=name;
 });
 if(a==='toggle'){state.products[i].published=!state.products[i].published;return update('Demo listing updated')}
 if(a==='receive')return receiveStock(state.products[i]);
 if(a==='price')return editPrice(state.products[i]);
 if(a==='variant')return addProduct(state.products[i]);
 if(a==='newproduct')return addProduct();
 if(a==='decision'){
   const o=state.orders[i],action=b.dataset.decision;
   if(!o?.connected||o.id!==b.dataset.ref||!navigator.onLine||!window.sharedShop)return;
   const label=b.textContent;
   modal(esc(label)+' · '+esc(o.id),[],()=>{
     closeEditor();
     window.sharedShop.advance(type,o,action);
     return false;
   });
   const form=$('#demoform');
   form.querySelector('[type=submit]').textContent=label;
   form.querySelector('.formgrid').textContent=action==='decline'?'The order will remain active and stock stays reserved.':
     'This closes the order and releases its stock. Payment review is separate.';
   return;
 }
 if(['payorder','advance','bargainpay'].includes(a))return submitOrder(b);
 if(['exact','counter','decline','buyeraccept','expire','rival','sampleRequest'].includes(a))return bargainAction(b);
 if(a==='refund'){
   const c=state.cases.find(x=>x.connected&&x.id===b.dataset.caseId);
   const o=state.orders.find(x=>x.connected&&x.id===c?.order);
   if(!o||!window.sharedShop||c.approval||!navigator.onLine)return;
   const previous=approvedGoods(o);
   modal('Approve simulated refund · '+esc(c.id),[
     {name:'target',label:'New total approved for this order (R)',type:'number',min:(previous+1)/100,step:'0.01'}
   ],d=>{
     const target=Math.round(Number(d.target)*100);
     if(!/^\d+(?:\.\d{1,2})?$/.test(d.target)||!Number.isSafeInteger(target)||target<=previous||target>o.goods){
       toast('Enter a higher total within the original goods amount.');return false;
     }
     closeEditor();
     window.sharedShop.review(o,{task:'approve',caseId:c.id,revision:c.entries.length,target,previous});
     return false;
   });
   const form=$('#demoform'),input=form.elements.target;
   input.max=o.goods/100;
   const note=document.createElement('p');
   form.prepend(note);
   const update=()=>{
     note.textContent='Goods '+money(o.goods/100)+' · Already approved '+money(previous/100)+
       ' · Additional approval '+money(Math.max(0,Number(input.value)-previous/100))+
       '. Delivery excluded. No money will move.';
   };
   input.addEventListener('input',update);update();
   form.querySelector('[type=submit]').textContent='Approve simulated refund';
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
if(window.sharedShop)window.sharedShop.start();
else select(initial);
window.addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(h!==type && (type || h!=='choose'))select(h)});
