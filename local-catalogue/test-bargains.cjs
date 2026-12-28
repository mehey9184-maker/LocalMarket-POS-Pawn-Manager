'use strict'
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {chromium}=require('playwright')
const run=require('./server.cjs')
const buyer='http://127.0.0.1:4791',shop='http://127.0.0.1:4792'
async function api(origin,body,url='/api/bargains'){
  const res=await fetch(origin+url,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
  return {code:res.status,...await res.json()}
}
const read=async kind=>(await fetch(shop+'/api/shops').then(r=>r.json())).find(r=>r.kind===kind).shop
const line=(name,qty=1)=>({name,qty,flex:0,state:0})
const post=async(lines,settings={})=>{
  const secret=randomUUID(),draft={lines,limit:35000,ride:0,all:0,...settings}
  const result=await api(buyer,{op:'post',secret,draft})
  assert.equal(result.code,200)
  return {...result,secret}
}
const quote=(r,kind,p,extra={})=>api(shop,{kind,op:'quote',id:r.id,round:0,previous:null,ids:[p.publicId],goods:38000,exact:false,...extra})
const decide=(r,op,offer)=>api(buyer,{op,secret:r.secret,offer})
async function race(advance){
  for(const kind of ['furniture','electronics','general','hardware','fashion']){
    const p=(await read(kind)).products[0]
    const r=await post([line(p.name),line(p.name)])
    const ids=[p.publicId,p.publicId]
    const q=await quote(r,kind,p,{ids})
    assert.equal(q.code,200)
    const revision=await quote(r,kind,p,{ids,previous:q.last.id,goods:39001})
    assert.equal(revision.code,200)
    assert.equal((await decide(r,'accept',q.last.id)).code,409)
    const held=await decide(r,'accept',revision.last.id)
    assert.equal(held.winner.goods,39001)
    assert.equal(held.winner.lines.reduce((n,l)=>n+l.amount,0),39001)
    assert.equal((await read(kind)).products[0].reserved,p.reserved+2)
    await decide(r,'cancel')
    assert.equal((await read(kind)).products[0].reserved,p.reserved)
  }
  console.log('PASS all five shops, revised quotes, stale acceptance, multi-line hold, exact cents and release')
  const kinds=['general','electronics']
  const products=await Promise.all(kinds.map(async k=>(await read(k)).products[0]))
  const counts=()=>Promise.all(kinds.map(async k=>(await read(k)).products[0].reserved))
  const base=await counts()
  const request=()=>post([line(products[0].name)])
  const r=await request()
  const offers=await Promise.all(kinds.map((k,i)=>quote(r,k,products[i])))
  assert.deepEqual(offers.map(o=>o.code),[200,200])
  assert.deepEqual(await counts(),base)
  assert.equal((await quote(r,kinds[0],products[0])).code,409)
  const wins=await Promise.all(offers.map(o=>decide(r,'accept',o.last.id)))
  assert.deepEqual(wins.map(w=>w.code).sort(),[200,409])
  assert.equal((await counts()).reduce((s,n,i)=>s+n-base[i],0),1)
  const winner=wins.find(w=>w.code===200)
  assert.equal((await decide(r,'accept',winner.winner.id)).code,409)
  assert.equal((await decide(r,'cancel')).status,'cancelled')
  assert.equal((await decide(r,'cancel')).code,409)
  assert.deepEqual(await counts(),base)
  console.log('PASS simultaneous buyer decisions, duplicate quotes and accepts, one hold, one cancellation release')
  const revised=await request()
  const old=await quote(revised,kinds[0],products[0])
  const simultaneous=await Promise.all([
    quote(revised,kinds[0],products[0],{previous:old.last.id,goods:40000}),
    decide(revised,'accept',old.last.id)
  ])
  assert.deepEqual(simultaneous.map(x=>x.code).sort(),[200,409])
  await decide(revised,'cancel')
  assert.deepEqual(await counts(),base)
  const exact=await request()
  const first=await Promise.all(kinds.map((k,i)=>quote(exact,k,products[i],{exact:true})))
  assert.deepEqual(first.map(o=>o.code).sort(),[200,409])
  assert(!JSON.stringify(first).includes(exact.secret))
  assert.equal((await decide(exact,'read')).until-(await decide(exact,'read')).expires,-23*3600000)
  advance(3600001)
  assert.equal((await decide(exact,'read')).status,'open')
  assert.deepEqual(await counts(),base)
  assert.equal((await quote(exact,kinds[0],products[0],{exact:true})).code,409)
  const bad=await post([line(products[0].name,5),line(products[0].name,5)])
  assert.equal((await quote(bad,'general',products[0],{ids:[products[0].publicId,products[0].publicId],exact:true})).code,409)
  assert.deepEqual(await counts(),base)
  const last=products[0],qty=last.qty-last.reserved
  const requests=await Promise.all([1,2].map(()=>post([line(last.name,qty)])))
  const results=await Promise.all(requests.map(r=>quote(r,'general',last,{exact:true})))
  assert.deepEqual(results.map(x=>x.code).sort(),[200,409])
  await decide(requests[results.findIndex(x=>x.code===200)],'cancel')
  const delivery=await post([line(last.name)],{ride:1,all:1,limit:100000})
  assert.equal((await quote(delivery,'general',last,{exact:true})).code,200)
  const {winner:w}=await decide(delivery,'read')
  assert.equal(w.goods+w.fee,100000)
  await decide(delivery,'cancel')
  assert.deepEqual(await counts(),base)
  const timed=await request()
  const bid=await quote(timed,kinds[0],products[0])
  advance(2*3600000+1)
  assert.equal((await decide(timed,'accept',bid.last.id)).code,409)
  advance(24*3600000)
  assert.equal((await decide(timed,'read')).status,'expired')
  assert.deepEqual(await counts(),base)
  console.log('PASS quote revision versus acceptance, expired offer and request')
  console.log('PASS racing exact matches, expiry, stale retry, cumulative demand, competing buyers, delivery budget')
}
async function ui(browser){
  const m=await browser.newPage({viewport:{width:375,height:812}})
  const c=await browser.newPage({viewport:{width:375,height:812}})
  const errors=[]
  for(const p of [c,m]){
    p.setDefaultTimeout(11000)
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  }
  const click=k=>c.locator('[data-do^="'+k+'"]:visible').first().click()
  const lost=async(p,op)=>{
    let dropped=false
    await p.route('**/api/bargains',async route=>{
      if(dropped||route.request().postDataJSON().op!==op)return route.fallback()
      dropped=true
      await route.fetch()
      await route.abort()
    })
    return ()=>assert(dropped)
  }
  const product=(await read('electronics')).products[0]
  await m.goto(shop+'/business/#electronics')
  await m.locator('nav [data-page=bargain]').click()
  await c.goto(buyer+'/#auth')
  await click('signin')
  await c.waitForFunction(()=>S.sharedCatalogue&&S.user)
  await c.goto(buyer+'/#product/'+product.publicId)
  await c.getByRole('link',{name:'Start a Bargain',exact:true}).first().click()
  await c.locator('[name=budget]').fill('399')
  await c.locator('#draft button:not([type=button])').click()
  const posted=await lost(c,'post')
  await click('post:')
  await c.waitForFunction(()=>page==='request')
  posted()
  const form=m.locator('form.bid')
  await form.waitFor()
  assert.equal(await form.count(),1)
  await form.locator('[name=goods]').fill('450,50')
  const another=await post([line(product.name)])
  await m.waitForFunction(()=>document.querySelectorAll('.bid').length===2)
  assert.equal(await m.evaluate(()=>document.activeElement.name),'goods')
  assert.equal(await m.evaluate(()=>document.activeElement.value),'450,50')
  await decide(another,'cancel')
  await m.waitForFunction(()=>document.querySelectorAll('.bid').length===1)
  await m.reload()
  await m.locator('nav [data-page=bargain]').click()
  await form.waitFor()
  assert.equal(await form.locator('[name=goods]').inputValue(),'450,50')
  const quoted=await lost(m,'quote')
  await form.locator('[type=submit]').click()
  await c.locator('a[href^="#offer/"]').first().waitFor()
  quoted()
  assert.equal((await read('electronics')).products[0].reserved,product.reserved)
  await c.getByText('Review counteroffer').first().click()
  await c.context().setOffline(true)
  await c.waitForFunction(()=>!navigator.onLine)
  await c.context().setOffline(false)
  await c.waitForFunction(()=>navigator.onLine)
  const accepted=await lost(c,'accept')
  await click('accept:')
  await c.waitForFunction(()=>S.requests[0].status==='reserved')
  accepted()
  assert.equal((await read('electronics')).products[0].reserved,product.reserved+1)
  await c.waitForFunction(()=>page==='request')
  await c.reload()
  await c.goto(buyer+'/#request/'+await c.evaluate(()=>S.requests[0].id))
  await click('handoff:')
  await c.locator('.checkout-pay-action').waitFor()
  let lostPayment=false
  await c.route('**/api/checkout',async route=>{
    if(lostPayment||route.request().postDataJSON().op!=='pay')return route.continue()
    lostPayment=true
    await route.fetch()
    await route.abort()
  })
  await click('pay:')
  await c.waitForFunction(()=>S.hold?.payment==='unknown')
  assert(lostPayment)
  await c.reload()
  await click('reconcile:')
  await c.waitForFunction(()=>page==='confirmation')
  const db=await read('electronics')
  assert.equal(db.orders.filter(o=>o.bargain).length,1)
  assert.equal(db.orders[0].goods,45050)
  assert.equal(db.products[0].reserved,product.reserved+1)
  assert.equal(await c.evaluate(()=>S.orders[0].goods),45050)
  for(const p of [c,m])assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  assert.deepEqual(errors,[])
  console.log('PASS product → post → merchant draft reload → quote → reconnect → accept → checkout, four lost responses, one order')
}
async function main(){
  let now=Date.now(),browser
  const stop=await run(true,()=>now)
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM})
    await ui(browser)
    await browser.close()
    await race(ms=>now+=ms)
  }finally{await browser?.close();await stop()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
