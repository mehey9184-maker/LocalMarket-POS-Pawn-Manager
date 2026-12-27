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
      const go = async type => {
        await page.goto(origin+'/business/#'+type)
        await page.locator(type==='choose'?'.picker':'.shell.'+type).waitFor()
      }
      const action = a => page.locator('[data-act="'+a+'"]').first().click()
      const tab = name => page.locator('nav [data-page="'+name+'"]').click()
      const read = t => page.evaluate(t=>JSON.parse(localStorage.getItem('lmBusinessReview:'+t)),t)
      const fit = async () => assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
      const other = await ctx.newPage()
      const button = (id,p=page) => p.locator('[data-order="'+id+'"]')
      const openOrders = async p => p.locator('nav [data-page=orders]').click()
      const stage = async (i,status,p=page) => p.waitForFunction(([i,s])=>
        state?.orders[i]?.status===s && page==='orders',[i,status])
      const tap = async (i,expected) => {
        await button('ORD-'+(101+i)).click()
        await stage(i,expected)
      }
      const offline = async flag => {
        await ctx.setOffline(flag)
        await page.waitForFunction(flag=>navigator.onLine!==flag,flag)
      }
      for (const type of ['furniture','electronics','fashion','general','hardware']) {
        await go(type)
        const start = await page.evaluate(()=>structuredClone(state))
        await tab('fulfilment')
        await page.locator('[data-focus="1"]').click()
        assert.equal(await page.evaluate(()=>document.activeElement.querySelector('h2')?.textContent),'ORD-102')
        await fit()
        await other.goto(origin+'/business/#'+type)
        await openOrders(other)
        await page.bringToFront()
        assert.ok(await page.evaluate(()=>!!navigator.locks))
        // Slow save: keep the lock busy and drop the connection before it is granted.
        await page.evaluate(()=>new Promise(ready=>{
          navigator.locks.request(storageKey(type)+':orders',()=>new Promise(release=>{
            window.unlock=release;ready()
          }))
        }))
        await button('ORD-102').click()
        await offline(true)
        await page.getByText(/No payment or handover is queued/).waitFor()
        await page.evaluate(()=>window.unlock())
        assert.ok(await button('ORD-102').isDisabled())
        await offline(false)
        await page.waitForFunction(()=>!document.querySelector('[data-order="ORD-102"]').disabled)
        assert.equal(await read(type),null)
        // A forged advance from unpaid must not act like a payment.
        await page.evaluate(()=>{
          const b=document.querySelector('[data-order="ORD-102"]')
          b.dataset.act='advance';commitOrder(b);b.dataset.act='payorder'
        })
        assert.equal(await read(type),null)
        // Both tabs start from the same snapshot. Only one payment can reserve the item.
        await Promise.all([page,other].map(p=>button('ORD-102',p).evaluate(b=>{b.click();b.click()})))
        await Promise.all([page,other].map(p=>stage(1,'Paid · demo',p)))
        let saved=await read(type)
        assert.equal(saved.products[1].reserved,1)
        assert.equal(saved.orders[1].events.length,1)
        // Replay an old control and tap its replacement immediately.
        // Wait for both competing payments to finish before testing a new action.
        await page.evaluate(()=>navigator.locks.request(storageKey(type)+':orders',()=>{}))
        await page.bringToFront()
        const guarded = await page.evaluate(()=>new Promise((resolve,reject)=>{
          const timeout=setTimeout(()=>reject(Error('No preparing transition for '+type)),8000)
          const selector='[data-order="ORD-101"]'
          const old=document.querySelector(selector).cloneNode(true)
          const observer=new MutationObserver(()=>{
            const next=document.querySelector(selector)
            if(next?.dataset.from!=='Preparing')return
            observer.disconnect()
            const disabled=next.disabled
            next.click();next.after(old);old.click();old.remove()
            clearTimeout(timeout)
            resolve(disabled)
          })
          observer.observe(app,{childList:true,subtree:true})
          document.querySelector(selector).click()
        }))
        assert.ok(guarded)
        await page.evaluate(()=>navigator.locks.request(storageKey(type)+':orders',()=>{}))
        assert.equal((await read(type)).orders[0].status,'Preparing')
        await tap(0,'Ready')
        await offline(true)
        await page.getByText(/No payment or handover is queued/).waitFor()
        assert.ok(await button('ORD-101').isDisabled())
        await fit()
        await offline(false)
        // Drop the acknowledgement after the browser has actually committed the snapshot.
        await page.evaluate(()=>{
          const write=Storage.prototype.setItem
          Storage.prototype.setItem=function(k,v){
            write.call(this,k,v)
            Storage.prototype.setItem=write
            throw Error('simulated response loss')
          }
        })
        await button('ORD-101').click()
        await page.getByText(/Cannot open this fictional shop/).waitFor()
        await page.reload()
        await tab('orders')
        await stage(0,'Handed to LocalRide')
        await tap(0,'Delivered')
        assert.equal(await button('ORD-101').count(),0)
        await tap(1,'Preparing')
        await tap(1,'Ready')
        await tap(1,'Collected')
        saved=await read(type)
        for(const i of [0,1]){
          assert.equal(saved.products[i].qty,start.products[i].qty-1)
          assert.equal(saved.products[i].reserved,0)
          assert.equal(saved.orders[i].price,start.orders[i].price)
          assert.equal(saved.orders[i].events.length,4)
        }
        await tab('bargain')
        await action('exact')
        await button('BR-201').evaluate(b=>{b.click();b.click()})
        await page.getByText('Converted',{exact:true}).waitFor()
        saved=await read(type)
        assert.equal(saved.orders.length,3)
        assert.equal(saved.products[2].reserved,1)
        assert.equal(saved.orders[2].price,saved.bargains[0].offer)
        // Synthetic inconsistency: handover without a reservation must fail closed.
        await page.evaluate(()=>{
          state.orders[2].status='Ready';state.products[2].reserved=0;save()
        })
        await tab('orders')
        await button(saved.orders[2].id).click()
        await page.getByText(/Check stock and reservations/).waitFor()
        assert.equal((await read(type)).products[2].qty,start.products[2].qty)
        assert.equal((await read(type)).orders[2].status,'Ready')
        await fit()
        console.log('PASS',width,type,'offline, delayed save, competing tabs, replay, lost response, handovers, Bargain')
      }
      assert.deepEqual(errors,[])
      await ctx.close()
    }
  } finally { await browser.close() }
}
run().catch(e=>{console.error(e);process.exitCode=1})
