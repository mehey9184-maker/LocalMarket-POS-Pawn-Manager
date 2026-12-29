'use strict'
// Authenticated loopback dashboard only. Keep each tab's cache with its own session.
const localStorage=window.sessionStorage
const localAccess=(()=>{
  const main=document.querySelector('#app'),bar=document.querySelector('.review')
  const tokenKey='lm-owner-session'
  const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const currency=c=>'R '+(c/100).toFixed(2)
  const roles=['Owner','Manager','Senior cashier','Cashier']
  let user
  function clear(){
    sessionStorage.clear()
    main.replaceChildren()
    history.replaceState(null,'','/business/')
    location.reload()
  }
  async function request(path,options={}){
    const token=sessionStorage.getItem(tokenKey)
    const res=await fetch(path,{...options,headers:{...options.headers,...(token?{Authorization:'Bearer '+token}:{})}})
    if(res.status===401&&token)clear()
    return res
  }
  async function api(path,body){
    const response=await request('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
    if(!response.ok)throw Error(({401:'Check your shop and sign-in details.',403:'This action is restricted.',409:'Details changed or already in use. Refresh and check.',410:'Code invalid or expired. Try again or start over after a minute.',422:'Check the fields and try again.',429:'Too many attempts. Wait a minute and retry.'})[response.status]||'Check the local connection.')
    return response.json()
  }
  async function signOut(){
    try{await api('logout',{})}catch{ /* Always clear the local screen. */ }finally{clear()}
  }
  const pin='<label>Six-digit PIN<input type="password" name="pin" autocomplete="off" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" required></label>'
  async function login(){
    const {active,names}=await api('login',{op:'shops'})
    main.innerHTML='<section class="access-login"><div class="panel"><img src="/brand/localmarket-mark.svg" alt=""><h1>LocalMarket Business</h1><p>Local practice · Use fictional details</p>'+
      '<label>Choose your shop<select id="login-kind">'+Object.entries(shops).map(([k,s])=>'<option value="'+k+'">'+esc(names[k]||s.name)+' · '+esc(s.title)+'</option>').join('')+'</select></label>'+
      '<div id="login-modes"></div><form></form></div></section>'
    const select=main.querySelector('select'),form=main.querySelector('form'),modes=main.querySelector('#login-modes')
    if(Object.hasOwn(shops,location.hash.slice(1)))select.value=location.hash.slice(1)
    const inbox='http://127.0.0.1:'+(location.port==='4792'?'4793':'4803')+'/'
    function draw(step='owner',email='',notice=''){
      const setup=!active.includes(select.value),staff=step==='pin',recover=step==='recover'
      const challenge=step==='verify'||step==='reset'
      const titles={verify:'Verify your email',recover:'Forgot password?',reset:'Choose a new password'}
      const actions={verify:'Verify email',recover:'Get reset code',reset:'Save new password',pin:'Sign in',owner:setup?'Create local owner':'Sign in'}
      modes.innerHTML=titles[step]?'<h2>'+titles[step]+'</h2>':setup?'<h2>Set up the first owner</h2>':
        ['Owner','Staff'].map((r,i)=>'<button aria-pressed="'+(staff===!!i)+'">'+r+'</button>').join('')
      modes.querySelectorAll('button').forEach((btn,i)=>btn.onclick=()=>draw(i?'pin':'owner'))
      const password='<label>'+(step==='reset'?'New password':'Password')+'<input name="secret" type="password" autocomplete="'+(setup||step==='reset'?'new':'current')+'-password" minlength="12" maxlength="128" required></label>'+
        (setup||step==='reset'?'<small>Use at least 12 characters.</small>':'')
      const address='<label>Owner email<input name="login" type="email" autocomplete="username" maxlength="100" required></label>'
      const check='<p>'+(step==='reset'?'If the email matches this shop, a code is in the test inbox.':'Find your code in the test inbox.')+' It expires in 10 minutes.</p>'+
        '<a target="_blank" rel="noopener noreferrer" href="'+inbox+'">Open test inbox ↗</a>'+
        '<label>8-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" required></label>'
      form.innerHTML=(notice?'<p role="status">'+notice+'</p>':'')+
        (staff?'<label>Staff code<input name="login" autocomplete="username" required></label>'+pin:
          challenge?check+(step==='reset'?password:''):address+(recover?'':password))+
        '<div role="alert"></div><button class="primary">'+actions[step]+'</button>'+
        (titles[step]?'<button type="button">Back to sign in</button>':!setup&&!staff?'<button type="button">Forgot password?</button>':'')
      if(!challenge&&!staff)form.elements.login.value=email
      const back=form.querySelector('[type=button]')
      if(back)back.onclick=()=>draw(titles[step]?'owner':'recover',form.elements.login?.value||email)
      form.onsubmit=async e=>{
        e.preventDefault()
        const data=Object.fromEntries(new FormData(form)),login=data.login||email
        form.inert=select.disabled=modes.inert=true
        try{
          const result=await api('login',{kind:select.value,op:setup&&step==='owner'?'create':step,login,secret:data.pin||data.secret,code:data.code,deviceId:browserId()})
          if(result.verify){
            if(setup)active.push(select.value)
            return draw('verify',login)
          }
          if(recover)return draw('reset',login)
          if(challenge)return draw('owner',login,step==='verify'?'Email verified. Sign in to continue.':'Password saved. Sign in again.')
          sessionStorage.clear()
          sessionStorage.setItem(tokenKey,result.token)
          history.replaceState(null,'','#'+select.value)
          location.reload()
        }catch(err){
          form.querySelector('[role=alert]').textContent=err.message
          if(challenge)form.elements.code.value=''
          else if(!recover)form.querySelector('[type=password]').value=''
        }finally{form.inert=select.disabled=modes.inert=false}
      }
    }
    select.onchange=()=>draw()
    draw()
  }
  function editor(title){
    const d=document.createElement('dialog')
    d.className='access-editor'
    d.innerHTML='<button class="dismiss">Close</button><h2>'+title+'</h2><div class="editor-body"></div><div role="alert"></div>'
    d.querySelector('button').onclick=()=>d.close()
    d.onclose=()=>d.remove()
    document.body.append(d);d.showModal()
    return d
  }
  function browserId(){
    try{
      const key='lm-browser-id'
      if(!window.localStorage.getItem(key))window.localStorage.setItem(key,crypto.randomUUID())
      return window.localStorage.getItem(key)
    }catch{return ''}
  }
  function warning(show){
    const button=document.querySelector('#my-devices')
    button.classList.toggle('attention',show)
    button.textContent=show?'Check logins':'Devices'
  }
  async function devices(member){
    const d=editor(member?'Staff devices':'My devices'),panel=d.querySelector('.editor-body')
    const when=time=>new Date(time).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Africa/Johannesburg'})
    const icon='<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/></svg>'
    async function draw(op='list',extra={}){
      panel.inert=true
      d.querySelector('[role=alert]').textContent=''
      try{
        const {active,history}=await api('devices',{op,target:member?.code,...extra})
        const alerts=history.filter(x=>x.warning&&!x.reviewed)
        if(!member)warning(!!alerts.length)
        const other=active.filter(x=>!x.current)
        panel.innerHTML='<small>'+esc(member?member.name+' · '+member.code:user.title)+' · '+esc(user.shopName||shops[user.kind].name)+' · SA time</small>'+
          (alerts.length?'<section class="device-warning" role="status"><b>Check these logins</b>'+
            [...new Set(alerts.map(x=>x.warning))].map(reason=>{
              const a=alerts.find(x=>x.warning===reason)
              return '<p>'+reason+' · '+esc(a.device)+'<br>'+when(a.at)+'</p>'
            }).join('')+
            '<p>Don’t recognise this? Sign out other sessions and '+(member?'reset their PIN.':user.role?'ask for a PIN reset.':'reset your password.')+'</p>'+
            (member?'':'<button data-review>Mark as reviewed</button>')+'</section>':'')+
          '<h3>Active sessions ('+active.length+')</h3>'+
          active.map(a=>'<div class="device-row">'+icon+'<div><b>'+esc(a.device)+'</b>'+
            '<small>Signed in '+when(a.start)+'<br>Last seen '+when(a.last)+'</small></div>'+
            (a.current?'<strong>This one</strong>':'<button data-end="'+a.id+'">Sign out</button>')+'</div>').join('')+
          (other.length>1?'<button class="device-all">'+(member?'Sign out all staff sessions':'Sign out all other sessions')+'</button>':'')+
          '<details class="device-log"><summary>Login history ('+history.length+')</summary>'+
          history.map(x=>'<div class="device-row"><div><b>'+esc(x.device)+'</b><small>'+when(x.at)+(x.warning?' · '+x.warning:'')+'</small></div><strong class="'+(x.success?'':'failed')+'">'+(x.success?'Signed in':'Failed')+'</strong></div>').join('')+'</details>'+
          '<small>Each sign-in creates a session. Browser names are estimates. Last seen includes automatic checks.</small><button data-refresh>Refresh</button>'
        panel.onclick=e=>{
          const b=e.target.closest('button')
          if(!b)return
          if(b.hasAttribute('data-review'))return draw('review',{through:history[0].id})
          if(b.hasAttribute('data-refresh'))return draw()
          const all=b.matches('.device-all')
          const name=all?(member?'all sessions for '+member.name:'all your other sessions'):active.find(a=>a.id===b.dataset.end).device
          if(confirm('Sign out '+name+'?'))draw(all?'others':'end',{id:b.dataset.end})
        }
      }catch(err){d.querySelector('[role=alert]').textContent=err.message}
      finally{panel.inert=false}
    }
    await draw()
  }
  async function team(){
    const d=editor('Staff accounts'),panel=d.querySelector('.editor-body')
    async function draw(){
      try{
        const members=await api('staff',{op:'list'})
        const current=await api('session')
        panel.innerHTML='<p>Local accounts · '+esc(current.shopName||shops[user.kind].name)+'</p>'+
          members.map((a,i)=>'<div class="access-member"><b>'+esc(a.name)+'</b><small>'+roles[a.role]+' · '+esc(a.code)+(a.enabled?'':' · Disabled')+'</small>'+
            '<button data-reset="'+i+'">'+(a.enabled?'Reset PIN':'Set PIN & enable')+'</button> '+(!user.role?'<button data-devices="'+i+'">Devices</button> ':'')+(a.enabled?'<button data-disable="'+i+'">Disable</button>':'')+'</div>').join('')+
          '<details '+(!members.length?'open':'')+'><summary>Add staff</summary><form><label>Name<input name="name" maxlength="48" required></label>'+
          '<label>Staff code<input name="code" pattern="[A-Za-z0-9_\\-]{2,24}" placeholder="e.g. till01" required></label>'+
          '<label>Role<select name="role">'+[3,2,1].filter(r=>r>user.role).map(r=>'<option value="'+r+'">'+roles[r]+'</option>').join('')+'</select></label>'+
          pin+'<button class="primary">Create staff account</button></form></details>'
        panel.querySelector('form').onsubmit=e=>{
          e.preventDefault()
          const data=Object.fromEntries(new FormData(e.target))
          submit({...data,op:'add',role:Number(data.role)})
        }
        panel.querySelectorAll('[data-devices]').forEach(b=>b.onclick=()=>devices(members[b.dataset.devices]))
        panel.querySelectorAll('[data-disable]').forEach(b=>b.onclick=()=>{
          const a=members[b.dataset.disable]
          if(confirm('Disable '+a.name+' and end their sessions?'))submit({op:'disable',code:a.code})
        })
        panel.querySelectorAll('[data-reset]').forEach(b=>b.onclick=()=>{
          const a=members[b.dataset.reset]
          panel.innerHTML='<form><b>'+esc(a.name)+'</b>'+pin+'<button class="primary">Save new PIN & enable</button></form>'
          panel.querySelector('form').onsubmit=e=>{e.preventDefault();submit({op:'reset',code:a.code,pin:e.target.elements.pin.value})}
        })
      }catch(err){d.querySelector('[role=alert]').textContent=err.message}
    }
    async function submit(data){
      panel.inert=true
      d.querySelector('[role=alert]').textContent=''
      try{await api('staff',data);await draw()}
      catch(err){d.querySelector('[role=alert]').textContent=err.message}
      finally{panel.inert=false}
    }
    await draw()
  }
  async function counter(){
    const data=await api('counter'),can=k=>data.user.rights.includes(k)
    const controls=(key,text)=>'<button data-act="'+key+'">'+text+'</button>'
    main.innerHTML='<section class="counter"><header><div><small>'+esc(data.user.title)+' · '+esc(data.user.name)+'</small><h1>'+esc(data.name||shops[user.kind].name)+'</h1></div>'+
      controls('refresh','Refresh')+'</header><div class="counter-tools">'+(can('staff')?controls('team','Staff accounts'):'')+
      (data.report?'<b>'+data.report.orders+' completed · '+currency(data.report.goods)+' gross</b>':'')+'</div>'+
      (data.orders.length?'<h2>Ready for handover</h2>'+data.orders.map((o,i)=>'<div class="panel">'+esc(o.id)+' · '+esc(o.method)+'<small>'+esc(o.items.join(', '))+'</small>'+controls('handover:'+i,'Confirm handover')+'</div>').join(''):'')+
      (data.cases.length?'<h2>Refund review</h2>'+data.cases.map((c,i)=>'<div class="panel">'+esc(c.title)+' · '+esc(c.id)+'<p>'+esc(c.message)+'</p>'+controls('refund:'+i,'Review refund')+'</div>').join(''):'')+
      '<h2>Products</h2><input id="find-item" type="search" placeholder="Search items or SKU" aria-label="Search items or SKU">'+
      data.products.map((p,i)=>'<article class="panel"><img src="/business/images/p'+Number(p.image)+'.webp" alt=""><div><b>'+esc(p.name)+'</b><small>'+esc(p.id)+' · '+esc(p.variant)+'</small>'+
        '<p>'+currency(Math.round(p.price*100))+' · '+p.available+' available</p></div>'+
        (can('inventory')?controls('receive:'+i,'Receive'):'')+(can('pricing')?controls('price:'+i,'Edit price'):'')+'</article>').join('')+'</section>'
    main.querySelector('#find-item').oninput=e=>main.querySelectorAll('article').forEach(a=>a.hidden=!a.textContent.toLowerCase().includes(e.target.value.toLowerCase()))
    main.onclick=async e=>{
      const btn=e.target.closest('button')
      if(!btn)return
      const [op,i]=btn.dataset.act.split(':')
      try{
        if(op==='team')return team()
        if(op==='refresh')return await counter()
        if(op==='handover'){
          const o=data.orders[i]
          if(!confirm('Confirm '+o.method+' handover for '+o.id+'?'))return
          await api('orders',{kind:user.kind,id:o.id,from:'Ready',revision:o.revision,action:'advance'})
          return await counter()
        }
        const refund=op==='refund',item=refund?data.cases[i]:data.products[i]
        const d=editor(refund?'Simulated refund':op==='price'?'New price':'Receive stock')
        const box=d.querySelector('.editor-body')
        box.innerHTML='<b>'+esc(item.name||item.id)+'</b><form><label>'+(refund?'Additional refund · up to '+currency(item.remaining):op==='price'?'Price in rand':'Quantity')+
          '<input name="value" required type="number" min="'+(refund?'0.01':'1')+'" step="'+(op==='receive'?1:0.01)+'" max="'+(refund?item.remaining/100:9999)+'"></label><button class="primary">Confirm</button></form>'
        box.querySelector('form').onsubmit=async ev=>{
          ev.preventDefault()
          const value=Math.round(Number(ev.target.elements.value.value)*(op==='receive'?1:100))
          box.inert=true
          try{
            if(refund){
              if(!confirm('Approve an additional '+currency(value)+'? Simulation only.'))return
              await api('orders',{kind:user.kind,id:item.id,caseId:item.caseId,action:'support',task:'approve',revision:item.revision,previous:item.previous,target:item.previous+value})
            }else await api('item',{id:item.id,op,value,version:data.version})
            d.close();await counter()
          }catch(err){d.querySelector('[role=alert]').textContent=err.message}
          finally{box.inert=false}
        }
      }catch(err){alert(err.message)}
    }
  }
  async function boot(){
    bar.innerHTML='<b>LOCAL PRACTICE</b>'
    if(!sessionStorage.getItem(tokenKey))return login()
    user=await api('session')
    bar.innerHTML='<b>LOCAL · '+esc(user.title)+'</b><button id="my-devices"></button><button id="end-session">Sign out</button>'
    document.querySelector('#end-session').onclick=signOut
    document.querySelector('#my-devices').onclick=()=>devices()
    warning(user.warning)
    history.replaceState(null,'','#'+user.kind)
    window.addEventListener('hashchange',()=>{if(location.hash!=='#'+user.kind)clear()},true)
    window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
    setInterval(async()=>{
      try{
        const next=await api('session')
        warning(next.warning)
        if(JSON.stringify(next.rights)!==JSON.stringify(user.rights))location.reload()
      }catch{}
    },10000)
    if(user.role)return counter()
    for(const file of ['room','connected','inbox','chat','settings','business']){
      await new Promise((resolve,reject)=>{
        const script=document.createElement('script')
        script.src='/business/'+file+'.js'
        script.onload=resolve;script.onerror=reject
        document.head.append(script)
      })
    }
  }
  boot().catch(()=>{main.textContent='Local session unavailable. Reload to retry.'})
  return {request,team,devices,signOut,get kind(){return user?.kind}}
})()

window.localAccessRequest=localAccess.request
