// Loaded only by the loopback rehearsal server. PostgreSQL owns each shop snapshot.
window.sharedShop=(()=>{
  let busy=false,ready=false
  function lock(value){
    busy=value
    app.inert=value
    app.setAttribute('aria-busy',String(value))
  }
  let polling=false,revision=0
  async function refresh(background=false){
    background=background===true && ready
    if(background && polling)return
    if(busy || document.querySelector('.modal,dialog[open]'))return
    const start=revision
    if(background)polling=true
    else {revision++;lock(true)}
    try{
      const response=await (window.localAccessRequest||fetch)('/api/shops',{signal:AbortSignal.timeout(4000)})
      if(!response.ok)throw Error()
      const rows=await response.json()
      if(!rows.length)throw Error()
      if(background && (busy || revision!==start || document.querySelector('.modal,dialog[open]')))return
      for(const row of rows){
        if(ready && JSON.parse(localStorage.getItem(storageKey(row.kind)))?.dbVersion===row.version)continue
        localStorage.setItem(storageKey(row.kind),JSON.stringify({...row.shop,dbVersion:row.version}))
      }
      const first=!ready
      ready=true
      if(!background)lock(false)
      if(first)select(location.hash.slice(1))
      else if(type && localStorage.getItem(storageKey(type))!==snapshot){
        const view=page,stockTab=inventoryView,search=query
        const field=document.activeElement?.id==='filter'?document.activeElement:null
        const selected=supportOrder || (view==='support'?document.querySelector('#support-order')?.value:'')
        select(type)
        if(view==='support')supportOrder=selected
        if(state && view!==page)go(view,stockTab,search)
        if(field&&$('#filter')){
          $('#filter').focus({preventScroll:true})
          $('#filter').setSelectionRange(field.selectionStart,field.selectionEnd)
        }
      }
    }catch{
      if(background)return
      ready=false
      app.innerHTML=panel('Local catalogue unavailable','Reconnecting to the local database…')
    }finally{if(background)polling=false;else lock(false)}
  }
  function write(kind,data,previous){
    if(!ready || busy || !navigator.onLine){
      state=decode(previous,shop)
      render()
      toast('Reconnect and retry. No shop change was submitted.')
      return false
    }
    const {dbVersion,...payload}=data
    const version=JSON.parse(previous).dbVersion
    const body=JSON.stringify({version,shop:payload})
    revision++
    lock(true)
    ;(window.localAccessRequest||fetch)('/api/shops/'+kind,{method:'PUT',headers:{'Content-Type':'application/json'},body,
      signal:AbortSignal.timeout(6000)}).then(async response=>{
      if(!response.ok)throw Error(String(response.status))
      const result=await response.json()
      const saved=JSON.stringify({...payload,dbVersion:result.version})
      localStorage.setItem(storageKey(kind),saved)
      if(type===kind){
        snapshot=saved
        state=decode(saved,shop)
        render()
      }
      lock(false)
    }).catch(async err=>{
      lock(false)
      if(type===kind)snapshot=undefined
      await refresh()
      toast(err.message==='409'?'Shop changed. Check current stock before retrying.':
        'Save interrupted. Check the latest shop details before retrying.')
    })
    return true
  }
  async function advance(kind,o,action='advance'){
    if(busy||!ready||!navigator.onLine)return
    lock(true)
    let ok=false
    try{
      const r=await (window.localAccessRequest||fetch)('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({kind,id:o.id,from:o.status,action,revision:o.events.length}),signal:AbortSignal.timeout(5000)})
      ok=r.ok
    }catch{}finally{lock(false)}
    await refresh()
    if(!ok)toast('Check the latest order status before retrying.')
    const button=Array.from(app.querySelectorAll('[data-order]')).find(b=>b.dataset.order===o.id)
    if(button){
      button.disabled=true
      setTimeout(()=>{if(button.isConnected && navigator.onLine)button.disabled=false},600)
    }
  }
  async function review(o,fields,draftKey){
    if(busy||!ready||!navigator.onLine)return toast('Reconnect and check the current case.')
    const kind=type
    revision++
    lock(true)
    let saved
    try{
      const r=await (window.localAccessRequest||fetch)('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({kind,id:o.id,action:'support',...fields}),signal:AbortSignal.timeout(5000)})
      if(r.ok)saved=await r.json()
      if(saved&&draftKey&&kind===type)storeDraft(draftKey,null)
    }catch{}finally{lock(false)}
    await refresh()
    if(!saved)return toast('Check the case history before retrying. The request may have been saved.')
    if(type===kind&&page==='support'){
      const thread=Array.from(app.querySelectorAll('[data-case]')).find(el=>el.dataset.case===saved.caseId)
      if(thread)thread.querySelector('details').open=true
      toast('Case updated in the local demo.')
    }
  }
  return {write,advance,review,start(){
    refresh()
    window.addEventListener('online',refresh)
    window.addEventListener('focus',refresh)
    setInterval(()=>{if(!ready || (navigator.onLine && ['orders','stock','catalogue','overview','fulfilment','support','bargain','chat','reports'].includes(page)))refresh(true)},2500)
  }}
})()
