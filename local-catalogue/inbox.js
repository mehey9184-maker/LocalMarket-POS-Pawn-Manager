// Local practice only. Keep connected requests out of editable shop snapshots.
window.bargainInbox=(()=>{
  let feed=[],owner='',busy=false,reading=false,generation=0,offline=false
  const post=async body=>{
    const res=await (window.localAccessRequest||fetch)('/api/bargains',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(5000)})
    if(!res.ok)throw Error(String(res.status))
    return res.json()
  }
  const key=r=>'lm-bid:'+type+':'+r.id+':'+r.round+':'+(r.last?.id||'new')
  const label=p=>p.name+' · '+p.variant
  const same=(l,p)=>[p.name,label(p)].some(s=>s.trim().toLowerCase()===l.name.trim().toLowerCase())
  const budgetLabel=r=>(r.all?'All-in budget ':'Goods budget ')+money(r.limit/100)
  function card(r,expanded){
    const draft=JSON.parse(sessionStorage.getItem(key(r))||'{}')
    const budget=budgetLabel(r)
    const pending=r.last?.status==='pending',held=r.won&&r.status==='reserved'
    const status=r.declined?'Passed':held?'Stock held':r.won?'Paid · see Orders':r.status==='reserved'?'Reserved elsewhere':
      r.status!=='open'?r.status:pending?'Waiting for buyer':r.last?'Offer '+r.last.status:'New request'
    const title='<div class="bid-heading"><strong>'+glyph(held?'stock':pending?'clock':'bargain')+' '+esc(status)+'</strong>'+
      '<small>'+ (r.ride?'LocalRide · ground floor':'Collection')+' · '+esc(r.id.slice(0,8))+'</small></div>'
    const last=r.last?bidComparison(r.limit,r.last.goods,r.all,r.last.fee):''
    const start='<section class="panel negotiation">'+title
    if(r.status!=='open'||r.declined){
      const list=(r.won?r.last.lines:r.lines).map(l=>bidProduct(l.name,l.qty,l.variant||'',state.products.find(p=>p.publicId===l.id))).join('')
      return start+list+(last||'<b>'+budget+'</b>')+
        (held?'<div class="bid-hold">'+glyph('clock')+' Awaiting payment · held until '+stamp(r.until)+'</div>':
        !r.won?'<small>No active hold here</small>':'')+'</section>'
    }
    const items=r.lines.map((l,i)=>{
      const options=state.products.filter(p=>p.published&&l.state!==1&&(same(l,p)||l.flex))
      const selected=draft.ids?.[i]??r.last?.lines[i]?.id
      const detail=['New','Second-hand','Either condition'][l.state]+(l.flex?' · Alternatives allowed':' · Exact match')
      return '<label>'+bidProduct(l.name,l.qty,detail,options.find(p=>same(l,p)))+
        '<select name="sku" required><option value="">'+(options.length?'Choose variant':'No matching listing')+
        '</option>'+options.map(p=>'<option value="'+p.publicId+'" '+((selected?selected===p.publicId:options.length===1&&same(l,p))?'selected':'')+'>'+
          esc(same(l,p)?p.variant:label(p))+' · '+available(p)+' left</option>').join('')+'</select></label>'
    }).join('')
    const open=expanded??(!!draft.goods||!!document.querySelector('dialog #live-bargains'))
    return start+'<form class="support-form bid" data-bid="'+r.id+'" data-draft="'+esc(key(r))+'">'+items+
      (last?last+'<small>Last offer '+money(r.last.goods/100)+' · '+esc(r.last.status)+(pending?' until '+stamp(r.last.expires):'')+' · No stock held</small>':
        '<div class="bid-budget">'+budget+'</div>')+
      '<small class="bid-hint"></small><button type="button" class="primary" data-bid-action="match"></button>'+
      '<details '+(open?'open':'')+'><summary>'+glyph('negotiate')+(pending?' Revise offer':' Counteroffer')+'</summary>'+
      '<label>Your goods total (R)<input name="goods" placeholder="0,00" inputmode="decimal" value="'+esc(draft.goods??'')+'"></label>'+
      '<output aria-live="polite"></output><button type="submit" data-bid-action="quote">'+glyph('send')+
      (pending?' Send revised offer':' Send counteroffer')+'</button></details>'+
      '<div class="bid-footer"><small>Closes '+stamp(r.expires)+'</small><button type="button" data-bid-action="pass">'+glyph('close')+' Pass</button></div></form></section>'
  }
  function show(){
    const root=document.querySelector('#live-bargains')
    if(!root||owner!==type)return
    const items=root.dataset.only?feed.filter(r=>r.id===root.dataset.only):feed
    const active=document.activeElement
    const editing=active?.closest('form[data-bid]')
    const expanded=new Map(Array.from(root.querySelectorAll('.bid'),f=>[f.dataset.draft,f.querySelector('details').open]))
    const cursor=active?.selectionStart
    root.innerHTML=(offline?'<p class="note">Connection interrupted. Showing saved requests.</p>':'')+
      (items.length?'<div class="ordercards">'+items.map(r=>card(r,expanded.get(key(r)))).join('')+'</div>':'<p>No local buyer requests yet.</p>')
    root.querySelectorAll('.bid').forEach(form=>{
      const r=feed.find(r=>r.id===form.dataset.bid)
      function update(save){
        const ids=Array.from(form.querySelectorAll('select'),el=>Number(el.value))
        const products=ids.map(id=>state.products.find(p=>p.publicId===id))
        const goods=form.elements.goods.value.trim().replace(',','.')
        if(save)sessionStorage.setItem(key(r),JSON.stringify({goods:form.elements.goods.value,ids}))
        const counts=new Map()
        const enough=products.every((p,i)=>{
          if(!p)return false
          counts.set(p,(counts.get(p)||0)+r.lines[i].qty)
          return available(p)>=counts.get(p)
        })
        const large=type==='furniture'||(type==='general'&&products.some(p=>[0,2,4,6,8,12,14].includes(p?.image)))
        const fee=r.ride?(large?35000:6900):0
        const limit=r.limit-(r.all?fee:0)
        const cents=Math.round(Number(goods)*100)
        const min=r.lines.reduce((n,l)=>n+l.qty,0)
        const exact=enough&&products.every((p,i)=>same(r.lines[i],p))&&limit>=min
        const match=form.querySelector('[data-bid-action=match]')
        match.disabled=!exact||offline
        match.innerHTML=glyph('check')+' Match budget'+(exact&&r.all&&fee?' · '+money(limit/100)+' goods':'')
        const valid=/^\d{1,7}(\.\d{1,2})?$/.test(goods)&&cents>=min
        form.querySelector('[type=submit]').disabled=!valid||!enough||offline
        const hint=form.querySelector('.bid-hint'),output=form.querySelector('output')
        hint.textContent=!enough?'Choose a variant with enough stock for each item.':
          (fee?'Ride '+money(fee/100)+' · ':'')+(exact?'Matching holds stock for 60 minutes.':'Send a counteroffer for these terms.')
        if(valid&&enough){
          previewBid(output,r.limit,cents,r.all,fee)
          if(r.last){
            const diff=cents-r.last.goods
            const change=document.createElement('small')
            change.textContent=diff?money(Math.abs(diff)/100)+(diff>0?' more':' less')+' than your last goods offer':'Same goods total as last time'
            output.firstElementChild.append(change)
          }
        }
        else output.textContent=goods&&!valid?'Enter a valid total in rand.':budgetLabel(r)+' · No hold until accepted.'
        return {ids,goods:cents}
      }
      const editor=form.querySelector('details')
      form.oninput=()=>update(true)
      update(false)
      if(editing?.dataset.bid===r.id){
        const target=active.name==='sku'?form.querySelectorAll('select')[Array.from(editing.querySelectorAll('select')).indexOf(active)]:form.elements.goods
        target?.focus({preventScroll:true})
        if(cursor!=null)target?.setSelectionRange(cursor,cursor)
      }
      const send=async action=>{
        if(busy||!navigator.onLine||offline)return toast('Reconnect to check the request.')
        busy=true
        generation++
        const storage=key(r)
        let message
        try{
          const saved=await post({op:action==='pass'?'pass':'quote',kind:type,id:r.id,round:r.round,
            previous:r.last?.id??null,exact:action==='match',...update(true)})
          sessionStorage.removeItem(storage)
          message=saved.won?'Stock held for 60 minutes. Await payment.':action==='pass'?'Request passed.':'Offer sent.'
        }catch(e){message=e.message==='409'?'Stock or request changed. Check the inbox.':'Connection interrupted. Check the inbox before retrying.'}
        finally{busy=false}
        if(message.startsWith('Offer sent'))form.closest('dialog')?.close()
        await poll()
        toast(message)
      }
      form.onsubmit=e=>{e.preventDefault();if(editor.open)send('quote')}
      for(const btn of form.querySelectorAll('[type=button]'))btn.onclick=()=>send(btn.dataset.bidAction)
    })
  }
  async function poll(){
    if((!['bargain','overview'].includes(page)&&!document.querySelector('dialog #live-bargains'))||!type||reading||busy)return
    const shop=type,version=generation
    reading=true
    try{
      const rows=await post({op:'inbox',kind:shop})
      if(shop!==type||version!==generation)return
      const count=rows.filter(r=>r.status==='open'&&!r.declined&&r.last?.status!=='pending').length
      const slot=document.querySelector('#bid-task')
      if(slot&&slot.dataset.count!==String(count)){
        slot.dataset.count=count
        slot.innerHTML=count?'<button class="job" data-page="bargain">'+glyph('bargain')+'<span>Local requests to review</span><b>'+count+'</b>'+glyph('next')+'</button>':''
      }
      if(owner!==type||offline||JSON.stringify(rows)!==JSON.stringify(feed)){
        owner=shop;feed=rows;offline=false;show()
      }
    }catch{if(shop===type&&!offline){offline=true;if(owner!==shop)feed=[];owner=shop;show()}}
    finally{reading=false}
  }
  setInterval(poll,2000)
  window.addEventListener('online',poll)
  return {refresh(){show();poll()},mount(){queueMicrotask(()=>{show();poll()})
    return '<h2>Local buyer requests</h2><div id="live-bargains">Checking inbox…</div><h2>Separate sample requests</h2>'}}
})()
