// Shared by the two loopback pages. Only acknowledge messages actually fetched.
window.ChatRoom=(()=>{
  const paths={
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
    bolt:'M14 2 4 14h7l-1 8 10-12h-7z',
    unread:'M19 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4M13 5H3v15h18v-9M3 7l9 7 5-4',
    photo:'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M16 8h.1',
    voice:'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
    pdf:'M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h6',
    reply:'M10 5l-7 6 7 6v-4c5 0 8 1 11 6 0-8-4-10-11-10z',
    send:'M3 4l18 8-18 8 3-8zM6 12h15',back:'M20 12H4m7-7-7 7 7 7',
    next:'M12 4v16m-6-6 6 6 6-6',chat:'M3 4h18v13H9l-6 4zM7 9h10M7 13h6',
    bag:'M4 7h16l1 14H3zM9 10V6a3 3 0 0 1 6 0v4',
    tag:'M3 3h9l10 10-9 9L3 12zM8 8h.1',box:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
    clip:'M20 11l-8 8a6 6 0 0 1-9-8l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8',
    seen:'M1 12l5 5L17 6M10 15l2 2L23 6',sent:'M4 12l5 5L20 6'
  }
  const icon=k=>'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>'
  const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const clock=new Intl.DateTimeFormat('en-ZA',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  const day=new Intl.DateTimeFormat('en-ZA',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',year:'numeric'})
  const money=n=>'R '+(n/100).toFixed(2)
  const status=m=>m.read?'Read':m.delivered?'Delivered':'Sent'
  const kind=t=>({product:'bag',request:'tag',order:'box'}[t.context.split('/')[0]]||'chat')
  function bubble(m,mine,retry='',buyer=false){
    const state=m.status||status(m)
    const check=state==='Sent'?'sent':['Delivered','Read'].includes(state)?'seen':null
    const shared=m.product?'<div class="lc-share">'+icon('bag')+esc(m.product.name+' · '+m.product.variant)+
      (buyer?' <a href="#product/'+m.product.id+'">View product</a>':'')+'</div>':''
    const quote=m.reply?'<blockquote>'+esc(m.reply.text)+'</blockquote>':''
    const type=m.file?.mime==='application/pdf'?'pdf':m.file?.mime==='audio/webm'?'voice':'photo'
    const label={pdf:'PDF document',voice:'Voice note',photo:'Photo'}[type]
    const attachment=m.file?'<button type="button" data-file>'+icon(type)+'<span><b>'+label+'</b><span>'+
      (type==='pdf'?'Open':type==='voice'?'Listen':'Preview')+' · '+Math.ceil(m.file.size/1024)+' KB</span></span></button>':''
    const reply=['Sending','Failed'].includes(state)?'':'<button type="button" data-reply>'+icon('reply')+'Reply</button>'
    return '<div class="bubble lc-msg '+(mine?'mine':'')+'" data-message="'+esc(m.key||m.id)+'">'+quote+
      (m.file&&m.text===label?'':'<span>'+esc(m.text)+'</span>')+shared+attachment+
      '<small>'+reply+clock.format(m.at)+(mine?' '+(check?icon(check):'')+esc(state==='Failed'?'Unconfirmed':state):'')+
      '</small>'+retry+'</div>'
  }
  function log(id,messages,render,unread,typing){
    let date='',split=false
    const incoming=messages.findLast(m=>m.from==='buyer'||m.mine===false)
    const content=messages.map(m=>{
      const next=day.format(m.at)
      let html=next!==date?'<small class="lc-day">'+next+'</small>':''
      date=next
      if(!split&&unread(m)){split=true;html+='<div class="lc-divider">New messages</div>'}
      return html+render(m)
    }).join('')
    return '<div class="lc-stream"><div role="log" tabindex="0" aria-label="Conversation" data-last="'+esc(incoming?.key||incoming?.id)+'" data-log="'+esc(id)+'">'+
      (content||'<p>Ask about stock, condition or collection.</p>')+
      (typing?'<small class="lc-typing"><i></i><i></i><i></i>Typing…</small>':'')+
      '</div><button type="button" class="lc-jump" hidden>'+icon('next')+' Latest</button></div>'
  }
  const positions=new Map()
  const near=el=>el.scrollHeight-el.clientHeight-el.scrollTop<24
  let observer,previousThread,previousMessage,previousFill
  function bind(){
    const el=document.querySelector('.lc-stream [role=log]')
    if(!el){previousThread=null;return}
    if(el.dataset.bound)return
    el.dataset.bound='1'
    const jump=el.nextElementSibling,key=el.dataset.log
    // Polling rebuilds the log. Animate only a new thread or a new message.
    const last=el.querySelector('.lc-msg:last-of-type')
    const message=last?.dataset.message
    if(previousThread!==key)el.closest('.lc-pane').classList.add('lc-open')
    else if(message&&message!==previousMessage)last.classList.add('lc-arrive')
    const meter=el.closest('.lc-pane').querySelector('.lc-budget i')
    if(meter&&(previousThread!==key||previousFill!==meter.style.width))
      meter.classList.add('lc-grow')
    previousFill=meter?.style.width
    previousThread=key
    previousMessage=message
    const save=()=>{
      if(!el.isConnected)return
      jump.hidden=near(el)
      positions.set(key,jump.hidden?null:el.scrollTop)
    }
    el.scrollTop=positions.get(key)??el.scrollHeight
    save()
    observer?.disconnect()
    observer=new ResizeObserver(()=>{
      if(!el.isConnected)return
      if(positions.get(key)==null)el.scrollTop=el.scrollHeight
      save()
    })
    observer.observe(el)
    el.onscroll=save
    jump.onclick=()=>{el.scrollTop=el.scrollHeight;save()}
  }
  function visible(id){
    const el=document.querySelector('.lc-stream [role=log]')
    if(!el||el.dataset.log!==id||document.visibilityState!=='visible'||!near(el)||document.querySelector('dialog[open],.modal'))return false
    const rect=el.getBoundingClientRect()
    return rect.height>0&&rect.bottom<=innerHeight+1&&rect.bottom>0
  }
  const lastType=new Map()
  function typing(post,thread,kind){
    if(!thread||!navigator.onLine||Date.now()-(lastType.get(thread)||0)<1600)return
    lastType.set(thread,Date.now())
    post({op:'typing',thread,kind}).catch(()=>{})
  }
  function ack(post,row,from){
    if(row.blocked||!navigator.onLine)return
    const incoming=row.messages.findLast(m=>m.from!==from)
    if(!incoming||incoming.read)return
    const read=visible(row.id)&&document.querySelector('.lc-stream [role=log]').dataset.last===incoming.key
    if(read||!incoming.delivered)post({op:'ack',thread:row.id,kind:row.kind,key:incoming.key,read}).catch(()=>{})
  }
  function card(t,links,thumb=''){
    const c=t.card
    let title=t.label,detail=''
    if(t.context.startsWith('product/'))detail=c?money(c.price)+' · '+c.available+' available':'Listing unavailable'
    if(t.context.startsWith('request/')&&c){
      const total=c.goods+c.fee
      const used=c.all?total:c.goods
      const gap=c.limit-used
      const share=c.limit>0?Math.min(100,used*100/c.limit):100
      const comparison=gap===0?'At budget':money(Math.abs(gap))+(gap<0?' over':' under')
      return '<div class="lc-card lc-negotiation'+(gap<0?' lc-over':'')+'"><div>'+
        '<div class="lc-amount"><b>Offer '+money(total)+'</b><span>'+esc(c.status)+'</span></div>'+
        '<small>'+(c.fee?money(c.goods)+' goods + '+money(c.fee)+' delivery':'Collection')+'</small>'+
        '<div class="lc-budget" aria-hidden="true"><i style="width:'+share+'%"></i></div>'+
        '<div class="lc-balance"><span>'+(c.all?'All-in':'Goods')+' budget '+money(c.limit)+'</span><b>'+comparison+'</b></div>'+
        '<div class="lc-links">'+links+'</div></div></div>'
    }
    if(t.context.startsWith('order/')&&c){title=c.status+' · '+c.method;detail=t.label}
    return '<div class="lc-card">'+(thumb||icon(kind(t)))+'<div><b>'+esc(title)+'</b><small>'+esc(detail)+'</small>'+
      '<div class="lc-links">'+links+'</div></div></div>'
  }
  function layout(list,pane){
    return '<div class="lc-room '+(pane?'lc-active':'')+'"><aside class="lc-list"><h2>Inbox</h2>'+list+
      '</aside><section class="lc-pane">'+(pane||'<div class="lc-empty">'+icon('chat')+'<h2>Choose a conversation</h2><p>Questions and replies stay with each item, offer or order.</p></div>')+'</section></div>'
  }
  return {icon,kind,status,log,bubble,bind,visible,typing,ack,card,layout}
})()
