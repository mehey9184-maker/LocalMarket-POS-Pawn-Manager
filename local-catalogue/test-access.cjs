'use strict'
const {chromium}=require('playwright')
const {randomUUID,randomInt}=require('node:crypto')
const assert=require('node:assert/strict')
const run=require('./server.cjs')
const admin='http://127.0.0.1:4792',client='http://127.0.0.1:4791'
async function api(path,data,token,origin=admin,method=data?'POST':'GET'){
  const r=await fetch(origin+'/api/'+path,{method,headers:{Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined})
  return {status:r.status,value:await r.json()}
}
async function main(){
  const stop=await run(true)
  let b
  try{
    b=await chromium.launch({executablePath:process.env.CHROMIUM})
    const errors=[],dir=process.env.ACCESS_SHOTS
    async function page(){
      const p=await b.newPage({viewport:{width:390,height:844}})
      p.on('response',r=>{if(r.status()>=400)console.log(r.status(),r.url())})
      p.on('pageerror',e=>{errors.push(e.message);console.log('page error',e.message)})
      p.setDefaultTimeout(7000)
      return p
    }
    const m=await page(),c=await page()
    async function shot(p,name){
      await p.waitForTimeout(450)
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      if(dir)await p.screenshot({path:dir+'/Access'+name+'.png'})
    }
    const kind='fashion',login='owner@example.test',secret=randomUUID(),pin=String(randomInt(100000,1000000))
    await m.goto(admin+'/business/#fashion')
    await m.locator('#login-kind').waitFor()
    await shot(m,'Owner')
    await m.locator('[name=login]').fill(login)
    await m.locator('[name=secret]').fill(secret)
    await m.locator('.access-login form button').click()
    const inbox='http://127.0.0.1:4793/'
    async function readCode(){
      const body=await (await fetch(inbox)).text()
      return body.match(/<strong>([0-9]{8})<\/strong>/)?.[1]
    }
    await m.locator('[name=code]').waitFor()
    await shot(m,'Verify')
    const popup=m.waitForEvent('popup')
    await m.getByText(/Open test inbox/).click()
    const box=await popup
    const value=await box.locator('strong').innerText({timeout:4000})
    await shot(box,'Inbox')
    await box.close()
    await m.locator('[name=code]').fill(value)
    await m.locator('form .primary').click()
    await m.getByText(/Email verified/).waitFor()
    await m.locator('[name=secret]').fill(secret)
    await m.locator('form .primary').click()
    const settings=m.locator('nav [data-page=settings]')
    await settings.click()
    const owner=await m.evaluate(()=>sessionStorage.getItem('lm-owner-session'))
    const devices=(token,op='list',fields={})=>api('devices',{op,...fields},token)
    const second=await page()
    await second.goto(admin+'/business/#fashion')
    await second.locator('[name=login]').fill(login)
    await second.locator('[name=secret]').fill(secret)
    await second.locator('form .primary').click()
    await second.locator('#end-session').waitFor()
    const extra=await second.evaluate(()=>sessionStorage.getItem('lm-owner-session'))
    await m.locator('#my-devices.attention').waitFor({timeout:15000})
    await m.locator('#my-devices').click()
    await m.locator('[data-review]').waitFor()
    await shot(m,'Devices')
    await m.locator('[data-review]').click()
    await m.locator('[data-review]').waitFor({state:'detached'})
    await m.locator('.device-log summary').click()
    await shot(m,'History')
    m.once('dialog',d=>d.accept())
    await m.locator('[data-end]').click()
    await m.locator('[data-end]').waitFor({state:'detached'})
    assert.equal((await api('session',null,extra)).status,401)
    await second.locator('#login-kind').waitFor({timeout:15000})
    await second.close()
    await m.locator('.dismiss').click()
    console.log('PASS two browser profiles, automatic warning, review, sign out and automatic return to login')
    const save=async()=>{
      await m.locator('#demoform [type=submit]').click()
      await m.waitForFunction(()=>!document.querySelector('#demoform')&&!app.inert).catch(async e=>{console.log((await m.locator('body').innerText()).slice(-420));throw e})
    }
    await m.locator('[data-act=profile]').click()
    await m.locator('[name=displayName]').fill('Kasi & Co.')
    await m.locator('[name=tagline]').fill('Everyday style, close to home')
    await m.locator('[name=mark]').fill('KC')
    await save()
    await m.locator('[data-act=hours]').click()
    for(const box of await m.locator('.pref-day [type=checkbox]').all())await box.uncheck()
    await save()
    await shot(m,'Settings')
    await m.locator('[data-act=accounts]').click()
    await m.locator('dialog [name=name]').fill('Lerato')
    await m.locator('dialog [name=code]').fill('till01')
    await m.locator('dialog [name=pin]').fill(pin)
    await m.locator('dialog form button').click()
    await m.locator('.access-member').waitFor()
    await shot(m,'Team')
    await m.locator('.dismiss').click()
    await c.goto(client+'/#shop/1')
    await c.locator('.local-brand').waitFor()
    await c.locator('.local-brand summary').click()
    await shot(c,'Closed')
    const catalogue=(await api('catalogue',null,null,client)).value
    const item=catalogue.find(r=>r.kind===kind).products[0]
    await c.goto(client+'/#product/'+item.id)
    await c.locator('.local-brand').waitFor({state:'attached'})
    const staffPage=await page()
    await staffPage.goto(admin+'/business/#fashion')
    await staffPage.getByText('Staff',{exact:true}).click()
    await shot(staffPage,'Login')
    await staffPage.locator('[name=login]').fill('till01')
    await staffPage.locator('[name=pin]').fill(pin)
    await staffPage.locator('.access-login form button').click()
    await staffPage.locator('#find-item').waitFor()
    await shot(staffPage,'Cashier')
    const cashier=await staffPage.evaluate(()=>sessionStorage.getItem('lm-owner-session'))
    assert.equal((await api('shops',null,cashier)).status,403)
    await m.locator('[data-act=accounts]').click()
    m.once('dialog',d=>d.accept())
    await m.locator('[data-disable]').click()
    await m.getByText('Set PIN & enable').waitFor()
    assert.equal((await api('counter',null,cashier)).status,401)
    await m.locator('.dismiss').click()
    console.log('PASS owner creation, profile, schedule, staff setup, PIN login, customer shop and product, disable and revoke')
    await c.locator('#add button').click()
    await c.locator('dialog a[href="#cart"]').click()
    await c.getByText(/closed. Your cart is saved/).first().waitFor()
    assert.equal(await c.evaluate(()=>S.cart.length),1)
    assert.equal(await c.locator('a[href="#fulfilment"]').count(),0)
    await c.goto(client+'/#shop/1')
    await m.locator('[data-act=roles]').click()
    await m.locator('[name=role]').selectOption('2')
    await m.locator('[value="2-inventory"]').uncheck()
    await save()
    const draft=async token=>(await api('shops',null,token)).value[0]
    const update=(body,token)=>api('shops/'+body.kind,{version:body.version,shop:body.shop},token,admin,'PUT')
    assert.equal((await api('shops')).status,401)
    assert.equal((await api('login',{op:'create',kind,login,secret})).status,409)
    assert.equal((await api('login',{op:'owner',kind,login,secret:randomUUID()})).status,401)
    for(const [shop,index] of Object.entries({fashion:1,furniture:0,hardware:4,general:6,electronics:3})){
      const auth=(op,login,secret)=>api('login',{op,login,secret,kind:shop})
      const mail=(op,code,secret)=>api('login',{op,kind:shop,login,code,secret})
      if(shop!=='fashion'){
        const created=await auth('create',login,secret)
        assert.equal(created.status,202)
        assert(!created.value.token)
        const code=await readCode()
        assert(code)
        assert.equal((await auth('owner',login,secret)).status,202)
        assert.equal(await readCode(),code)
        assert.equal((await mail('reset',code,randomUUID())).status,410)
        assert.equal((await mail('verify',code)).status,200)
        assert.equal((await mail('verify',code)).status,410)
      }
      const ownerToken=(await auth('owner',login,secret)).value.token
      assert(ownerToken)
      const initial=await draft(ownerToken)
      assert.equal(initial.kind,shop)
      if(shop==='fashion'){
        assert(initial.shop.profile.restricted.includes('2-inventory'))
        initial.shop.profile.restricted=[]
        assert.equal((await update(initial,ownerToken)).status,200)
        initial.version++
      }
      const other=shop==='fashion'?'general':'fashion'
      assert.equal((await api('shops/'+other,initial,ownerToken,admin,'PUT')).status,403)
      assert.equal((await api('orders',{kind:other,action:'advance'},ownerToken)).status,403)
      for(const endpoint of ['chat','bargains'])assert.equal((await api(endpoint,{kind:other,op:'list'},ownerToken)).status,403)
      const add=(token,role,code,value=pin)=>api('staff',{op:'add',name:'Sample',role,code,pin:value},token)
      assert.equal((await add(ownerToken,1,'boss','12345')).status,422)
      assert.equal((await add(ownerToken,1,'boss')).status,200)
      const mgr=(await auth('pin','boss',pin)).value.token
      assert(mgr)
      assert.equal((await add(mgr,1,'other')).status,403)
      assert.equal((await add(mgr,0,'boss2')).status,403)
      assert.equal((await add(mgr,2,'senior')).status,200)
      assert.equal((await add(mgr,3,'counter')).status,200)
      const senior=(await auth('pin','senior',pin)).value.token
      const junior=(await auth('pin','counter',pin)).value.token
      assert(senior&&junior)
      const mine=(await devices(junior)).value
      assert.equal(mine.active.length,1)
      assert(mine.active[0].current)
      assert(!JSON.stringify(mine).includes(junior))
      assert.equal((await devices(junior,'others',{target:'boss'})).status,403)
      assert.equal((await devices(mgr,'list',{target:'counter'})).status,403)
      assert.equal((await devices(ownerToken,'others',{kind:other})).status,403)
      assert.equal((await devices(ownerToken,'list',{target:'counter'})).value.active[0].id,mine.active[0].id)
      const spare=(await auth('pin','counter',pin)).value.token
      const another=(await auth('pin','counter',pin)).value.token
      assert.equal((await devices(junior,'others')).value.active.length,1)
      assert.equal((await devices(junior,'others')).value.active.length,1)
      for(const t of [spare,another])assert.equal((await api('session',null,t)).status,401)
      const old=(await devices(junior)).value.history[0].id
      for(let i=0;i<3;i++)assert.equal((await auth('pin','counter','000000')).status,401)
      assert.equal((await api('session',null,junior)).value.warning,true)
      const log=(await devices(junior,'review',{through:old})).value.history
      assert.equal(log[0].warning,'Repeated failed attempts')
      assert.equal(log[0].reviewed,false)
      const victim=(await auth('pin','counter',pin)).value.token
      const id=(await devices(victim)).value.active[0].id
      await devices(ownerToken,'end',{target:'counter',id})
      assert.equal((await api('session',null,victim)).status,401)
      assert.equal((await api('session',null,junior)).status,200)
      console.log('PASS',shop,'device isolation, staff removal, bulk revoke, duplicate, failed attempts and review cutoff')
      assert.equal((await api('staff',{op:'list'},junior)).status,403)
      assert.equal((await api('staff',{op:'reset',code:'boss',pin},mgr)).status,403)
      assert.equal((await api('orders',{kind:shop,action:'support',task:'approve'},senior)).status,403)
      assert.equal((await api('shops',null,mgr)).status,403)
      assert.equal((await update(initial,junior)).status,403)
      assert.equal((await api('counter',null,junior)).value.report,null)
      const change={op:'receive',version:initial.version,value:1,id:initial.shop.products[0].id}
      assert.equal((await api('item',change,junior)).status,403)
      assert.equal((await api('item',{...change,op:'price',value:55500},senior)).status,403)
      assert.equal((await api('item',change,senior)).status,200)
      assert.equal((await api('item',change,senior)).status,409)
      const row=await draft(ownerToken)
      const profile=row.shop.profile??={}
      profile.hours=Array(7).fill(null)
      profile.restricted=['1-refunds','1-staff','2-inventory']
      profile.tagline='A local favourite'
      profile.mark='KC'
      profile.theme='fashion'
      assert.equal((await update(row,ownerToken)).status,200)
      assert.equal((await api('staff',{op:'list'},mgr)).status,403)
      assert.equal((await api('orders',{kind:shop,action:'support',task:'approve'},mgr)).status,403)
      assert.equal((await api('item',change,senior)).status,403)
      const catalogue=async()=>(await api('catalogue',null,null,client)).value.find(x=>x.kind===shop)
      const pub=await catalogue()
      assert.equal(pub.open,false)
      assert.equal(pub.tagline,profile.tagline)
      assert.equal(pub.restricted,undefined)
      const product=pub.products[0]
      const hold={op:'hold',token:randomUUID(),groups:[{m:index,kind:shop,lines:[{id:product.id,amount:product.cents,qty:1}],goods:product.cents,ride:false,fee:0}]}
      const checkout=body=>api('checkout',body,null,client)
      assert.equal((await checkout(hold)).value.state,'closed')
      assert.equal((await catalogue()).products[0].available,product.available)
      const open=await draft(ownerToken)
      open.shop.profile.hours=Array(7).fill(['00:00','23:59'])
      assert.equal((await update(open,ownerToken)).status,200)
      if(shop==='fashion'){
        await c.locator('.local-brand strong').filter({hasText:'Open until'}).waitFor()
        await c.locator('.local-brand summary').click()
        await shot(c,'Store')
        await c.goto(client+'/#cart')
        await c.locator('a[href="#fulfilment"]').first().waitFor()
        assert.equal(await c.evaluate(()=>S.cart.length),1)
      }
      assert.equal((await checkout(hold)).value.state,'held')
      const paid=(await checkout({op:'pay',token:hold.token})).value.orders[0]
      assert.equal((await api('orders',{kind:shop,id:paid.id,from:'Paid · demo'},junior)).status,403)
      for(const from of ['Paid · demo','Accepted','Preparing'])assert.equal((await api('orders',{kind:shop,id:paid.id,from},ownerToken)).status,200)
      assert.equal((await api('orders',{kind:shop,id:paid.id,action:'advance',from:'Ready'},junior)).value.status,'Collected')
      const newPin='0'+pin.slice(1)
      assert.equal((await api('staff',{op:'reset',code:'counter',pin:newPin},ownerToken)).status,200)
      assert.equal((await api('counter',null,junior)).status,401)
      assert.equal((await auth('pin','counter',newPin)).status,200)
      for(let i=0;i<5;i++)assert.equal((await auth('pin','counter',pin)).status,401)
      assert.equal((await auth('pin','counter',newPin)).status,429)
      const otherSession=(await auth('owner',login,secret)).value.token
      await api('logout',{},ownerToken)
      assert.equal((await api('shops',null,ownerToken)).status,401)
      if(shop==='fashion'){
        await m.locator('#end-session').click()
        await m.locator('#login-kind').waitFor()
        assert.equal((await api('session',null,owner)).status,401)
      }
      assert.deepEqual(await auth('recover','missing@example.test'),{status:202,value:{}})
      assert.equal(await readCode(),undefined)
      const next=randomUUID()
      if(shop==='fashion'){
        await m.locator('#login-kind').selectOption(shop)
        await m.getByText('Forgot password?').click()
        await m.locator('[name=login]').fill(login)
        await m.locator('form .primary').click()
        await m.locator('[name=code]').waitFor()
        await shot(m,'Reset')
        await m.locator('[name=code]').fill(await readCode())
        await m.locator('[name=secret]').fill(next)
        await m.locator('form .primary').click()
        await m.getByText(/Password saved/).waitFor()
        await shot(m,'Recovered')
      }else{
        assert.deepEqual(await auth('recover',login),{status:202,value:{}})
        const code=await readCode()
        assert(code)
        assert.equal((await mail('verify',code)).status,410)
        assert.equal((await api('login',{op:'reset',login,kind:'fashion',code,secret:next})).status,410)
        assert.equal((await mail('reset',code,'short')).status,422)
        const race=await Promise.all([mail('reset',code,next),mail('reset',code,next)])
        assert.deepEqual(race.map(r=>r.status).sort(),[200,410])
        assert.equal((await mail('reset',code,next)).status,410)
      }
      assert.equal((await api('session',null,otherSession)).status,401)
      assert.equal((await auth('owner',login,secret)).status,401)
      assert.equal((await auth('owner',login,next)).status,200)
      console.log('PASS',shop,'verified owner, reset password, revoke sessions, reject old password')
      assert.equal((await api('shops',null,ownerToken)).status,401)
      console.log('PASS',shop,'owner, role hierarchy, cross-shop denial, revocation, throttle, closed/open checkout, handover')
    }
    assert.deepEqual(errors,[])
  }finally{await b?.close();await stop()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
