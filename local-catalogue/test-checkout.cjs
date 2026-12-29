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
async function main(){
  let offset=0
  const close=await run(true,()=>Date.now()+offset)
  let browser
  try{
    await decisionTests()
    const a=await read('fashion')
    a.shop.products[2].qty=1
    assert.equal((await send(admin,'/api/shops/fashion',a,'PUT')).code,200)
    const last=group(a,1,2)
    const attempts=[hold(last),hold(last)]
    const results=await Promise.all(attempts.map(checkout))
    assert.deepEqual(results.map(r=>r.code).sort(),[200,409])
    const win=attempts[results.findIndex(r=>r.code===200)]
    assert.equal((await checkout(win)).state,'held')
    assert.equal((await read('fashion')).shop.products[2].reserved,1)
    const other=group(await read('furniture'),0,0,2)
    assert.equal((await checkout(hold(other,last))).code,409)
    assert.equal((await read('furniture')).shop.products[0].reserved,1)
    for(let n=0;n<2;n++)assert.equal((await checkout({...win,op:'release'})).state,'released')
    assert.equal((await read('fashion')).shop.products[2].reserved,0)
    console.log('PASS two buyers racing for last item, replay, multi-shop rollback and double release')
    const timed=hold(last)
    assert.equal((await checkout(timed)).state,'held')
    offset=901000
    assert.equal((await checkout({...timed,op:'pay'})).state,'expired')
    offset=0
    assert.equal((await read('fashion')).shop.products[2].reserved,0)
    const tech=await read('electronics')
    const ride={...group(tech,3,0),ride:true,destination:1,fee:6900}
    assert.equal((await checkout(hold({...ride,fee:0}))).code,422)
    const changed=hold(ride)
    assert.equal((await checkout(changed)).state,'held')
    const shop=await read('electronics')
    shop.shop.products[0].price+=1
    assert.equal((await send(admin,'/api/shops/electronics',shop,'PUT')).code,200)
    assert.equal((await checkout({...changed,op:'pay'})).state,'released')
    assert.equal((await read('electronics')).shop.products[0].reserved,1)
    assert.equal((await checkout(hold(ride))).code,409)
    console.log('PASS server expiry, fee tampering, changed price before and during hold')
    const basket=hold(other,group(a,1,0))
    assert.equal((await checkout(basket)).state,'held')
    const pay={op:'pay',token:basket.token}
    const paid=await Promise.all([checkout(pay),checkout(pay)])
    assert.deepEqual(paid[0],paid[1])
    assert.equal(paid[0].orders.length,2)
    const id=paid[0].orders[0].id
    const action={kind:'furniture',id,from:'Paid · demo'}
    assert.equal((await act({...action,from:'Ready'})).code,409)
    await Promise.all([act(action),act(action)])
    const accepted=await read('furniture')
    assert.equal(accepted.shop.orders[0].events.length,2)
    assert.equal(accepted.shop.orders[0].status,'Accepted')
    assert.equal(accepted.shop.orders[0].lines.length,2)
    accepted.shop.products[0].reserved=0
    assert.equal((await send(admin,'/api/shops/furniture',accepted,'PUT')).code,409)
    for(const from of ['Accepted','Preparing','Ready','Ready'])assert.equal((await act({...action,from})).code,200)
    const done=(await read('furniture')).shop
    assert.deepEqual(done.products.map(p=>[p.qty,p.reserved]).slice(0,3),[[7,1],[3,0],[1,0]])
    console.log('PASS concurrent payment and acceptance, illegal skip, reservation protection and single multi-line handover')
    browser=await chromium.launch({executablePath:process.env.CHROMIUM})
    const electronics=await read('electronics')
    electronics.shop.products[2].qty=1
    assert.equal((await send(admin,'/api/shops/electronics',electronics,'PUT')).code,200)
    const buyers=await Promise.all([browser.newPage(),browser.newPage()])
    let waiting=0,unlock
    const gate=new Promise(resolve=>{unlock=resolve})
    const race=async p=>{
      p.setDefaultTimeout(9500)
      await p.goto(client+'/#product/'+electronics.shop.products[2].publicId)
      await p.locator('#add button').click()
      await p.locator('dialog a[href="#cart"]').click()
      await p.locator('a[href="#fulfilment"]:visible').first().click()
      if(!await p.evaluate(()=>S.user))await click(p,'signin')
      await p.route('**/api/checkout',async r=>{
        if(r.request().postDataJSON().op==='hold'){
          if(++waiting===2)unlock()
          await gate
        }
        await r.continue()
      })
      await click(p,'begin')
      await p.waitForFunction(()=>page==='checkout'||page==='cart')
      return p.evaluate(()=>page)
    }
    const pages=await Promise.all(buyers.map(race))
    assert.deepEqual([...pages].sort(),['cart','checkout'])
    const loser=buyers[pages.indexOf('cart')],winner=buyers[pages.indexOf('checkout')]
    assert.deepEqual(await loser.evaluate(()=>[S.hold==null,S.cart.length,S.receipts.length]),[true,1,0])
    await click(winner,'release')
    await winner.waitForFunction(()=>page==='cart')
    await loser.waitForFunction(()=>!problemCart())
    await Promise.all(buyers.map(p=>p.close()))
    console.log('PASS synchronized last-unit race in two independent Chromium sessions, loser basket retained, release restores availability')
    const m=await browser.newPage(), c=await browser.newPage({viewport:{width:360,height:780}})
    const errors=[]
    for(const p of [m,c]){
      p.setDefaultTimeout(9000)
      p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
    }
    await m.goto(admin+'/business/#fashion')
    await m.locator('nav [data-page=orders]').first().click()
    await c.goto(client+'/#product/'+last.lines[0].id)
    await c.locator('#add button').click()
    await c.locator('dialog a[href="#cart"]').click()
    await c.locator('a[href="#fulfilment"]:visible').first().click()
    if(!await c.evaluate(()=>S.user))await click(c,'signin')
    let dropped=false
    await c.route('**/api/checkout',async r=>{
      if(dropped||r.request().postDataJSON().op!=='hold')return r.continue()
      dropped=true
      await new Promise(resolve=>setTimeout(resolve,550))
      await r.fetch()
      await r.abort()
    })
    await c.locator('[data-do=begin]').first().dblclick()
    await c.waitForFunction(()=>page==='checkout')
    await c.waitForFunction(id=>prod(id).stock===0,last.lines[0].id)
    assert(dropped)
    assert.equal(await c.evaluate(()=>document.documentElement.scrollWidth),360)
    await c.route('**/api/checkout',async r=>{
      if(r.request().postDataJSON().op!=='pay')return r.continue()
      await r.fetch()
      await r.abort()
    })
    await c.locator('[data-do^="pay:"]').first().dblclick()
    await c.waitForFunction(()=>S.hold?.payment==='unknown')
    await c.reload()
    await click(c,'reconcile:')
    await c.waitForFunction(()=>page==='confirmation')
    const order=await c.evaluate(()=>S.orders[0].id)
    assert.deepEqual(await c.evaluate(()=>[S.receipts.length,S.cart.length,S.receipts[0].total]),[1,0,64900])
    const button=m.locator('[data-order="'+order+'"]')
    await button.waitFor()
    assert.equal(await button.innerText(),'Accept order')
    await m.context().setOffline(true)
    await m.waitForFunction(id=>document.querySelector('[data-order="'+id+'"]').disabled,order)
    await m.context().setOffline(false)
    await m.route('**/api/orders',async r=>{await r.fetch();await r.abort()})
    await button.click()
    await c.waitForFunction(()=>S.orders[0].step===1)
    const saved=(await read('fashion')).shop
    assert.equal(saved.orders.filter(o=>o.id===order).length,1)
    assert.equal(saved.products[2].reserved,1)
    await decisionBrowser(m,c,order)
    assert.deepEqual(errors,[])
    console.log('PASS original customer checkout, last unit, lost pay response, reload, receipt recovery, offline merchant, lost acceptance response, buyer status')
  }finally{await browser?.close();await close()}
}
main().catch(err=>{console.error(err);process.exit(1)})

