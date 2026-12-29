'use strict'
// Only fictional owner profiles. These presets do not grant API access.
const shopThemes={fashion:'Plum',electronics:'Ocean',general:'Teal',hardware:'Copper',furniture:'Forest'}
const shopRoles=[
  ['Owner','All shop settings, staff and financial decisions.'],
  ['Manager','Operations and cashier supervision. Cannot manage owners or managers.'],
  ['Senior cashier','Counter work and optional inventory access.'],
  ['Cashier','Sales and product search only.']
]
const shopRights=[
  ['sales','Sales and product search',3],
  ['inventory','Inventory',2],
  ['pricing','Change prices',1],
  ['refunds','Approve refunds',1],
  ['reports','Operational reports',1],
  ['staff','Manage cashier roles',1],
  ['admin','Branding, managers and security',0]
]
function validProfile(data){
  if(data.displayName!==undefined&&(typeof data.displayName!=='string'||!data.displayName.trim()||data.displayName.length>48))return false
  const profile=data.profile
  if(profile===undefined)return true
  if(!profile||typeof profile!=='object'||Array.isArray(profile))return false
  const clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/
  return Object.entries(profile).every(([k,v])=>{
    switch(k){
      case 'theme':return typeof v==='string'&&Object.hasOwn(shopThemes,v)
      case 'tagline':return typeof v==='string'&&v.length<=72
      case 'mark':return typeof v==='string'&&/^[A-Z0-9]{0,3}$/.test(v)
      case 'hours':return Array.isArray(v)&&v.length===7&&v.every(pair=>pair===null||
        Array.isArray(pair)&&pair.length===2&&pair.every(x=>typeof x==='string'&&clock.test(x))&&pair[0]<pair[1])
      case 'restricted':return Array.isArray(v)&&v.length<=6&&v.every(id=>shopRights.some(([key,,level])=>
        key!=='sales'&&((level>=1&&id==='1-'+key)||(level>=2&&id==='2-'+key))))
      case 'idle':return [0,1,5,15].includes(v)
      case 'confirmRefund':return typeof v==='boolean'
      default:return false
    }
  })
}
if(typeof module!=='undefined')module.exports={validProfile}

