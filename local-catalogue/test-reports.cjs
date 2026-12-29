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
async function main(){
 const close=await run(true)
 let b
 try{
   b=await chromium.launch({executablePath:process.env.CHROMIUM})
   for(const [kind,m] of Object.entries({fashion:1,furniture:0,hardware:4,electronics:3,general:6})){
      const full=kind==='fashion',dir=full&&process.env.REPORT_SHOTS
      const p=await b.newPage({viewport:{width:full?390:320,height:844},...(dir?{recordVideo:{dir}}:{})})
      const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(8000)
      const row=await read(kind),product=row.shop.products[0],token=randomUUID()
      const goods=Math.round(product.price*100)
      const basket={op:'hold',token,groups:[{kind,m,lines:[{id:product.publicId,amount:goods,qty:1}],goods,ride:false,fee:0}]}
      assert.equal((await checkout(basket)).state,'held')
      const id=(await checkout({op:'pay',token})).orders[0].id
      for(const from of ['Paid · demo','Accepted','Preparing','Ready'])assert.equal((await act({kind,id,from})).code,200)
      const open={op:'support',task:'open',token,id,reason:'Request a refund',details:'Small scratch on the side.'}
      const caseId=(await checkout(open)).orders[0].cases[0].id
      assert.equal((await act({kind,id,action:'support',task:'approve',caseId,revision:1,target:5025,previous:0})).code,200)
      const snapshot=await read(kind)
      await p.goto(admin+'/business/#'+kind);await p.locator('nav [data-page=reports]').click()
      const shot=async n=>{
        if(dir)await p.waitForTimeout(650)
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        if(dir)await p.screenshot({path:dir+'/afterReport'+n+'.png'})
      }
      await p.waitForFunction(total=>document.querySelector('[data-sales]')?.textContent===money(total/100),goods)
      await shot('Sales')
      const available=snapshot.shop.products.reduce((n,p)=>n+p.qty-p.reserved,0)
      assert.equal(await p.locator('.report-stock .report-line b').first().textContent(),available+(available===1?' unit':' units'))
      const expected=goods-5025-Math.round((goods-5025)*.05)
      const formatted=n=>p.evaluate(c=>money(c/100),n)
      assert.equal(await p.locator('[data-sales]').textContent(),await formatted(goods))
      assert.equal(await p.locator('.report-breakdown > .net b').textContent(),await formatted(expected))
      assert.equal(await p.locator('.deduct b').textContent(),'− '+await formatted(5025))
      await p.locator('.profit summary').click()
      const cost=p.locator('#report-cost')
      assert.equal(await p.locator('.profit output').textContent(),'')
      await cost.fill('300,00')
      await p.locator('.profit').evaluate(e=>e.scrollIntoView({block:'center'}))
      assert.equal(await p.locator('output b').last().textContent(),await formatted(Math.abs(expected-30000)))
      await shot('Profit')
      await cost.fill('999999');assert(await p.locator('output .loss').isVisible())
      await cost.fill('-2');assert.equal(await p.locator('output b').count(),0)
      await cost.fill('300')
      await p.locator('.report-side summary').first().click()
      await p.locator('.report-side summary').last().click()
      await p.locator('.report-sale').getByText(id).waitFor()
      await p.locator('.report-stock').evaluate(e=>e.scrollIntoView({block:'end'}));await shot('Stock')
      const period=p.locator('#report-period')
      await p.emulateMedia({reducedMotion:'reduce'})
      await period.selectOption('yesterday')
      assert.equal(await p.locator('.report-split').evaluate(el=>getComputedStyle(el).animationName),'none')
      assert.equal(await p.locator('[data-sales]').textContent(),await formatted(0))
      assert.equal(await p.locator('#report-cost').count(),0)
      for(const key of ['today','week','month','custom']){
        await period.selectOption(key)
        assert.equal(await p.locator('[data-sales]').textContent(),await formatted(goods))
      }
      await p.locator('#report-from').fill('2099-01-01')
      assert.equal(await p.locator('.report-sale').count(),0)
      await p.locator('.report-grid [role=status]').waitFor()
      await period.selectOption('today')
      await p.locator('.report-stock button').click()
      await p.waitForFunction(()=>page==='stock')
      await p.locator('nav [data-page=reports]').click()
      assert.equal(await period.inputValue(),'today')
      await period.selectOption('all')
      await p.locator('.profit summary').click()
      await cost.fill('300')
      await p.evaluate(()=>scrollTo(0,0))

      await p.setViewportSize({width:1366,height:920});await shot('Wide')
      assert.deepEqual(await read(kind),snapshot)
      assert.deepEqual(errors,[]);await p.close()
      if(dir)await p.video().saveAs(dir+'/afterReport.webm')
      console.log('PASS',kind,'net sales, fees, refunds, profit and loss, date filters, stock link, phone and desktop')
    }
  }finally{await b?.close();await close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