async function decisionTests(){
  const paid='Paid · demo'
  async function buy(...groups){
    const h=hold(...groups)
    assert.equal((await checkout(h)).state,'held')
    const r=await checkout({op:'pay',token:h.token})
    const id=r.orders[0].id
    const order={kind:groups[0].kind,id,from:paid}
    const cancel={op:'cancel',token:h.token,id,from:paid,details:'Sample request'}
    return {order,cancel,reject:{...order,action:'reject'}}
  }
  for(const [kind,m] of Object.entries({fashion:1,furniture:0,hardware:4,general:6,electronics:3})){
    const before=await read(kind)
    const snapshot=s=>s.shop.products.map(p=>[p.qty,p.reserved])
    const {order,cancel,reject}=await buy(group(before,m,0))
    const result=await Promise.all([act(order),checkout(cancel),act(reject)])
    assert.deepEqual(result.map(r=>r.code).sort(),[200,409,409])
    const winner=result.findIndex(r=>r.code===200)
    const current=(await read(kind)).shop.orders.find(o=>o.id===order.id)
    assert.equal(current.events.length,2)
    assert.equal(current.status,['Accepted',paid,'Rejected'][winner])
    if(winner===0){
      assert.equal((await checkout({...cancel,from:'Accepted'})).code,200)
      order.from='Accepted'
    }
    if(winner!==2)assert.equal((await act({...order,action:'approve'})).code,200)
    assert.deepEqual(snapshot(await read(kind)),snapshot(before))
  }
  console.log('PASS simultaneous accept, request cancellation and reject across five shops, one winner each')
  const a=await read('fashion'), b=await read('furniture')
  const {order,cancel,reject}=await buy(group(a,1,0,2),group(b,0,0))
  const other=await buy(group(a,1,0))
  assert.equal((await checkout({...cancel,token:other.cancel.token})).code,404)
  assert.equal((await checkout({...cancel,details:' '})).code,422)
  for(const r of await Promise.all([checkout(cancel),checkout(cancel)]))assert.equal(r.code,200)
  assert.equal((await act(order)).code,409)
  assert.equal((await act(reject)).code,409)
  const approve={...order,action:'approve'}
  const reserved=async kind=>(await read(kind)).shop.products.map(p=>p.reserved)
  assert.deepEqual(await reserved('fashion'),[3,0,1])
  for(const r of await Promise.all([act(approve),act(approve)]))assert.equal(r.status,'Cancelled')
  assert.deepEqual(await reserved('fashion'),[2,0,0])
  assert.equal((await reserved('furniture'))[0],2)
  assert.equal((await checkout(cancel)).orders[0].status,'Cancelled')
  assert.equal((await act(order)).code,409)
  for(const r of await Promise.all([act(other.reject),act(other.reject)]))assert.equal(r.status,'Rejected')
  assert.deepEqual(await reserved('fashion'),[1,0,0])
  const second=(await checkout({op:'status',token:cancel.token})).orders[1]
  assert.equal((await act({kind:'furniture',id:second.id,from:paid,action:'reject'})).status,'Rejected')
  console.log('PASS duplicate approvals and rejections, token scope, pending blocks fulfilment, other buyer and sibling order protected')
  const conflict=await buy(group(a,1,0))
  await checkout(conflict.cancel)
  const decisions=await Promise.all(['approve','decline'].map(action=>act({...conflict.order,action})))
  assert.deepEqual(decisions.map(r=>r.code).sort(),[200,409])
  const approved=decisions[0].code===200
  assert.equal((await reserved('fashion'))[0],approved?1:2)
  if(!approved)assert.equal((await act(conflict.reject)).status,'Rejected')
  console.log('PASS competing approval and decline, one decision and consistent stock')
  const ride=await buy({...group(a,1,0),ride:true,fee:6900,destination:1})
  for(const from of [paid,'Accepted','Preparing'])assert.equal((await act({...ride.order,from})).code,200)
  assert.equal((await act({...ride.reject,from:'Ready'})).code,409)
  assert.equal((await checkout({...ride.cancel,from:'Ready'})).code,200)
  const ready={...ride.order,from:'Ready'}
  assert.equal((await act(ready)).code,409)
  assert.equal((await act({...ready,action:'decline'})).status,'Ready')
  assert.equal((await act({...ready,action:'approve'})).code,409)
  assert.equal((await reserved('fashion'))[0],2)
  assert.equal((await act(ready)).status,'Handed to LocalRide')
  const late=await buy(group(a,1,0))
  for(const from of [paid,'Accepted','Preparing','Ready'])assert.equal((await act({...late.order,from})).code,200)
  assert.equal((await checkout({...late.cancel,from:'Collected'})).code,409)
  assert.equal((await reserved('fashion'))[0],1)
  console.log('PASS decline keeps claim, late rejection and post-collection cancellation denied')
}
async function decisionBrowser(m,c,id){
  await c.goto(client+'/#order/'+id)
  await c.getByText('Get order help',{exact:true}).click()
  const form=c.locator('[data-form=case]')
  await form.locator('[name=reason]').selectOption('Request cancellation')
  await form.locator('textarea').fill('Synthetic change of plans')
  await c.context().setOffline(true)
  await form.locator('button').click()
  assert.equal(await form.locator('textarea').inputValue(),'Synthetic change of plans')
  await c.context().setOffline(false)
  let lost=false
  await c.route('**/api/checkout',async r=>{
    if(r.request().postDataJSON().op!=='cancel')return r.continue()
    await new Promise(resolve=>setTimeout(resolve,400))
    await r.fetch()
    lost=true
    await r.abort()
  })
  await form.locator('button').dblclick()
  await c.waitForFunction(()=>S.orders[0].cancellation==='Pending')
  assert(lost)
  await c.reload()
  assert.equal(await c.evaluate(()=>S.tickets.filter(t=>t.reason==='Request cancellation').length),1)
  const decision=(key,ref)=>m.locator('[data-decision="'+key+'"][data-ref="'+ref+'"]')
  await m.setViewportSize({width:320,height:780})
  await decision('approve',id).waitFor()
  assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth),320)
  assert.equal(await c.evaluate(()=>document.documentElement.scrollWidth),360)
  await decision('approve',id).click()
  assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth),320)
  await m.locator('#demoform [type=submit]').click()
  await c.waitForFunction(()=>S.orders[0].closed==='Cancelled')
  await c.goto(client+'/#order/'+id)
  await c.getByText('Order cancelled',{exact:true}).first().waitFor()
  assert.equal(await c.getByText('Demo handover recorded',{exact:true}).count(),0)
  assert.equal((await read('fashion')).shop.products[2].reserved,0)
  await c.waitForFunction(()=>prod(S.orders[0].lines[0].id)?.stock===1)
  const product=await c.evaluate(()=>S.orders[0].lines[0].id)
  await c.goto(client+'/#product/'+product)
  await c.locator('#add button').click()
  await c.locator('dialog a[href="#cart"]').click()
  await c.locator('a[href="#fulfilment"]:visible').first().click()
  await click(c,'begin')
  await click(c,'pay:')
  await c.waitForFunction(()=>page==='confirmation')
  const second=await c.evaluate(()=>S.orders[0].id)
  await decision('reject',second).click()
  await m.locator('#cancel').click()
  assert.equal((await read('fashion')).shop.products[2].reserved,1)
  await decision('reject',second).click()
  await m.locator('#demoform [type=submit]').click()
  await c.waitForFunction(()=>S.orders[0].closed==='Rejected')
  assert.equal((await read('fashion')).shop.products[2].reserved,0)
  await m.waitForFunction(()=>state.orders[0].status==='Rejected')

  assert.equal(await c.evaluate(()=>S.orders[0].payment),'Confirmed')
  await c.goto(client+'/#support?order='+second)
  const request=c.locator('[data-form=case]')
  await request.locator('select').selectOption('Request a refund')
  await request.locator('textarea').fill('Rejected order review')
  await request.locator('button').click()
  await c.waitForFunction(()=>S.tickets.some(t=>t.shared))
  assert.equal(await c.evaluate(()=>S.orders[0].events.filter(e=>e.title==='Order rejected by shop').length),1)
  console.log('PASS refund request on rejected order does not repeat rejection timeline')
  console.log('PASS customer help, offline draft, delayed double tap, dropped responses, reload, approval, stock reuse, rejection')
}
