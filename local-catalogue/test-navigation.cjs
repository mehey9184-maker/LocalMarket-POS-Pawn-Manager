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
      await p.locator('.inventory-line [data-act=receive]').first().click()
      await p.locator('#demoform').waitFor()
      await p.locator('#cancel').click()
      console.log('PASS',width,'labelled navigation, tasks, stock fit, one-tap receiving, error focus and retained inputs')
    }
    assert.deepEqual(errors,[])
  }finally{await browser?.close();await close()}
}
main().catch(e=>{console.error(e);process.exit(1)})
