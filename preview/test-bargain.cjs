// Run against the local business preview. Fulfil every request from this checkout.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const origin = 'https://business-review.invalid'
const csp = fs.readFileSync(path.join(__dirname,'build-review.py'),'utf8')
  .split('Content-Security-Policy: ')[1].split('\n')[0].trim()

async function run() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM})
  try {
    for (const width of [320,390,768,1440]) {
      const ctx = await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'})
      ctx.setDefaultTimeout(8000)
      const errors = []
      ctx.on('page', page => page.on('pageerror', e => errors.push(e.message)))
      await ctx.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.origin !== origin || !/^\/(business|brand)\//.test(url.pathname)) {
          errors.push(url.href)
          return route.abort()
        }
        const root = url.pathname.startsWith('/brand/') ? '../public' : '.'
        const file = path.join(__dirname,root,url.pathname,url.pathname.endsWith('/')?'index.html':'')
        return route.fulfill({path:file,headers:{'Content-Security-Policy':csp}})
      })
      const page = await ctx.newPage()
      const peer=await ctx.newPage()
      const open=async (p,type)=>{
        if(p.url()===origin+'/business/#'+type)await p.reload()
        else await p.goto(origin+'/business/#'+type)
        await p.locator('.shell.'+type).waitFor()
        await p.locator('nav [data-page=bargain]').click()
      }
      const drain=p=>p.evaluate(()=>navigator.locks.request(storageKey(type)+':decision:BR-201',()=>
        navigator.locks.request(storageKey(type)+':orders',()=>{})))
      const click=async (name,p=page)=>{
        await p.locator('[data-act="'+name+'"]').first().evaluate(el=>el.click())
        await drain(p)
      }
      const quote=async total=>{
        await click('counter')
        await page.locator('[name=offer]').fill(total)
        const preview=page.locator('#demoform [role=status]')
        const budget=await page.evaluate(()=>state.bargains[Number(document.querySelector('[data-act=counter]').dataset.id)].budget)
        const difference=Math.round(Number(total)*100)-Math.round(budget*100)
        assert.ok((await preview.innerText()).includes(difference===0?'On budget':difference>0?'above budget':'below budget'))
        assert.equal(await page.locator('#demoform [type=submit]').innerText(),'Send demo counteroffer')
        await page.locator('#demoform [type=submit]').click()
        await drain(page)
        assert.equal(await page.locator('.modal').count(),0)
      }
      const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem(storageKey(type))))
      const advance=minutes=>page.evaluate(n=>{
        const old=Date.now
        Date.now=()=>old()+n*60000
        if(expireDue())render()
      },minutes)
      const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
      // Hold the same lock as the order writer until both independent tabs have submitted.
      const race=async (first,second)=>{
        await page.evaluate(()=>new Promise(ready=>{
          navigator.locks.request(storageKey(type)+':orders',()=>new Promise(release=>{
            window.unlock=release;ready()
          }))
        }))
        try {
          for(const [p,act,count] of [[page,first,1],[peer,second,2]]){
            await p.locator('[data-act="'+act+'"]').first().evaluate(el=>el.click())
            await p.waitForFunction(async count=>(await navigator.locks.query()).pending
              .filter(l=>l.name===storageKey(type)+':orders').length>=count,count,{polling:25})
          }
        } finally { await page.evaluate(()=>window.unlock()) }
        await drain(page)
        const results=await Promise.all([page,peer].map(p=>p.evaluate(()=>[state.bargains[0].status, JSON.parse(localStorage.getItem(storageKey(type))).bargains[0].status,document.querySelector('#toast').textContent])))
        assert.equal(results[0][0],results[0][1],JSON.stringify(results))
      }
      for(const type of ['furniture','electronics','fashion','general','hardware']){
        await open(page,type)
        await page.evaluate(()=>{
          const b=state.bargains[0]
          b.qty=2
          b.budget*=2
          save()
        })
        await open(peer,type)
        const initial=await read()
        const startingQty=initial.products[2].qty
        await race('exact','rival')
        let data=await read()
        assert.equal(data.bargains[0].status,'Reserved')
        assert.equal(data.products[2].reserved,2)
        assert.equal(data.bargains[0].log.length,1)
        await fit()
        await advance(61)
        assert.equal((await read()).products[2].reserved,0)
        await quote('121.35')
        assert.equal((await read()).products[2].reserved,0)
        await open(peer,type)
        await quote('126.40')
        await click('buyeraccept',peer)
        assert.equal((await read()).bargains[0].status,'Counter sent')
        assert.equal((await read()).bargains[0].offer,126.4)
        await advance(121)
        data=await read()
        assert.equal(data.bargains[0].status,'Open')
        assert.equal(data.products[2].reserved,0)
        await quote('137.25')
        await open(peer,type)
        await race('rival','buyeraccept')
        data=await read()
        assert.equal(data.bargains[0].status,'Reserved elsewhere')
        assert.equal(data.products[2].reserved,0)
        assert.equal(data.orders.length,2)
        assert.equal(await page.locator('[data-act=bargainpay]').count(),0)
        await advance(61)
        await quote('149.95')
        await open(peer,type)
        await race('buyeraccept','rival')
        data=await read()
        assert.equal(data.bargains[0].status,'Reserved')
        assert.equal(data.products[2].reserved,2)
        assert.equal(data.bargains[0].offer,149.95)
        await click('expire')
        assert.equal((await read()).products[2].reserved,0)
        await ctx.setOffline(true)
        await page.locator('[data-act=exact]:disabled').waitFor()
        await click('exact')
        assert.equal((await read()).bargains[0].status,'Open')
        await ctx.setOffline(false)
        await page.locator('[data-act=exact]:enabled').waitFor()
        await quote('199.95')
        await page.evaluate(()=>{state.products[2].qty=1;save()})
        await click('buyeraccept')
        assert.equal((await read()).products[2].reserved,0)
        await page.evaluate(n=>{state.products[2].qty=n;save()},startingQty)
        await click('buyeraccept')
        await page.getByText('Quote history',{exact:true}).click()
        await fit()
        await open(peer,type)
        await race('bargainpay','bargainpay')
        data=await read()
        assert.equal(data.orders.length,3)
        assert.equal(data.orders[2].qty,2)
        assert.equal(data.orders[2].price,199.95)
        assert.equal(data.products[2].reserved,2)
        assert.equal(data.products[2].qty,startingQty)
        await advance(1441)
        assert.equal((await read()).products[2].reserved,2)
        assert.equal((await read()).bargains[0].status,'Converted')
        await page.bringToFront()
        await page.locator('nav [data-page=orders]').click()
        const card=page.locator('.ordercards .panel').nth(2)
        assert.ok((await card.innerText()).includes(await page.evaluate(()=>money(199.95))))
        for(const [action,status] of [['Start preparing','Preparing'],['Mark ready','Ready'],['Confirm collection','Collected']]){
          await card.getByRole('button',{name:action,exact:true}).click()
          await drain(page)
          assert.equal((await read()).orders[2].status,status,await page.locator('#toast').textContent())
        }
        await page.locator('nav [data-page=reports]').click()
        assert.equal(await page.locator('.work .panel strong').first().innerText(),await page.evaluate(()=>money(199.95)))
        assert.equal((await read()).products[2].qty,startingQty-2)
        assert.equal((await read()).products[2].reserved,0)
        console.log('PASS',width,type,'races both ways, stale quotes, expiry, release, offline, stock, payment replay')
      }
      assert.deepEqual(errors,[])
      await ctx.close()
    }
  } finally { await browser.close() }
}
run().catch(e=>{console.error(e);process.exitCode=1})
