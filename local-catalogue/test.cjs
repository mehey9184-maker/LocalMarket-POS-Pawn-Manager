'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const run=require('./fixture-server.cjs')
const admin='http://127.0.0.1:4792', client='http://127.0.0.1:4791'
const shops=()=>fetch(admin+'/api/shops').then(r=>r.json())
const catalogue=()=>fetch(client+'/api/catalogue').then(r=>r.json())
const fashion=rows=>rows.find(r=>r.kind==='fashion').products
async function test(){
  const close=await run(true)
  let browser
  try{
    const all=await shops(), rows=await catalogue()
    assert.equal(all.length,5)
    const ids=new Set()
    for(const {kind,shop} of all){
      const row=rows.find(r=>r.kind===kind)
      assert.deepEqual(Object.keys(row).sort(),['color','hours','kind','mark','name','open','products','status','tagline'])
      assert.deepEqual(row.products,shop.products.filter(p=>p.published).map(p=>({
        id:p.publicId,sku:p.id,name:p.name,image:p.image,variant:p.variant,
        available:p.qty-p.reserved,cents:Math.round(p.price*100)
      })))
      for(const p of row.products){assert(!ids.has(p.id));ids.add(p.id)}
    }
    const url=client+'/api/catalogue'
    const tag=(await fetch(url)).headers.get('etag')
    assert.equal((await fetch(url,{headers:{'If-None-Match':tag}})).status,304)
    assert.equal((await fetch(url,{method:'PUT'})).status,405)
    assert.equal((await fetch(client+'/api/shops')).status,404)
    const item=all.find(r=>r.kind==='hardware')
    const put=body=>fetch(admin+'/api/shops/hardware',{method:'PUT',
      headers:{Origin:admin,'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.status)
    const bad=structuredClone(item)
    bad.shop.products[0].qty=-1
    assert.equal(await put(bad),422)
    assert.deepEqual((await Promise.all([put(item),put(item)])).sort(),[200,409])
    console.log('PASS five shop projections, '+ids.size+' IDs, stock, privacy, cache, invalid and competing saves')
    browser=await chromium.launch({executablePath:process.env.CHROMIUM})
    const m=await browser.newPage(), c=await browser.newPage({viewport:{width:360,height:780}})
    const errors=[]
    for(const p of [m,c]){
      p.setDefaultTimeout(8500)
      p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
    }
    const nav=key=>m.locator('nav [data-page="'+key+'"]').first().click()
    async function change(action,index,fields){
      const response=m.waitForResponse(r=>r.request().method()==='PUT')
      await m.locator('[data-act="'+action+'"][data-id="'+index+'"]').first().click()
      if(fields){
        for(const [key,value] of Object.entries(fields))await m.locator('#demoform [name='+key+']').fill(value)
        await m.locator('#demoform [type=submit]').click()
      }
      assert.equal((await response).status(),200)
      await m.waitForFunction(()=>!app.inert)
    }
    await m.goto(admin+'/business/#fashion')
    await nav('catalogue')
    await c.goto(client+'/#product/'+fashion(rows)[0].id)
    await c.waitForFunction(n=>publicList().length===n,ids.size)
    const variants=c.locator('[name=sharedSku]')
    await variants.waitFor()
    assert.equal(await variants.locator('option').count(),2)
    await change('variant',0,{variant:'UK 10 & blue',price:'730.25',qty:'2'})
    assert.equal(fashion(await catalogue()).length,2)
    await change('variant',0,{variant:'UK 11',price:'740',qty:'0'})
    await change('toggle',4)
    const empty=fashion(await catalogue()).find(p=>p.sku==='LM-0005')
    await variants.selectOption(String(empty.id))
    await c.waitForFunction(id=>route==='product/'+id && document.body.innerText.includes('Sold out'),empty.id)
    assert.equal(await c.locator('#add').count(),0)
    console.log('PASS published zero stock variant cannot be added')
    await change('toggle',3)
    const id=fashion(await catalogue())[2].id
    await variants.selectOption(String(id))
    await c.waitForFunction(id=>route==='product/'+id,id)
    await c.locator('#add button').click()
    await c.locator('dialog a[href="#cart"]').click()
    await c.waitForFunction(()=>route==='cart')
    assert.deepEqual(await c.evaluate(()=>[S.cart[0].id,S.cart[0].amount]),[id,73025])
    console.log('PASS draft hidden, publish, select new SKU, add to basket')
    await c.context().setOffline(true)
    await change('price',3,{price:'741.10'})
    await nav('stock')
    await change('receive',3,{qty:'4',reference:'TEST-001'})
    await c.waitForTimeout(2200)
    assert.equal(await c.evaluate(id=>prod(id).stock,id),2)
    await c.context().setOffline(false)
    const approve=c.locator('[data-do^="approvePrice:"]')
    await approve.waitFor()
    assert.deepEqual(await c.evaluate(id=>[prod(id).stock,prod(id).price,S.cart[0].amount],id),[6,74110,73025])
    await approve.click()
    await c.waitForFunction(()=>S.cart[0].amount===74110)
    console.log('PASS offline, reconnect, receiving stock, price approval')
    await nav('catalogue')
    await change('toggle',3)
    await c.waitForFunction(id=>!prod(id),id)
    assert.equal(await c.evaluate(()=>S.cart.length),1)
    await change('toggle',3)
    await c.waitForFunction(id=>prod(id)?.stock===6,id)
    await m.reload()
    await m.waitForFunction(()=>state?.products[3]?.qty===6)
    await c.reload()
    await c.waitForFunction(id=>prod(id)?.price===74110 && S.cart[0]?.id===id,id)
    assert.deepEqual(errors,[])
    console.log('PASS unlist, relist, retain basket, reload both apps')
  }finally{await browser?.close();await close()}
}
test().catch(err=>{console.error(err);process.exit(1)})
