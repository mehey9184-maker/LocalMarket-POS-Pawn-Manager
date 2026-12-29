// Search locally. Keep the query across polling redraws.
;(()=>{
  const room=window.ChatRoom
  const quotes=new Map(),filters=new Map()
  room.takeReply=id=>{
    const quote=quotes.get(id)
    quotes.delete(id)
    return quote
  }
  const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const keyOf=m=>m.key||m.id
  const from=m=>m.from||(m.mine?'buyer':'shop')
  room.search=(scope,rows)=>{
    const list=document.querySelector('.lc-list')
    if(!list)return
    const state=filters.get(scope)||{q:'',unread:false}
    filters.set(scope,state)
    const bar=document.createElement('div')
    bar.className='lc-filter'
    bar.innerHTML='<input type="search" placeholder="Search messages" aria-label="Search messages"><button type="button">Unread</button><small role="status"></small>'
    list.querySelector('h2').after(bar)
    const field=bar.querySelector('input'),button=bar.querySelector('button')
    const items=[...list.querySelectorAll('.lc-row')]
    field.value=state.q
    function filter(){
      const q=field.value.trim().toLowerCase()
      state.q=field.value
      button.setAttribute('aria-pressed',String(state.unread))
      let count=0
      document.querySelectorAll('.lc-hit').forEach(el=>el.classList.remove('lc-hit'))
      items.forEach((el,i)=>{
        el.querySelector('.lc-match')?.remove()
        const hit=q&&rows[i]?.messages.findLast(m=>m.text.toLowerCase().includes(q))
        el.hidden=!!((state.unread&&!el.querySelector('em'))||(q&&!hit&&!el.textContent.toLowerCase().includes(q)))
        if(!el.hidden)count++
        if(hit&&!el.hidden){
          const preview=document.createElement('small')
          preview.className='lc-match'
          preview.textContent=hit.text
          el.querySelector('span').append(preview)
          if(el.getAttribute('aria-current')==='true'){
            document.querySelectorAll('.lc-msg').forEach((node,index)=>node.classList.toggle('lc-hit',rows[i].messages[index]?.text.toLowerCase().includes(q)))
          }
        }
      })
      const selected=items.findIndex(el=>el.getAttribute('aria-current')==='true')
      const target=JSON.stringify([rows[selected]?.id,q])
      if(state.target!==target){
        state.target=target
        const node=[...document.querySelectorAll('.lc-hit')].at(-1)
        if(node)node.scrollIntoView({block:'center'})
      }
      bar.querySelector('small').textContent=items.length&&!count?'No matches. Clear search or turn off Unread.':''
    }
    field.oninput=filter
    button.onclick=()=>{state.unread=!state.unread;filter()}
    filter()
  }
  function dialog(title){
    const d=document.createElement('dialog')
    d.className='lc-file'
    if(document.querySelector('#chat-list'))d.classList.add('lc-merchant-file')
    d.innerHTML='<button aria-label="Close" type="button">Close</button><h2>'+title+'</h2><div></div><p role="status"></p>'
    document.body.append(d)
    d.querySelector('button').onclick=()=>d.close()
    d.onclose=()=>d.remove()
    d.showModal()
    return d
  }
  const label=mime=>mime==='application/pdf'?'PDF document':mime==='audio/webm'?'Voice note':'Photo'
  function preview(d,blob){
    const box=d.querySelector('div')
    const url=URL.createObjectURL(blob)
    d.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true})
    box.innerHTML=blob.type==='application/pdf'?'<a download="document.pdf" href="'+url+'">'+room.icon('pdf')+' Download PDF</a>':
      blob.type==='audio/webm'?'<audio controls src="'+url+'"></audio>':'<img alt="Shared photo" src="'+url+'">'
    if(d.classList.contains('lc-merchant-file')){
      const type=blob.type==='application/pdf'?'pdf':blob.type==='audio/webm'?'voice':'photo'
      d.querySelector('h2').innerHTML=room.icon(type)+' '+(box.querySelector('[download]')?'PDF document':type==='voice'?'Voice note':'Photo preview')
      box.classList.add('lc-preview')
    }
    const photo=box.querySelector('img')
    if(photo){
      photo.onload=()=>{photo.style.width=Math.min(360,photo.naturalWidth*2)+'px'}
      photo.onerror=()=>photo.replaceWith(document.createTextNode('Photo unavailable.'))
    }
    box.insertAdjacentHTML('beforeend','<small>'+label(blob.type)+' · '+Math.ceil(blob.size/1024)+' KB</small>')
  }
  const transfers=new Set()
  room.extras=({id,thread,messages,fetchFile,sendFile})=>{
    const pane=document.querySelector('.lc-pane')
    const form=pane?.querySelector('.lc-compose')
    if(!form)return
    const input=form.querySelector('input')
    const strip=document.createElement('div')
    strip.className='lc-replying'
    ;(form.closest('.lc-dock')||form).before(strip)
    function showQuote(m){
      strip.innerHTML=m?'<span>Replying to · '+esc(m.text)+'</span><button type="button">Cancel</button>':''
      if(m)strip.querySelector('button').onclick=()=>{quotes.delete(id);showQuote();input.focus()}
    }
    showQuote(quotes.get(id))
    pane.querySelectorAll('.lc-msg').forEach((el,i)=>{
      const m=messages[i]
      if(!m)return
      const reply=el.querySelector('[data-reply]')
      if(reply)reply.onclick=()=>{
        const ref={key:keyOf(m),from:from(m),text:m.text}
        quotes.set(id,ref)
        showQuote(ref)
        input.focus()
      }
      const file=el.querySelector('[data-file]')
      if(file)file.onclick=async()=>{
        const d=dialog(label(m.file.mime))
        const status=d.querySelector('p')
        status.textContent='Loading…'
        try{
          const result=await fetchFile({op:'file',thread,id:m.file.id})
          if(!d.open)return
          const bytes=Uint8Array.from(atob(result.data),c=>c.charCodeAt(0))
          status.textContent=''
          preview(d,new Blob([bytes],{type:m.file.mime}))
        }catch{status.textContent='Could not load. Reconnect and open it again.'}
      }
    })
    const cache='lm-media:'+id
    const queued=sessionStorage.getItem(cache)
    if(queued){
      const key=JSON.parse(queued).key
      if(messages.some(m=>(m.mine||m.from==='shop'&&m.mine===undefined)&&keyOf(m)===key&&m.file)){
        sessionStorage.removeItem(cache)
      }
    }
    const attach=document.createElement('button')
    attach.type='button'
    attach.className='lc-attach'
    attach.dataset.owner=id
    pane.querySelector('.lc-tools').prepend(attach)
    function refresh(){
      const button=[...document.querySelectorAll('.lc-attach')].find(b=>b.dataset.owner===id)||attach
      button.disabled=transfers.has(id)
      const label=sessionStorage.getItem(cache)?'Retry file':'Attach'
      button.title=label
      button.setAttribute('aria-label',label)
      button.innerHTML=room.icon('clip')+(button.closest('.lc-dock')&&label==='Attach'?'':' '+label)
      button.classList.toggle('lc-retry-file',label==='Retry file')
    }
    refresh()
    attach.onclick=()=>{
      const d=dialog('Attach')
      const box=d.querySelector('div'),status=d.querySelector('p')
      const pending=JSON.parse(sessionStorage.getItem(cache)||'null')
      const show=(blob,saved)=>{
        if(!d.open)return
        if(blob.size>1048576||!blob.size){status.textContent='Choose a file up to 1 MB.';return}
        preview(d,blob)
        status.textContent='Use practice files only. Keep contact and payment details private.'
        const send=document.createElement('button')
        send.className='lc-upload'
        send.textContent=saved?'Retry send':'Send '+label(blob.type).toLowerCase()
        box.append(send)
        const discard=document.createElement('button')
        discard.textContent='Discard'
        box.append(discard)
        discard.onclick=()=>{sessionStorage.removeItem(cache);refresh();d.close()}
        send.onclick=async()=>{
          if(transfers.has(id)||!d.open)return
          transfers.add(id)
          refresh()
          send.disabled=discard.disabled=true
          status.textContent='Sending…'
          try{
            if(!saved){
              const data=await new Promise((resolve,reject)=>{
                const reader=new FileReader()
                reader.onload=()=>resolve(reader.result.split(',')[1])
                reader.onerror=reject
                reader.readAsDataURL(blob)
              })
              saved={key:crypto.randomUUID(),text:label(blob.type),file:{mime:blob.type,data},reply:quotes.get(id)}
            }
            sessionStorage.setItem(cache,JSON.stringify(saved))
            if(!navigator.onLine)throw Error()
            await sendFile(saved)
            sessionStorage.removeItem(cache)
            if(quotes.get(id)?.key===saved.reply?.key)quotes.delete(id)
            showQuote(quotes.get(id))
            d.close()
          }catch(e){
            status.textContent=e.name==='QuotaExceededError'?'Storage full. Try a smaller file.':
              e.message==='422'?'Unsupported file. Discard and choose another.':'Send unconfirmed. Reconnect and retry safely.'
            send.textContent='Retry send'
          }finally{
            transfers.delete(id)
            send.disabled=discard.disabled=false
            refresh()
          }
        }
      }
      if(pending){
        show(new Blob([Uint8Array.from(atob(pending.file.data),c=>c.charCodeAt(0))],{type:pending.file.mime}),pending)
        return
      }
      box.innerHTML='<label>Choose photo or PDF<input type="file" accept="image/jpeg,image/png,application/pdf"></label><button type="button" class="lc-record">Record voice note</button>'
      status.textContent='JPG, PNG or PDF up to 1 MB · Voice up to 30 seconds'
      const picker=box.querySelector('input'),record=box.querySelector('button')
      picker.onchange=()=>{
        const file=picker.files[0]
        if(!file)return
        if(!['image/jpeg','image/png','application/pdf'].includes(file.type)){
          status.textContent='Choose a JPG, PNG or PDF.'
          return
        }
        show(file)
      }
      record.onclick=async()=>{
        let stream,timer,rec
        const release=()=>{clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop())}
        const stop=()=>{if(rec?.state==='recording')rec.stop();release()}
        d.addEventListener('close',()=>{stop();window.removeEventListener('pagehide',stop)},{once:true})
        window.addEventListener('pagehide',stop,{once:true})
        record.disabled=picker.disabled=true
        try{
          if(!MediaRecorder.isTypeSupported('audio/webm'))throw Error()
          stream=await navigator.mediaDevices.getUserMedia({audio:true})
          if(!d.open)return release()
          rec=new MediaRecorder(stream,{mimeType:'audio/webm',audioBitsPerSecond:48000})
          const chunks=[]
          rec.ondataavailable=e=>chunks.push(e.data)
          rec.onstop=()=>{release();window.removeEventListener('pagehide',stop);show(new Blob(chunks,{type:'audio/webm'}))}
          rec.start()
          status.textContent='Recording · Stops after 30 seconds'
          record.textContent='Stop and review'
          record.disabled=false
          record.onclick=stop
          timer=setTimeout(stop,30000)
        }catch{
          release()
          status.textContent='Recording unavailable. Check microphone access or choose a file.'
          record.disabled=picker.disabled=false
        }
      }
    }
  }
})()
