// Loaded only by the loopback rehearsal server. PostgreSQL owns each shop snapshot.
window.sharedShop=(()=>{
  let busy=false,ready=false
  function lock(value){
    busy=value
    app.inert=value
    app.setAttribute('aria-busy',String(value))
  }
  async function refresh(){
    if(busy || document.querySelector('.modal'))return
    lock(true)
    try{
      const response=await fetch('/api/shops',{signal:AbortSignal.timeout(4000)})
      if(!response.ok)throw Error()
      const rows=await response.json()
      if(!rows.length)throw Error()
      for(const row of rows){
        if(ready && JSON.parse(localStorage.getItem(storageKey(row.kind)))?.dbVersion===row.version)continue
        localStorage.setItem(storageKey(row.kind),JSON.stringify({...row.shop,dbVersion:row.version}))
      }
      const first=!ready
      ready=true
      lock(false)
      if(first)select(location.hash.slice(1))
      else if(type && localStorage.getItem(storageKey(type))!==snapshot){
        const view=page
        select(type)
        if(state && view!==page)go(view)
      }
    }catch{
      ready=false
      app.innerHTML=panel('Local catalogue unavailable','Reconnecting to the local database…')
    }finally{lock(false)}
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
    lock(true)
    fetch('/api/shops/'+kind,{method:'PUT',headers:{'Content-Type':'application/json'},body,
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
  return {write,start(){
    refresh()
    window.addEventListener('online',refresh)
    window.addEventListener('focus',refresh)
    setInterval(()=>{if(!ready)refresh()},3000)
  }}
})()
