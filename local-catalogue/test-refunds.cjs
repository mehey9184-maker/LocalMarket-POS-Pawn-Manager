'use strict'
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {chromium}=require('playwright')
const run=require('./fixture-server.cjs')
const admin='http://127.0.0.1:4792', client='http://127.0.0.1:4791'
async function send(origin,path,input,method='POST'){
  const r=await fetch(origin+path,{method,headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)})
  return {code:r.status,...await r.json()}
}
const read=async kind=>(await fetch(admin+'/api/shops').then(r=>r.json())).find(r=>r.kind===kind)
const checkout=body=>send(client,'/api/checkout',body)
const act=body=>send(admin,'/api/orders',body)
const click=(p,key)=>p.locator('[data-do^="'+key+'"]:visible').first().click()
const hold=(...groups)=>({op:'hold',token:randomUUID(),groups})
const group=(row,m,...items)=>{
  const lines=items.map(i=>row.shop.products[i]).map(p=>({id:p.publicId,amount:Math.round(p.price*100),qty:1}))
  return {kind:row.kind,m,lines,goods:lines.reduce((n,l)=>n+l.amount,0),ride:false,fee:0}
}
async function api(){
  for(const [kind,m] of Object.entries({fashion:1,furniture:0,hardware:4,electronics:3,general:6})){
    const row=await read(kind)
    const g=group(row,m,0)
    const basket=hold({...g,ride:true,fee:kind==='furniture'?35000:6900,destination:1})
    assert.equal((await checkout(basket)).state,'held')
    const token=basket.token
    const id=(await checkout({op:'pay',token})).orders[0].id
    for(const from of ['Paid · demo','Accepted','Preparing','Ready','Handed to LocalRide'])
      assert.equal((await act({kind,id,from})).code,200)
    const initial=await read(kind)
    const open={op:'support',task:'open',reason:'Request a return',token,id,details:'Fictional return'}
    assert.equal((await checkout({...open,token:randomUUID()})).code,404)
    assert.equal((await checkout({...open,task:'approve'})).code,404)
    const replies=await Promise.all([checkout(open),checkout(open)])
    assert.equal(replies[0].orders[0].cases.length,1)
    const caseId=replies[0].orders[0].cases[0].id
    assert.equal(replies[1].orders[0].cases[0].id,caseId)
    const dispute=(await checkout({...open,reason:'Dispute'})).orders[0].cases[1]
    const request={kind,id,action:'support',task:'approve',caseId,revision:1,target:1011,previous:0}
    for(const target of [0,-1,0.5,g.goods+1,'1011'])assert.equal((await act({...request,target})).code,422)
    assert.equal((await act({...request,id:'missing'})).code,404)
    assert.equal((await checkout({...open,caseId,task:'approve'})).code,422)
    const races=await Promise.all([act(request),act(request),act({...request,caseId:dispute.id})])
    assert(races.some(r=>r.code===409))
    const status=async()=> (await checkout({op:'status',token})).orders[0]
    const partial=await status()
    assert.equal(partial.approved,1011)
    assert.equal(partial.cases.filter(c=>c.approval).length,1)
    const winner=partial.cases.find(c=>c.approval)
    const next=partial.cases.find(c=>!c.approval)
    assert.equal((await act({...request,caseId:winner.id})).code,200)
    assert.equal((await act({...request,caseId:winner.id,target:2000})).code,409)
    assert.equal((await act({...request,caseId:next.id,target:g.goods})).code,409)
    assert.equal((await act({...request,caseId:next.id,target:g.goods,previous:1011})).code,200)
    const full=await status()
    assert.equal(full.approved,g.goods)
    assert.equal((await act({...request,caseId:winner.id})).code,200)
    const replay=await status()
    assert.deepEqual(replay,full)
    assert.equal(full.cases.find(c=>c.id===next.id).approval.amount,g.goods-1011)
    const final=await read(kind)
    assert.deepEqual(final.shop.products,initial.shop.products)
    assert.equal(final.shop.orders[0].status,'Delivered')
    assert.equal(final.shop.orders[0].fee,initial.shop.orders[0].fee)
    final.shop.cases.find(c=>c.id===caseId).approval.amount=99
    assert.equal((await send(admin,'/api/shops/'+kind,final,'PUT')).code,409)
    console.log('PASS',kind,'duplicate cases, concurrent approvals, replay, stale balance, cap, fee and stock unchanged')
  }
}
async function ui(browser){
  const c=await browser.newPage({viewport:{width:360,height:800}})
  const m=await browser.newPage({viewport:{width:320,height:800}})
  const errors=[]
  for(const p of [m,c]){
    p.setDefaultTimeout(10000)
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  }
  const item=(await read('fashion')).shop.products[2]
  await c.goto(client+'/#product/'+item.publicId)
  await c.locator('#add button').click()
  await c.locator('dialog a[href="#cart"]').click()
  await c.locator('a[href="#fulfilment"]:visible').first().click()
  if(!await c.evaluate(()=>S.user))await click(c,'signin')
  await click(c,'begin')
  await click(c,'pay:')
  await c.waitForFunction(()=>page==='confirmation')
  const id=await c.evaluate(()=>S.orders[0].id)
  for(const from of ['Paid · demo','Accepted','Preparing','Ready'])
    assert.equal((await act({kind:'fashion',id,from})).code,200)
  await c.goto(client+'/#order/'+id)
  await c.waitForFunction(()=>completed(S.orders[0]))
  await c.getByText('Get order help',{exact:true}).click()
  await m.goto(admin+'/business/#fashion')
  await m.locator('nav [data-page=settings]').click()
  await m.locator('[data-act=privacy]').click()
  await m.locator('[name=confirmRefund]').check()
  await m.locator('#demoform [type=submit]').click()
  await m.waitForFunction(()=>!app.inert&&state.profile?.confirmRefund)
  await m.locator('nav [data-page=support]').first().click()
  await m.locator('#support-order').selectOption(id)
  const form=c.locator('[data-form=case]')
  await form.locator('select').selectOption('Request a refund')
  await form.locator('textarea').fill('Sample test refund')
  await c.context().setOffline(true)
  await form.locator('button').click()
  assert.equal(await form.locator('textarea').inputValue(),'Sample test refund')
  await c.context().setOffline(false)
  let dropped=false
  await c.route('**/api/checkout',async r=>{
    if(r.request().postDataJSON().task!=='open'||dropped)return r.continue()
    await r.fetch()
    dropped=true
    await r.abort()
  })
  await form.locator('button').dblclick()
  await c.waitForFunction(()=>S.tickets.some(t=>t.shared))
  assert(dropped)
  await c.reload()
  const ref=await c.evaluate(()=>S.tickets[0].shared)
  const card=m.locator('[data-case="'+ref+'"]')
  await card.locator('summary').click()
  await card.locator('[name=message]').fill('Sample merchant reply')
  await card.locator('[type=submit]').click()
  await c.waitForFunction(()=>S.tickets[0].history.length===1)
  await c.getByText('Case history and follow-up',{exact:true}).click()
  await c.locator('[data-form=followup] textarea').fill('Synthetic follow-up')
  await c.locator('[data-form=followup] button').click()
  await m.waitForFunction(ref=>state.cases.find(c=>c.id===ref)?.entries.length===3,ref)
  await card.locator('[data-act=refund]').click()
  await m.locator('#demoform [name=target]').fill('120.25')
  let confirmation=''
  m.once('dialog',async d=>{confirmation=d.message();await d.dismiss()})
  await m.locator('#demoform [type=submit]').click()
  assert.match(confirmation,/120,25/)
  assert.equal((await read('fashion')).shop.cases.find(c=>c.id===ref).approval,undefined)
  m.once('dialog',d=>d.accept())
  let lost=false
  await m.route('**/api/orders',async r=>{
    await new Promise(resolve=>setTimeout(resolve,400))
    await r.fetch()
    lost=true
    await r.abort()
  })
  await m.locator('#demoform [type=submit]').click()
  await c.waitForFunction(()=>S.orders[0].approved===12025)
  assert(lost)
  await c.reload()
  await m.reload()
  await m.locator('nav [data-page=support]').first().click()
  await m.locator('#support-order').selectOption(id)
  await card.getByText('Refund approved · simulation only',{exact:true}).waitFor()
  assert.equal(await card.locator('[data-act=refund]').count(),0)
  assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth),320)
  await c.goto(client+'/#order/'+id)
  await c.getByText('Simulated refunds approved',{exact:true}).waitFor()
  assert.equal(await c.evaluate(()=>document.documentElement.scrollWidth),360)
  assert.deepEqual(await c.evaluate(()=>[S.orders[0].approved,S.receipts[0].total,S.orders[0].payment,S.tickets.length]),[12025,64900,'Confirmed',1])
  await c.getByText('Get order help',{exact:true}).click()
  await m.unroute('**/api/orders')
  for(const reason of ['Request a return','Dispute']){
    await form.locator('select').selectOption(reason)
    await form.locator('textarea').fill('Synthetic '+reason)
    await form.locator('button').click()
    await c.waitForFunction(reason=>S.tickets.some(t=>t.shared&&t.reason===reason),reason)
    const caseId=await c.evaluate(reason=>S.tickets.find(t=>t.reason===reason).shared,reason)
    const row=m.locator('[data-case="'+caseId+'"]')
    if(reason==='Request a return'){
      await row.locator('[data-act=reviewcase]').click()
      await c.waitForFunction(id=>S.tickets.find(t=>t.shared===id).status==='Reviewed · no refund',caseId)
      assert.equal(await c.evaluate(()=>S.orders[0].approved),12025)
    }else{
      await row.locator('[data-act=refund]').click()
      const input=m.locator('#demoform [name=target]')
      await input.fill('120.25')
      assert.equal(await input.evaluate(el=>el.validity.rangeUnderflow),true)
      await input.fill('649.01')
      assert.equal(await input.evaluate(el=>el.validity.rangeOverflow),true)
      assert(await m.locator('#demoform [type=submit]').isDisabled())
      await m.locator('[data-add]').first().click()
      assert.equal(await input.inputValue(),'384.63')
      await m.locator('[data-add]').last().click()
      assert.equal(await input.inputValue(),'649.00')
      await input.fill('150.00')
      assert.match(await m.locator('#demoform [type=submit]').textContent(),/29,75/)
      assert.match(await m.locator('.refund-editor .refund-box b').textContent(),/499,00/)
      m.once('dialog',async d=>{confirmation=d.message();await d.accept()})
      await m.locator('#demoform [type=submit]').click()
      assert.match(confirmation,/29,75/)
      console.log('PASS dismissed refund confirmation, accepted retry and additional amount')
      await c.waitForFunction(()=>S.orders[0].approved===15000)
      const shop=(await read('fashion')).shop
      assert.equal(shop.cases.find(c=>c.id===caseId).approval.amount,2975)
      assert.equal(shop.products[2].qty,item.qty-1)
      assert.equal(await m.evaluate(()=>refundSummary(state.orders[0]).includes(money(24.95))),true)
    }
  }
  assert.equal(await c.evaluate(()=>S.tickets.length),3)
  console.log('PASS return reviewed without refund, dispute incremental approval, projected 5% on net goods')
  assert.deepEqual(errors,[])
  console.log('PASS completed order, offline draft, lost submission and approval, double tap, two-way history, reload, original receipt, narrow screens')
}
async function main(){
  const close=await run(true)
  let browser
  try{
    await api()
    browser=await chromium.launch({executablePath:process.env.CHROMIUM})
    await ui(browser)
  }finally{await browser?.close();await close()}
}
main().catch(err=>{console.error(err);process.exit(1)})
