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
      ctx.setDefaultTimeout(4500)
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
      const save = () => page.locator('#demoform [type=submit]').click()
      const fill = (key,value) => page.locator('#demoform [name='+key+']').fill(value)
      const click = (key,index) => page.locator('[data-act="'+key+'"][data-id="'+index+'"]').click()
      const cancel = () => page.locator('#cancel').click()
      const variants = {
        furniture:'Queen · walnut', electronics:'Model 42 · blue', fashion:'UK 10 · white',
        general:'Box · 000451', hardware:'Bag · 20 kg'
      }
      for (const [type,variant] of Object.entries(variants)) {
        await go(type)
        const initial = await page.evaluate(()=>structuredClone(state))
        const last = initial.products.length
        await tab('catalogue')
        await click('price',0)
        await fill('price','9.999')
        await save()
        assert.ok(await page.locator('#demoform').isVisible())
        await fill('price','125.35')
        await save()
        assert.equal((await read(type)).products[0].price,125.35)
        await click('variant',0)
        await fill('variant',' '+initial.products[0].variant.toUpperCase()+' ')
        await save()
        assert.ok(await page.locator('#demoform').isVisible())
        await fill('variant',variant)
        await fill('spec','Example specification')
        await fill('price','128.75')
        await fit()
        await save()
        const added=(await read(type)).products[last]
        assert.deepEqual([added.variant,added.price,added.qty,added.reserved,added.published],
          [variant,128.75,0,0,false])
        await page.locator('#filter').fill(added.id)
        assert.equal(await page.locator('.product').count(),1)
        await click('toggle',last)
        await tab('special')
        await page.getByText(/Example specification/).waitFor()
        await tab('stock')
        const receive = async (index, supplier, reference, qty='3') => {
          await click('receive',index)
          await fill('supplier',supplier)
          await fill('reference',reference)
          await fill('qty',qty)
          await save()
        }
        await receive(last,'   ','ABC')
        await page.getByText(/Enter a supplier/).waitFor()
        await cancel()
        await receive(last,'Sample & Sons','DN-12','10001')
        await page.getByText(/10,000 whole/).waitFor()
        await cancel()
        await receive(last,'Sample & Sons','DN-12')
        await receive(last,' sample  & SONS ',' dn-12 ')
        await page.getByText(/Already received/).waitFor()
        await cancel()
        await receive(0,'Sample & Sons','DN-12')
        await receive(last,'Other supplier','DN-12')
        await page.reload()
        const saved=await read(type)
        assert.equal(saved.receipts.length,3)
        assert.equal(saved.products[last].qty,6)
        assert.equal(saved.products[0].qty,initial.products[0].qty+3)
        assert.equal(saved.products[0].reserved,initial.products[0].reserved)
        assert.deepEqual(saved.orders,initial.orders)
        assert.deepEqual(saved.bargains,initial.bargains)
        await tab('stock')
        await page.getByText(/Identified SKUs · 2/).waitFor()
        await fit()
        await tab('bargain')
        await action('exact')
        await page.getByText('Reserved',{exact:true}).waitFor()
        const hold = await read(type)
        await tab('catalogue')
        await click('price',2)
        await fill('price','188.45')
        await save()
        await tab('stock')
        await receive(2,'Other supplier','BR-1')
        const final = await read(type)
        assert.deepEqual(final.bargains,hold.bargains)
        assert.equal(final.products[2].reserved,hold.products[2].reserved)
        assert.equal(final.products[2].qty,hold.products[2].qty+3)
        await tab('catalogue')
        await action('newproduct')
        await fill('name','New demo item')
        await fill('price','10.95')
        await save()
        assert.equal((await read(type)).products.at(-1).published,false)
        await fit()
        console.log('PASS',width,type,'draft SKU, pricing, receiving, supplier grouping, holds')
      }
      assert.deepEqual(errors,[])
      await ctx.close()
    }
  } finally { await browser.close() }
}
run().catch(e=>{console.error(e);process.exitCode=1})
