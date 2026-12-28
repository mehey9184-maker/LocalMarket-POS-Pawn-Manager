// The inbox is separate from editable merchant snapshots and order decisions.
window.shopChat=(()=>{
  let owner,rows=[],selected,reading=false,revision=0,offline=false
  const sending=new Set()
  const cache=(id,field)=>'lm-chat:'+type+':'+id+':'+field
  const read=(id,field)=>sessionStorage.getItem(cache(id,field))
  const newest=t=>t.messages.at(-1)
  const unread=t=>newest(t).from==='buyer'&&read(t.id,'seen')!==newest(t).key
  const sort=()=>[...rows].sort((a,b)=>newest(b).at-newest(a).at)
  const icon=()=>glyph('messages')
  async function post(body){
    const res=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...body,kind:type}),signal:AbortSignal.timeout(5000)})
    if(!res.ok)throw Error(String(res.status))
    return res.json()
  }
  function badge(){
    const el=document.querySelector('#chat-count')
    if(el){
      const n=rows.filter(unread).length
      el.textContent=n?' · '+n+' new':''
    }
  }
  function paint(){
    if(type!==owner)return
    const root=document.querySelector('#chat-list')
    if(!root)return badge()
    const t=rows.find(t=>t.id===selected)
    const notice=offline?'<p role="status">Connection interrupted. Showing saved messages.</p>':''
    if(!t){
      root.innerHTML=notice+(sort().map(row=>'<button class="job" data-open-chat="'+row.id+'">'+icon()+
        '<span>'+esc(row.label)+'<small>'+esc(newest(row).text)+(read(row.id,'draft')?'<br>Draft · '+esc(read(row.id,'draft')):'')+'</small></span>'+
        (unread(row)?'<b>New</b>':'')+glyph('next')+'</button>').join('')||
        (offline?'':'<p>No messages yet. Buyer questions will appear here.</p>'))
      root.querySelectorAll('[data-open-chat]').forEach(b=>b.onclick=()=>{selected=b.dataset.openChat;paint()})
      return badge()
    }
    const input=root.querySelector('input')
    const focus=input&&document.activeElement===input
    const key=cache(t.id,'draft'),pendingKey=cache(t.id,'pending')
    sessionStorage.setItem(cache(t.id,'seen'),newest(t).key)
    const pending=JSON.parse(sessionStorage.getItem(pendingKey)||'null')
    root.innerHTML=notice+'<button id="chat-back">‹ All messages</button><h2>'+esc(t.label)+'</h2>'+
      '<div role="log">'+t.messages.map(m=>'<div class="chat-line '+(m.from==='shop'?'out':'')+'"><b>'+
      (m.from==='shop'?'You':'Buyer')+'</b> · '+stamp(m.at)+'<p>'+esc(m.text)+'</p></div>').join('')+'</div>'+
      (t.blocked?'<p>Messaging unavailable.</p>':'<form class="support-form" id="chat-reply"><label>Reply to buyer'+
      '<input name="message" required maxlength="300" autocomplete="off" value="'+esc(sessionStorage.getItem(key)||'')+'"></label>'+
      '<small>Fictional messages only. Keep contact and payment details out of chat.</small>'+
      '<p role="status">'+(pending&&!sending.has(t.id)?'Delivery unconfirmed. Retry the same reply.':'')+'</p>'+
      '<button class="primary" '+(sending.has(t.id)?'disabled':'')+'>'+icon()+
      (sending.has(t.id)?' Sending…':pending?' Retry reply':' Send reply')+'</button></form>')
    badge()
    root.querySelector('#chat-back').onclick=()=>{selected=null;paint()}
    const form=root.querySelector('form')
    if(!form)return
    const field=form.elements.message
    field.readOnly=sending.has(t.id)
    if(focus){field.focus({preventScroll:true});field.setSelectionRange(input.selectionStart,input.selectionEnd)}
    field.oninput=()=>{
      sessionStorage.setItem(key,field.value)
      form.querySelector('button').textContent=pending?.text===field.value.trim()?'Retry reply':'Send reply'
    }
    form.onsubmit=async e=>{
      e.preventDefault()
      if(sending.has(t.id))return
      const text=field.value.trim()
      if(!text||/https?:|www\.|@|\d(?:[\s-]*\d){6}|whats\s*app|pay me/i.test(text)){
        field.focus()
        form.querySelector('[role=status]').textContent='Enter a message without contact or payment details.'
        return
      }
      const shop=type
      const message=pending?.text===text?pending:{key:crypto.randomUUID(),text}
      sessionStorage.setItem(pendingKey,JSON.stringify(message))
      sending.add(t.id)
      revision++
      paint()
      try{
        if(!navigator.onLine)throw Error()
        const saved=await post({op:'send',thread:t.id,...message})
        if(sessionStorage.getItem(key)?.trim()===text)sessionStorage.removeItem(key)
        sessionStorage.removeItem(pendingKey)
        if(type===shop)rows=rows.map(row=>row.id===saved.id?saved:row)
      }catch{toast('Check the conversation before retrying.')}
      finally{sending.delete(t.id);revision++;if(type===shop)paint();sync()}
    }
  }
  async function sync(){
    if(!type||reading||sending.size)return
    const shop=type,start=revision
    reading=true
    try{
      const data=await post({op:'list'})
      if(shop!==type||start!==revision)return
      const changed=offline||owner!==shop||JSON.stringify(rows)!==JSON.stringify(data)
      owner=shop;offline=false;rows=data
      for(const t of rows){
        const pending=JSON.parse(read(t.id,'pending')||'null')
        if(pending&&t.messages.some(m=>m.from==='shop'&&m.key===pending.key)){
          if(read(t.id,'draft')?.trim()===pending.text)sessionStorage.removeItem(cache(t.id,'draft'))
          sessionStorage.removeItem(cache(t.id,'pending'))
        }
      }
      if(changed)paint()
      else badge()
    }catch{if(type===shop&&!offline){offline=true;paint()}}
    finally{reading=false}
  }
  setInterval(sync,2200)
  window.addEventListener('online',sync)
  return {
    button(){
      if(owner!==type){rows=[];owner=type;selected=null;offline=false}
      queueMicrotask(()=>{badge();sync()})
      return '<button data-page="chat">'+icon()+' Messages<span id="chat-count"></span></button>'
    },
    view(){
      queueMicrotask(paint)
      return '<section class="panel" id="chat-list"></section>'
    }
  }
})()