function shopTheme(){
  const key=state?.profile?.theme
  return Object.hasOwn(shopThemes,key)?shops[key]:shop
}
function todayHours(hours,now=Date.now()){
  if(!hours)return 'Hours not set'
  const sa=new Date(now+7200000),pair=hours[(sa.getUTCDay()+6)%7]
  if(!pair)return 'Closed today'
  const time=sa.toISOString().slice(11,16)
  return time<pair[0]?'Opens at '+pair[0]:time<pair[1]?'Open until '+pair[1]:'Closed for today'
}
function shopIdentity(name,profile){
  return '<div class="shop-identity"><span class="shop-mark">'+(esc(profile.mark||'')||glyph(type))+'</span>'+
    '<div><strong>'+esc(name)+'</strong><small>'+esc(profile.tagline||shop.title)+'</small></div></div>'
}
function settings(){
  const profile=state.profile||{},todo=tasks(state)
  const tile=(act,icon,title,caption)=>'<button class="pref-link" data-act="'+act+'"><span>'+glyph(icon)+'</span><div><b>'+title+
    '</b><small>'+caption+'</small></div>'+glyph('next')+'</button>'
  return '<div class="pref-grid"><div class="pref-stack"><section class="panel pref-brand">'+
    shopIdentity(displayName(state,shop),profile)+'<button class="primary" data-act="profile">'+glyph('settings')+' Edit profile & branding</button></section>'+
    '<section class="panel pref-menu">'+tile('hours','clock','Opening hours',todayHours(profile.hours)+' · SA time')+
    (typeof localAccess!=='undefined'?tile('accounts','team','Staff accounts','Add staff, reset PINs or disable access'):'')+
    tile('roles','team','Staff permissions',typeof localAccess!=='undefined'?'Manage access by role':profile.restricted?.length?'Custom role preview':'Preview access by role')+
    tile('privacy','shield','Security & privacy',profile.idle?'Screen hides after '+profile.idle+' min':'Screen privacy and refunds')+
    '</section><button class="pref-hide" data-act="screen">'+glyph('hide')+' Hide screen now</button></div>'+
    '<div class="pref-stack"><section class="panel pref-tasks"><h2>Pending work</h2>'+todo.map(([route,label,count])=>
      '<div class="row"><span>'+label+'</span><button data-page="'+route+'">'+count+' · Open '+glyph('next')+'</button></div>').join('')+'</section>'+
    '<details class="panel pref-reset"><summary>Demo controls</summary><p>Reset clears this fictional shop’s saved activity and settings.</p>'+
    '<button data-act="reset">Reset fictional shop</button></details></div></div>'
}
function profileEditor(action){
  const profile=state.profile||{},name=displayName(state,shop)
  const titles={profile:'Business profile',hours:'Opening hours',roles:'Staff permissions',privacy:'Security & privacy'}
  const initial=action==='profile'?[{name:'displayName',label:'Shop name',value:name}]:[]
  let collect
  modal(titles[action],initial,data=>{
    if(!navigator.onLine){error.textContent='Reconnect to save. Your edits are still here.';return false}
    const patch=collect(data)
    if(!patch)return false
    const next={...profile,...patch},display=action==='profile'?data.displayName.trim():name
    if(!validProfile({profile:next,displayName:display})){
      error.textContent='Check the shop name and details before saving.';return false
    }
    if(action==='profile')state.displayName=display
    state.profile=next
  })
  const form=$('#demoform'),panel=form.closest('.panel'),grid=form.querySelector('.formgrid')
  panel.classList.add('pref-editor')
  panel.style.setProperty('--accent',shopTheme().color)
  panel.style.setProperty('--soft',shopTheme().soft)
  panel.setAttribute('aria-label',titles[action])
  const error=document.createElement('div')
  error.setAttribute('role','alert')
  grid.after(error)
  form.querySelector('[type=submit]').textContent=action==='roles'&&typeof localAccess==='undefined'?'Save preview':'Save changes'
  form.onkeydown=e=>{if(e.key==='Escape')$('#cancel').click()}
  if(action==='profile'){
    form.elements.displayName.maxLength=48
    grid.insertAdjacentHTML('beforeend','<label>Tagline <small>Optional</small><input name="tagline" maxlength="72" value="'+esc(profile.tagline||'')+'"></label>'+
      '<label>Logo initials <small>Up to 3 letters or numbers</small><input name="mark" maxlength="3" pattern="[a-zA-Z0-9]{0,3}" value="'+esc(profile.mark||'')+'"></label>'+
      '<fieldset class="pref-themes"><legend>Shop colour</legend>'+Object.entries(shopThemes).map(([k,title])=>
        '<label style="--swatch:'+shops[k].color+'"><input type="radio" name="theme" value="'+k+'" '+((profile.theme||type)===k?'checked':'')+' aria-label="'+title+'"><span>'+glyph('check')+'</span></label>').join('')+'</fieldset>')
    const preview=document.createElement('div')
    grid.before(preview)
    collect=d=>({tagline:d.tagline.trim(),mark:d.mark.toUpperCase(),theme:d.theme})
    form.oninput=()=>{
      const d=Object.fromEntries(new FormData(form)),theme=shops[d.theme]
      preview.style.setProperty('--accent',theme.color)
      preview.style.setProperty('--soft',theme.soft)
      preview.innerHTML=shopIdentity(d.displayName.trim()||shop.name,collect(d))
    }
    form.oninput()
  }
  if(action==='hours'){
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
    const rows=profile.hours||days.map((_,i)=>i<5?['09:00','17:00']:null)
    grid.innerHTML='<small>South African time · '+(typeof localAccess==='undefined'?'For display only. Checkout stays unchanged.':'New orders pause outside these hours. Existing holds stay valid.')+'</small>'+
      '<button type="button" class="pref-copy">Copy Monday to weekdays</button>'+days.map((day,i)=>
      '<div class="pref-day"><label><input type="checkbox" '+(rows[i]?'checked':'')+'> '+day+'</label>'+
      ['opens','closes'].map((label,j)=>'<input aria-label="'+day+' '+label+'" type="time" required value="'+(rows[i]?.[j]||['09:00','17:00'][j])+'">').join('')+
      '<small>Closed</small></div>').join('')
    const fields=[...grid.querySelectorAll('.pref-day')].map(row=>[...row.querySelectorAll('input')])
    const sync=()=>fields.forEach(([on,start,end])=>{
      start.disabled=end.disabled=!on.checked
      start.hidden=end.hidden=!on.checked
      end.nextElementSibling.hidden=on.checked
      end.setCustomValidity(on.checked&&start.value>=end.value?'Closing time must be later on the same day.':'')
    })
    grid.oninput=sync
    grid.querySelector('button').onclick=()=>{
      for(const [on,start,end] of fields.slice(1,5)){
        on.checked=fields[0][0].checked;start.value=fields[0][1].value;end.value=fields[0][2].value
      }
      sync()
    }
    sync()
    collect=()=>({hours:fields.map(([on,start,end])=>on.checked?[start.value,end.value]:null)})
  }
  if(action==='roles'){
    grid.innerHTML=(typeof localAccess==='undefined'?'<small>Role preview only. Changes do not create accounts or enforce access.</small>':'<small>Applies to all local staff with this role in this shop.</small>')+
      '<label>Role<select name="role">'+shopRoles.map(([title],i)=>'<option value="'+i+'" '+(i===1?'selected':'')+'>'+title+'</option>').join('')+
      '</select></label><p></p><div class="pref-rights"></div>'
    const restricted=new Set(profile.restricted||[])
    const show=()=>{
      const level=Number(form.elements.role.value)
      grid.querySelector('p').textContent=shopRoles[level][1]
      grid.querySelector('.pref-rights').innerHTML=shopRights.map(([key,title,max])=>{
        const id=level+'-'+key,can=level<=max
        const control=level>0&&can&&key!=='sales'?'<input type="checkbox" value="'+id+'" '+(!restricted.has(id)?'checked':'')+'>':
          '<small>'+glyph(can?'check':'shield')+(can?' Included':' Restricted')+'</small>'
        return '<label><span>'+title+'</span>'+control+'</label>'
      }).join('')
    }
    form.elements.role.onchange=show
    grid.onchange=e=>{
      const el=e.target
      if(el.type==='checkbox')el.checked?restricted.delete(el.value):restricted.add(el.value)
    }
    show()
    collect=()=>({restricted:[...restricted]})
  }
  if(action==='privacy'){
    grid.innerHTML='<label>Hide this screen after inactivity<select name="idle">'+[0,1,5,15].map(n=>
      '<option value="'+n+'" '+((profile.idle||0)===n?'selected':'')+'>'+(n?n+' minute'+(n===1?'':'s'):'Off')+'</option>').join('')+
      '</select></label><small>Anyone can resume this local demo. Hiding the screen is not a sign-in lock.</small>'+
      '<label class="pref-confirm"><input type="checkbox" name="confirmRefund" '+(profile.confirmRefund?'checked':'')+'>'+
      '<span>Ask again before approving a simulated refund</span></label>'+
      '<small>This adds a final amount check in the merchant dashboard.</small>'
    collect=d=>({idle:Number(d.idle),confirmRefund:!!d.confirmRefund})
  }
  grid.querySelector('input:not(:disabled),select')?.focus()
}
function hideShopScreen(){
  if(!state||document.querySelector('.shop-curtain'))return
  const dialog=document.createElement('dialog')
  dialog.className='shop-curtain'
  dialog.setAttribute('aria-label','Screen hidden')
  dialog.innerHTML='<div>'+glyph('hide')+'<h2>Screen hidden</h2><p>Local demo · Anyone can resume</p><button class="primary">Resume</button></div>'
  document.body.append(dialog)
  dialog.querySelector('button').onclick=()=>dialog.close()
  dialog.onclose=()=>{dialog.remove();lastShopActivity=Date.now()}
  dialog.showModal()
}
let lastShopActivity=Date.now()
if(typeof window!=='undefined'){
  for(const event of ['pointerdown','pointermove','keydown','wheel','touchstart']){
    window.addEventListener(event,()=>{lastShopActivity=Date.now()},{passive:true,capture:true})
  }
  setInterval(()=>{
    const idle=state?.profile?.idle
    const status=document.querySelector('.pref-link[data-act=hours] small')
    if(status){
      const text=todayHours(state.profile?.hours)+' · SA time'
      if(status.textContent!==text)status.textContent=text
    }
    if(idle&&Date.now()-lastShopActivity>=idle*60000)hideShopScreen()
  },1000)
}
