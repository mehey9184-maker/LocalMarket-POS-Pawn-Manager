'use strict'
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {chromium}=require('playwright')
const run=require('./fixture-server.cjs')
const merchant='http://127.0.0.1:4792',client='http://127.0.0.1:4791'
const kind='electronics'
const shops=()=>fetch(merchant+'/api/shops').then(r=>r.json())
async function api(origin,body,url='/api/chat'){
  const res=await fetch(origin+url,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
  return [res.status,await res.json()]
}
async function races(){
  const before=await shops()
  for(const {kind,shop} of before){
    const buyer=randomUUID(),key=randomUUID()
    const x={op:'send',buyer,kind,key,text:'Can I collect?',context:'product/'+shop.products[0].publicId}
    const sent=await Promise.all(Array.from({length:6},()=>api(client,x)))
    const thread=sent[0][1].id
    for(const [code,row] of sent){
      assert.equal(code,200);assert.equal(row.id,thread);assert.equal(row.messages.length,1)
    }
    assert.equal((await api(client,{...x,text:'Changed'}))[0],409)
    const reply={kind,thread,key:randomUUID(),op:'send',text:'After the ready notice.'}
    const replies=await Promise.all([api(merchant,reply),api(merchant,reply)])
    for(const [code,row] of replies){assert.equal(code,200);assert.equal(row.messages.length,2)}
    const other=kind==='general'?'fashion':'general'
    assert.equal((await api(merchant,{...reply,kind:other}))[0],404)
    assert.deepEqual((await api(client,{op:'list',buyer:randomUUID()}))[1],[])
    assert(!JSON.stringify((await api(merchant,{op:'list',kind}))[1]).includes(buyer))
    assert.equal((await api(client,{...x,kind:other}))[0],404)
    for(const text of ['pay me','www.example.com','012 345 6789','a@b',' ','a'.repeat(301)])
      assert.equal((await api(merchant,{...reply,text}))[0],422)
    await api(client,{op:'block',buyer,kind,blocked:true})
    assert.equal((await api(merchant,{...reply,key:randomUUID()}))[0],403)
    assert.equal((await api(client,{...x,key:randomUUID()}))[0],403)
    await api(client,{op:'block',buyer,kind,blocked:false})
    assert.equal((await api(merchant,{...reply,key:randomUUID()}))[0],200)
  }
  assert.deepEqual(await shops(),before)
  console.log('PASS five shop types, concurrent retries, changed payload, block/unblock, isolated lists, contact filters, unchanged shop snapshots')
}
async function drop(page){
  let dropped=false
  await page.route('**/api/chat',async route=>{
    if(dropped||route.request().postDataJSON().op!=='send')return route.continue()
    dropped=true
    await route.fetch()
    await route.abort()
  })
  return ()=>assert(dropped)
}
async function ui(browser){
  const c=await browser.newPage({viewport:{width:375,height:812}})
  const m=await browser.newPage({viewport:{width:320,height:812}})
  const errors=[]
  for(const p of [m,c]){
    p.setDefaultTimeout(10000)
    p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
  }
  const product=(await shops()).find(r=>r.kind===kind).shop.products[0]
  const go=async hash=>{await c.goto(client+'/#'+hash);await c.waitForFunction(h=>route===h,hash)}
  const click=k=>c.locator('[data-do^="'+k+'"]:visible').first().click()
  const msg=c.locator('#send input'),reply=m.locator('#chat-reply input')
  const send=async text=>{await msg.fill(text);await c.locator('#send button').click()}
  const answer=async text=>{
    await reply.fill(text)
    await m.locator('#chat-reply button').click()
    await c.locator('[role=log]').getByText(text,{exact:false}).waitFor()
  }
  const open=async text=>m.locator('[data-open-chat]').filter({hasText:text}).click()
  const back=()=>m.locator('#chat-back').click()
  await m.goto(merchant+'/business/#electronics')
  await m.locator('[data-page=chat]').click()
  await go('auth')
  await click('signin')
  await c.waitForFunction(()=>S.sharedCatalogue&&S.user)
  await go('product/'+product.publicId)
  await click('chat:')
  await msg.fill('Is black available?')
  await c.reload()
  assert.equal(await msg.inputValue(),'Is black available?')
  const lost=await drop(c)
  await send('Is black available?')
  await c.locator('.lc-msg.mine small').filter({hasText:'Delivered'}).waitFor()
  assert.equal(await c.locator('.lc-msg.mine small').filter({hasText:'Read'}).count(),0)
  assert.equal(await m.locator('.lc-row em').first().textContent(),'1')
  await open('Is black available?')
  await c.locator('.lc-msg.mine small').filter({hasText:'Read'}).waitFor()
  await m.locator('[data-quick]').first().click()
  assert((await reply.inputValue()).includes('available'))
  assert.equal(await m.locator('.lc-msg.mine').count(),0)
  await reply.fill('')
  await c.locator('.lc-typing').waitFor()
  assert.equal(await c.locator('.lc-typing i').count(),3)
  await c.context().setOffline(true)
  await c.locator('.lc-typing').waitFor({state:'detached'})
  await c.context().setOffline(false)
  await c.waitForFunction(()=>navigator.onLine)
  console.log('PASS delivered before opening, read on open, quick reply and typing')
  lost()
  await msg.fill('Keep this draft')
  await msg.focus()
  const lostReply=await drop(m)
  await answer('Black is available.')
  lostReply()
  assert.equal(await msg.inputValue(),'Keep this draft')
  assert.equal(await c.evaluate(()=>document.activeElement.name),'msg')
  await m.waitForFunction(()=>!document.querySelector('#chat-reply input').value)
  await c.reload()
  await c.locator('#send').waitFor()
  assert.equal(await c.locator('[role=log] .bubble').count(),2)
  await c.context().setOffline(true)
  await c.waitForFunction(()=>!navigator.onLine)
  await send('Can I see it?')
  await c.context().setOffline(false)
  await c.waitForFunction(()=>navigator.onLine)
  await send('Can I see it?')
  await m.locator('[role=log]').getByText('Can I see it?',{exact:true}).waitFor()
  await reply.fill('Reply draft')
  await m.reload()
  await m.locator('[data-page=chat]').click()
  await open('Can I see it?')
  assert.equal(await reply.inputValue(),'Reply draft')
  const threadHash=await c.evaluate(()=>route)
  await c.locator('.lc-head summary').click()
  await click('block:')
  await m.getByText('Messaging unavailable.',{exact:true}).waitFor()
  await go('settings')
  await click('unblock:')
  await reply.waitFor()
  await m.context().setOffline(true)
  await m.waitForFunction(()=>!navigator.onLine)
  await m.locator('#chat-reply button').click()
  await m.getByText('Retry reply',{exact:true}).waitFor()
  await m.context().setOffline(false)
  await m.reload()
  await m.locator('[data-page=chat]').click()
  await open('Can I see it?')
  await m.getByText('Retry reply',{exact:true}).click()
  await c.locator('a[href="#messages"] .count').first().waitFor({state:'attached'})
  await go(threadHash)
  await c.locator('[role=log]').getByText('Reply draft',{exact:false}).first().waitFor()
  await m.locator('#lc-share').click()
  await m.locator('[data-share]').first().click()
  await c.locator('.lc-share a').waitFor()
  for(const [p,who] of [[m,'merchant'],[c,'customer']]){
    if(process.env.CHAT_SHOTS)await p.screenshot({path:process.env.CHAT_SHOTS+'/'+who+'-mobile.png'})
    await p.setViewportSize({width:1366,height:850})
    assert(await p.locator('.lc-list').isVisible())
    assert(await p.locator('.lc-pane').isVisible())
    await p.waitForFunction(()=>{
      const log=document.querySelector('.lc-stream [role=log]')
      return log.scrollHeight-log.scrollTop-log.clientHeight<24
    })
    if(process.env.CHAT_SHOTS)await p.screenshot({path:process.env.CHAT_SHOTS+'/'+who+'-desktop.png'})
  }
  await back()
  console.log('PASS block, unblock from Settings, offline shop reply, reload, retry and unread badge')
  console.log('PASS two lost responses after commit, persisted drafts, focus, offline then reconnect')
  await go('new?item='+product.publicId)
  await c.locator('#draft button:not([type=button])').click()
  await click('post:')
  await c.waitForFunction(()=>page==='request')
  const id=await c.evaluate(()=>S.requests[0].id)
  const quote=async(previous,goods)=>(await api(merchant,{kind,id,op:'quote',round:0,previous,goods,ids:[product.publicId],exact:false},'/api/bargains'))[1].last
  const first=await quote(null,45000)
  await click('chat:')
  await send('First offer question')
  await open('First offer question')
  for(const p of [m,c]){
    await p.locator('.lc-negotiation').waitFor()
    assert.equal(await p.locator('.lc-amount b').innerText(),'Offer R 450.00')
    assert.equal(await p.locator('.lc-balance b').innerText(),'R 349.00 under')
  }
  const budgets=await c.evaluate(()=>[false,true].map(all=>{
    const el=document.createElement('div')
    el.innerHTML=ChatRoom.card({context:'request/demo',card:{goods:45000,fee:7000,limit:50000,all,status:'pending'}},'')
    return [el.querySelector('.lc-balance b').textContent,el.querySelector('.lc-budget i').style.width]
  }))
  assert.deepEqual(budgets,[['R 50.00 under','90%'],['R 20.00 over','100%']])
  console.log('PASS offer cards on both sides, goods-only and all-in budget comparison')
  assert.match(await m.locator('.lc-offer-label').textContent(),/No stock held/)
  await m.locator('#lc-quote').click()
  await m.locator('dialog [name=goods]').fill('460')
  await m.locator('dialog [type=submit]').click()
  await m.locator('dialog').waitFor({state:'detached'})
  await answer('First terms only.')
  await back()
  await c.waitForFunction(()=>S.requests[0].offers.length===2)
  const second=await c.evaluate(()=>S.requests[0].offers[1])
  assert.equal(second.goods,46000)
  await go('request/'+id)
  await c.waitForFunction(oid=>req(id).offers.some(o=>o.id===oid),second.id)
  await click('chat:')
  await send('Revised offer question')
  await open('Revised offer question')
  await answer('These are revised terms.')
  assert.equal(await c.locator('[role=log]').getByText('First terms only.').count(),0)
  await back()
  await go('offer/'+id+'/'+second.id)
  await click('accept:')
  await click('handoff:')
  await click('pay:')
  await c.waitForFunction(()=>page==='confirmation')
  const order=await c.evaluate(()=>S.orders[0].id)
  await go('order/'+order)
  await click('chat:')
  await send('Is my order ready?')
  await open('Is my order ready?')
  await answer('Please wait for confirmation.')
  await c.locator('.lc-card').getByText('Get help').waitFor()
  await m.locator('.lc-card').getByText('View order').waitFor()
  for(const p of [m,c])assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await click('shareListing')
  await c.locator('dialog [data-do^="sendListing:"]').first().click()
  await m.locator('[role=log] .lc-share').waitFor()
  const msgs=(await api(merchant,{op:'list',kind}))[1]
  assert.deepEqual(msgs.map(t=>t.messages.length),[5,2,2,3])
  for(const t of msgs.slice(1)){
    const input={op:'send',kind,buyer:randomUUID(),key:randomUUID(),context:t.context,offer:t.offer,proof:randomUUID(),text:'test'}
    assert.equal((await api(client,input))[0],404)
  }
  const thread=msgs[3].id
  const sendMany=text=>api(merchant,{op:'send',kind,thread,key:randomUUID(),text})
  for(let i=0;i<16;i++)await sendMany('Collection details '+i)
  await c.locator('[role=log]').getByText('Collection details 15',{exact:true}).waitFor()
  const log=c.locator('.lc-stream [role=log]')
  await log.evaluate(el=>el.scrollTop=0)
  await c.locator('.lc-jump').waitFor()
  await sendMany('One more update')
  await log.getByText('One more update',{exact:true}).waitFor()
  assert.equal(await log.evaluate(el=>el.scrollTop),0)
  const latest=async()=>(await api(merchant,{op:'list',kind}))[1].find(t=>t.id===thread).messages.at(-1)
  assert(!(await latest()).read)
  await c.locator('.lc-jump').click()
  await m.locator('.lc-msg.mine').last().getByText(/Read/).waitFor()
  assert((await latest()).read)
  console.log('PASS history scroll preserved, read deferred until jump to latest')
  await m.locator('.lc-card').getByText('View order').click()
  assert.equal(await m.evaluate(()=>document.activeElement.querySelector('h2')?.textContent),order)
  assert.deepEqual(errors,[])
  console.log('PASS product, two isolated offer revisions and paid order via buyer and shop UIs, incorrect proof rejected, narrow screens')
}
async function main(){
  const close=await run(true)
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM})
    await ui(browser)
    await browser.close()
    await races()
  }finally{await browser?.close();await close()}
}
module.exports={api,client,merchant,kind,shops,drop}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
