'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const run=require('./server.cjs')
async function main(){
  const close=await run(true)
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM})
    const errors=[]
    const p=await browser.newPage()
    p.setDefaultTimeout(9000)
    p.on('pageerror',e=>errors.push(e.message))
    const customer='http://127.0.0.1:4791/'
    const admin='http://127.0.0.1:4792/business/'
    async function fit(selector){
      const result=await p.evaluate(selector=>{
        const el=document.querySelector(selector)
        return [el.clientWidth,el.scrollWidth,innerWidth,document.documentElement.scrollWidth]
      },selector)
      assert(result[0]>0 && result[0]>=result[1] && result[2]>=result[3],selector+' '+result)
    }
    for(const width of [320,375,390,730,768,900,1024,1366]){
      await p.setViewportSize({width,height:812})
      await p.goto(customer)
      await p.waitForFunction(()=>S.sharedCatalogue)
      await fit('header nav')
      const visible=await p.locator('header a.nav:visible').evaluateAll(links=>links.map(a=>[
        a.innerText.trim(),a.offsetWidth,a.offsetHeight,!!a.querySelector('svg path')]))
      for(const [name,w,h,icon] of visible)assert(name&&w>=44&&h>=44&&icon,JSON.stringify({name,w,h,width}))
      await p.locator('nav a[href="#orders"]:visible').click()
      await p.waitForFunction(()=>page==='orders'||page==='auth')
      await p.goto(admin+'#choose')
      await p.locator('[data-type=fashion]').click()
      await fit('.sales')
      assert.equal(await p.locator('.sales strong').innerText(),await p.evaluate(()=>money(0)))
      assert.deepEqual(await p.locator('.sales-counts span').allTextContents(),['0 completed','1 in progress','1 unpaid'])
      await p.locator('.sales [data-page=reports]').click()
      await p.locator('.work .panel').getByText('Completed sales by method').waitFor()
      await fit('.metrics')
      await p.locator('nav [data-page=overview]').click()
      assert.equal(await p.locator('nav button .glyph').count(),10)
      await fit('.side nav')
      assert(await p.locator('nav button').evaluateAll(els=>els.every(el=>el.offsetHeight>=44&&el.scrollWidth<=el.clientWidth)))
      await p.locator('.job[data-page=orders]').click()
      await p.locator('.ordercards').waitFor()
      await fit('.ordercards')
      assert(await p.locator('.workflow-actions button svg').count()>0)
      await p.locator('.ordercards [data-page=support]').first().click()
      assert.equal(await p.locator('#support-order').inputValue(),await p.evaluate(()=>state.orders[0].id))
      await fit('.panel:has(#support-order)')
      await p.locator('nav [data-page=stock]').click()
      await fit('.inventory')
      await p.locator('.inventory [data-act=receive]').first().click()
      await p.locator('#demoform [name=supplier]').fill('   ')
      await p.locator('#demoform [name=qty]').fill('4')
      await p.locator('#demoform [type=submit]').click()
      assert.deepEqual(await p.evaluate(()=>[document.activeElement.name,document.querySelector('#demoform [name=qty]').value]),['supplier','4'])
      await p.locator('#cancel').click()
      await p.locator('nav [data-page=overview]').click()
      const lowest=await p.evaluate(()=>state.products.slice().sort((a,b)=>available(a)-available(b))[0].id)
      await p.locator('.inventory-line [data-act=receive]').first().click()
      assert((await p.locator('.modal .sku-name').innerText()).includes(lowest))
      await p.locator('#demoform').waitFor()
      await p.locator('#cancel').click()
      console.log('PASS',width,'labelled navigation, tasks, stock fit, one-tap receiving, error focus and retained inputs')
    }
    const totals=await p.evaluate(()=>salesSummary([
      {status:'Collected',price:24.50,qty:2},
      {status:'Delivered',connected:true,goods:5001,fee:6900},
      {status:'Collected',bargain:true,price:10,qty:3},
      ...['Cancelled','Rejected','Pending payment','Accepted','Ready'].map(status=>({status,price:500,qty:5}))
    ]))
    assert.deepEqual(totals,{counts:[3,2,1],total:109.01})
    for(const kind of ['general','electronics','fashion','furniture','hardware']){
      await p.locator('.mast [data-act=choose]').click()
      await p.locator('[data-type="'+kind+'"]').click()
      await p.locator('.sales').waitFor()
      const checks=await p.evaluate(()=>{
        const demo={...state.orders[0],id:'CHECK-STATUS'}
        const original=state.orders
        const result=[]
        try{
          for(const status of ['Paid · demo','Ready','Handed to LocalRide','Preparing']){
            state.orders=[original[1],{...demo,connected:true,status,cancellation:status==='Preparing'?{state:'Pending'}:null}]
            const el=document.createElement('div')
            el.innerHTML=overview()
            const job=el.querySelector('.job[data-page=orders]')
            result.push([job.querySelector('span').textContent,job.dataset.focus])
          }
        }finally{state.orders=original}
        return result
      })
      assert.deepEqual(checks,['Orders to accept','Ready for handover','Track deliveries','Cancellation requests'].map(label=>[label,'1']))
    }
    console.log('PASS five shops, action targets, sorted SKU, merchandise totals and payment exclusions')
    assert.deepEqual(errors,[])
  }finally{await browser?.close();await close()}
}
main().catch(e=>{console.error(e);process.exit(1)})
