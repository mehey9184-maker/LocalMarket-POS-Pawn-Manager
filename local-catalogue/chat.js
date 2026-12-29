// The inbox is separate from editable merchant snapshots and order decisions.
window.shopChat=(()=>{
  let owner,rows=[],selected,reading=false,revision=0,offline=false
  const sending=new Set()
  const cache=(id,field)=>'lm-chat:'+type+':'+id+':'+field
  const read=(id,field)=>sessionStorage.getItem(cache(id,field))
  const newest=t=>t.messages.at(-1)
  const unread=t=>t.messages.some(m=>m.from==='buyer'&&!m.read)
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
  const room=window.ChatRoom
  function modalFor(title,html){
    const dialog=document.createElement('dialog')
    dialog.className='lc-dialog'
    dialog.innerHTML='<button type="button" aria-label="Close">×</button><h2>'+title+'</h2>'+html
    document.body.append(dialog)
    dialog.querySelector('button').onclick=()=>dialog.close()
    dialog.onclose=()=>dialog.remove()
    dialog.showModal()
    return dialog
  }
  function paint(){
    if(type!==owner)return
    const root=document.querySelector('#chat-list')
    if(!root)return badge()
    const t=rows.find(t=>t.id===selected)
    const notice='<div role="status">'+(offline?'Connection interrupted. Drafts are saved on this tab.':'')+'</div>'
    const sorted=sort()
    const list=sorted.map(row=>'<button class="lc-row" data-open-chat="'+row.id+'" aria-current="'+(row===t)+'">'+room.icon(room.kind(row))+
      '<span>'+esc(row.label)+'<small>'+esc(newest(row).text)+'</small>'+(read(row.id,'draft')?'<small>Draft · '+esc(read(row.id,'draft'))+'</small>':'')+'</span>'+
      (unread(row)?'<em>New</em>':'')+'</button>').join('')||'<p>Buyer questions will appear here.</p>'
    function mount(content){
      const searching=document.activeElement?.matches('.lc-filter input')
      root.innerHTML=room.layout((t?'':notice)+list,content)
      root.querySelectorAll('[data-open-chat]').forEach(b=>b.onclick=()=>{selected=b.dataset.openChat;paint()})
      badge()
      room.bind()
      room.search(type,sorted)
      if(searching)root.querySelector('.lc-filter input').focus()
      if(t)room.extras({
        id:t.id,thread:t.id,messages:t.messages,fetchFile:post,
        async sendFile(message){
          if(!root.isConnected||type!==owner||selected!==t.id||t.blocked)throw Error()
          revision++
          try{await post({op:'send',thread:t.id,...message})}
          finally{revision++;sync()}
        }
      })
    }
    if(!t)return mount('')
    const input=root.querySelector('#chat-reply input')
    const focus=input&&document.activeElement===input
    const key=cache(t.id,'draft'),pendingKey=cache(t.id,'pending')
    const pending=JSON.parse(sessionStorage.getItem(pendingKey)||'null')
    const [topic,target]=t.context.split('/')
    const order=state.orders.findIndex(o=>o.id===target)
    let actions=''
    if(topic==='order'&&order>=0)actions='<button data-page="orders" data-focus="'+order+'">View order</button><button data-page="support" data-context="'+esc(target)+'">Order help</button>'
    if(topic==='request'&&t.card?.request==='open')actions='<button id="lc-quote">Review counteroffer</button>'
    const preview=t.card?.image!=null?'<img alt="" src="/business/images/p'+Number(t.card.image)+'.webp">':''
    const suggestions=['Let me check.','Please wait for the ready notice.']
    if(t.card?.available>0)suggestions.unshift('Yes, it’s available.')
    if(t.card?.status==='Ready'&&t.card.method==='Collection')suggestions.unshift('Ready for collection.')
    const tools='<div class="lc-tools"><button id="lc-share">'+room.icon('bag')+' Share product</button>'+
      suggestions.map(s=>'<button data-quick>'+s+'</button>').join('')+'</div>'
    const sendLabel=()=>sending.has(t.id)?'Sending…':pending?'Retry reply':'Send reply'
    const formHtml='<form class="lc-compose" id="chat-reply"><input name="message" aria-label="Reply to buyer" placeholder="Reply to buyer…" required maxlength="300" autocomplete="off" value="'+esc(sessionStorage.getItem(key)||'')+'">'+
      '<button '+(sending.has(t.id)?'disabled':'')+'>'+room.icon('send')+' '+sendLabel()+'</button></form>'
    mount('<div class="lc-head"><button id="chat-back" aria-label="All messages">'+room.icon('back')+'</button><span class="lc-avatar">N</span><div><strong>Naledi · Demo buyer</strong><small>'+esc(shop.name)+'</small></div></div>'+
      room.card(t,actions,preview)+notice+
      room.log(t.id,t.messages,m=>room.bubble(m,m.from==='shop'),m=>m.from==='buyer'&&!m.read,!offline&&!t.blocked&&t.typing)+
      (t.blocked?'<p>Messaging unavailable.</p>':tools+formHtml))
    root.querySelector('#chat-back').onclick=()=>{selected=null;paint()}
    const quote=root.querySelector('#lc-quote')
    if(quote)quote.onclick=()=>{
      const d=modalFor('Review this Bargain','<div id="live-bargains" data-only="'+target+'">Checking latest terms…</div>')
      window.bargainInbox.refresh()
      d.onclose=()=>{d.remove();sync()}
    }
    const form=root.querySelector('form')
    if(!form)return
    const field=form.elements.message
    field.readOnly=sending.has(t.id)
    if(focus){field.focus({preventScroll:true});field.setSelectionRange(input.selectionStart,input.selectionEnd)}
    field.oninput=()=>{
      sessionStorage.setItem(key,field.value)
      room.typing(post,t.id,type)
      form.querySelector('button').innerHTML=room.icon('send')+' '+(pending?.text===field.value.trim()?'Retry reply':'Send reply')
    }
    root.querySelectorAll('[data-quick]').forEach(b=>b.onclick=()=>{
      if(field.readOnly)return
      field.value=(field.value.trim()+' '+b.textContent).trim().slice(0,300)
      field.oninput()
      field.focus()
    })
    root.querySelector('#lc-share').onclick=()=>{
      if(sending.has(t.id)||field.value.trim())return toast('Finish or clear your reply before sharing a product.')
      const items=state.products.filter(p=>p.published)
      const d=modalFor('Share a listing',items.map(p=>'<button data-share="'+p.publicId+'">'+esc(p.name+' · '+p.variant)+' · '+money(p.price)+' · '+available(p)+' left</button>').join('')||'No listed products.')
      d.querySelectorAll('[data-share]').forEach(b=>b.onclick=()=>{
        const product=Number(b.dataset.share)
        d.close()
        send('Take a look at this listing.',product)
      })
    }
    form.onsubmit=e=>{
      e.preventDefault()
      if(sending.has(t.id))return
      const text=field.value.trim()
      if(!text||/https?:|www\.|@|\d(?:[\s-]*\d){6}|whats\s*app|pay me/i.test(text)){
        field.focus()
        root.querySelector('[role=status]').textContent='Enter a message without contact or payment details.'
        return
      }
      send(text)
    }
    async function send(text,product){
      if(type!==owner||!root.isConnected||sending.has(t.id))return
      const shop=type
      const reply=room.takeReply(t.id)
      const message=pending?.text===text&&pending.product===product&&(!reply||reply.key===pending.reply?.key&&reply.from===pending.reply?.from)
        ?pending:{key:crypto.randomUUID(),text,product,reply}
      sessionStorage.setItem(key,text)
      sessionStorage.setItem(pendingKey,JSON.stringify(message))
      sending.add(t.id)
      revision++
      paint()
      try{
        if(!navigator.onLine)throw Error()
        const saved=await post({op:'send',thread:t.id,...message})
        if(sessionStorage.getItem(key)?.trim()===text)sessionStorage.removeItem(key)
        sessionStorage.removeItem(pendingKey)
        if(type===shop)rows=rows.map(row=>row.id===saved.id?{...row,...saved}:row)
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
        room.ack(post,t,'shop')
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
  window.addEventListener('offline',()=>{offline=true;paint()})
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
      return '<section id="chat-list"></section>'
    }
  }
})()
