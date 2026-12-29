'use strict'
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {chromium}=require('playwright')
const run=require('./fixture-server.cjs')
const {api,client,merchant,kind,shops,drop}=require('./test-chat.cjs')
const pdf=Buffer.from('%PDF-1.4\n% synthetic fixture\n%%EOF')
async function races(){
  for(const {kind} of await shops()){
    const buyer=randomUUID()
    const x={op:'send',kind,context:'shop/'+kind,buyer,key:randomUUID(),text:'PDF document',
      file:{data:pdf.toString('base64'),mime:'application/pdf'}}
    const batch=await Promise.all(Array.from({length:5},()=>api(client,x)))
    const thread=batch[0][1].id,id=batch[0][1].messages[0].file.id
    for(const [code,t] of batch){
      assert.equal(code,200)
      assert.equal(t.messages.length,1)
      assert.equal(t.messages[0].file.id,id)
      assert(!JSON.stringify(t).includes(x.file.data))
    }
    const file={op:'file',thread,id,kind}
    assert.equal((await api(client,{...file,buyer:randomUUID()}))[0],404)
    assert.equal((await api(merchant,file))[1].data,x.file.data)
    const changed=data=>({...x,file:{...x.file,data:Buffer.from(data).toString('base64')}})
    assert.equal((await api(client,changed('%PDF-1.4 other')))[0],409)
    assert.equal((await api(client,changed('fake')))[0],422)
    assert.equal((await api(client,changed('%PDF-'+'z'.repeat(1048576))))[0],422)
    const reply={op:'send',kind,thread,key:randomUUID(),text:'Received',reply:{from:'buyer',key:x.key,text:'Fake'}}
    const results=await Promise.all([api(merchant,reply),api(merchant,reply)])
    for(const [code,t] of results){
      assert.equal(code,200);assert.equal(t.messages.length,2)
      assert.equal(t.messages[1].reply.text,x.text)
    }
    assert.equal((await api(merchant,{...reply,reply:undefined}))[0],409)
    assert.equal((await api(merchant,{...reply,key:randomUUID(),reply:{from:'buyer',key:randomUUID()}}))[0],404)
    await api(client,{op:'block',kind,buyer,blocked:true})
    assert.equal((await api(merchant,file))[0],403)
  }
  console.log('PASS all five shops, concurrent files and replies, changed bytes, invalid/oversize, access, blocks and quoted source')
}
async function ui(browser){
  const c=await browser.newPage({viewport:{width:375,height:812}})
  const m=await browser.newPage({viewport:{width:320,height:812}})
  const errors=[]
  for(const p of [c,m]){
    p.setDefaultTimeout(12000)
    p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
  }
  const product=(await shops()).find(r=>r.kind===kind).shop.products[0]
  const click=k=>c.locator('[data-do^="'+k+'"]:visible').first().click()
  await m.goto(merchant+'/business/#electronics')
  await m.locator('[data-page=chat]').click()
  await c.goto(client+'/#auth')
  await click('signin')
  await c.waitForFunction(()=>S.sharedCatalogue&&S.user)
  await c.goto(client+'/#product/'+product.publicId)
  await click('chat:')
  await c.locator('#send input').fill('Can I see the packaging?')
  await c.locator('#send button').click()
  await m.locator('.lc-row em').waitFor()
  async function search(p){
    const bar=p.locator('.lc-filter')
    await bar.locator('button').click()
    await bar.locator('input').fill('missing')
    await bar.getByText(/No matches/).waitFor()
    await bar.locator('input').fill('packaging')
    await p.locator('.lc-match').first().waitFor()
    await bar.locator('button').click()
    await bar.locator('input').fill('')
    await p.locator('.lc-row').first().click()
  }
  await search(m)
  await c.locator('.lc-head a').first().click()
  await m.locator('[data-reply]').first().click()
  await m.locator('#chat-reply input').fill('Yes, I can show you.')
  await m.locator('#chat-reply button').click()
  await c.locator('.lc-row em').waitFor()
  await search(c)
  await c.locator('blockquote').getByText(/packaging/).waitFor()
  await c.locator('[data-reply]').last().click()
  await c.locator('#send input').fill('Thank you!')
  await c.locator('#send button').click()
  await m.locator('blockquote').filter({hasText:'Yes, I can'}).waitFor()
  console.log('PASS search, unread filter and quoted replies in both apps')
  const choose=async(p,name,mimeType,buffer)=>{
    await p.locator('.lc-attach').click()
    await p.locator('.lc-file input').setInputFiles({name,mimeType,buffer})
    await p.locator('.lc-upload').waitFor()
  }
  const close=p=>p.locator('.lc-file [aria-label=Close]').click()
  const upload=p=>p.locator('.lc-upload').click()
  const image=await m.locator('.lc-card img').screenshot()
  await choose(m,'product.png','image/png',image)
  await m.context().setOffline(true)
  await m.waitForFunction(()=>!navigator.onLine)
  await upload(m)
  await m.locator('.lc-upload').getByText('Retry send').waitFor()
  await close(m)
  await m.context().setOffline(false)
  await m.reload()
  await m.locator('[data-page=chat]').click()
  await m.locator('.lc-row').first().click()
  await m.locator('.lc-attach').getByText(/Retry file/).click()
  const lost=await drop(m)
  await upload(m)
  await m.locator('.lc-file p').getByText(/unconfirmed/).waitFor()
  lost()
  await upload(m)
  await m.locator('.lc-file').waitFor({state:'hidden'})
  await c.locator('[data-file]').click()
  await c.waitForFunction(()=>document.querySelector('.lc-file img')?.naturalWidth>0)
  await close(c)
  await choose(c,'sample.pdf','application/pdf',pdf)
  const lostPDF=await drop(c)
  await upload(c)
  await c.locator('.lc-file p').getByText(/unconfirmed/).waitFor()
  lostPDF()
  await upload(c)
  await c.locator('.lc-file').waitFor({state:'hidden'})
  await m.locator('[data-file]').last().waitFor()
  await m.locator('.lc-msg').filter({hasText:'PDF document'}).locator('[data-file]').click()
  await m.locator('.lc-file [download]').waitFor()
  await close(m)
  console.log('PASS offline photo, reload, dropped upload response and retry, photo decoding and PDF download link')
  await c.locator('.lc-attach').click()
  await c.locator('.lc-record').click()
  await c.locator('.lc-record').getByText('Stop and review').waitFor()
  await c.waitForTimeout(900)
  await c.locator('.lc-record').click()
  await c.locator('.lc-file audio').waitFor()
  await upload(c)
  await m.locator('.lc-msg').filter({hasText:'Voice note'}).locator('[data-file]').click()
  await m.waitForFunction(()=>document.querySelector('.lc-file audio')?.readyState>=2)
  await close(m)
  for(const [p,name] of [[c,'customer'],[m,'merchant']]){
    assert.equal(await p.locator('[data-file]').count(),3)
    for(const size of ['mobile','desktop']){
      if(size==='desktop')await p.setViewportSize({width:1366,height:850})
      await p.waitForTimeout(300)
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      if(process.env.CHAT_SHOTS)await p.screenshot({path:process.env.CHAT_SHOTS+'/'+name+'-media-'+size+'.png'})
    }
  }
  assert.deepEqual(errors,[])
  console.log('PASS simulated microphone recording, receiving audio decodes, three files each, mobile and desktop')
}
async function main(){
  const close=await run(true)
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
    await ui(browser)
    await browser.close()
    await races()
  }finally{await browser?.close();await close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
