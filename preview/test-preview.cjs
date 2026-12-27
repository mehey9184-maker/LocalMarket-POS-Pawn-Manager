const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const ROOT=path.resolve('review-static'), origin='https://pos-preview.invalid';
const content={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff':'font/woff','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.ico':'image/x-icon'};
const csp=fs.readFileSync(ROOT+'/_headers','utf8').split('\n').find(s=>s.includes('Content-Security-Policy:')).split('Content-Security-Policy: ')[1];
const live=process.env.PREVIEW_URL;
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});try{
 for(const [role,width] of [['owner',1440],['owner',390],['cashier',390],['manager',768],['senior_cashier',390],['new-owner',390],['guest',390]]){
 const ctx=await b.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 const p=await ctx.newPage(),errors=[],network=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(!(r.url().startsWith(live||origin)))network.push(r.url())});
 if(!live)await ctx.route('**/*',async r=>{const u=new URL(r.request().url());assert.equal(u.origin,origin);const q=path.resolve(ROOT,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!q.startsWith(ROOT+'/')||!fs.existsSync(q)||!fs.statSync(q).isFile())return r.fulfill({status:404,body:''});return r.fulfill({status:200,contentType:content[path.extname(q)]||'application/octet-stream',headers:{'content-security-policy':csp},body:fs.readFileSync(q)})});
 await p.goto((live||origin)+'/?role='+role);assert.equal(await p.title(),'LocalMarket Dashboard');
 await p.getByText('REVIEW ONLY',{exact:true}).waitFor({timeout:15000});
 if(role==='guest')await p.getByText('Sign in to LocalMarket',{exact:false}).waitFor({timeout:20000});
 else if(role==='new-owner')await p.getByText(/shop setup|set up your shop|create your shop|shop name/i).filter({visible:true}).first().waitFor({timeout:20000});
 else{
  const nav=p.getByRole('navigation',{name:'Main Navigation'});await nav.waitFor({timeout:20000});
  await nav.getByRole('button',{name:'Home',exact:true}).click();
  if(['owner','manager'].includes(role))await p.getByText(/Receipts refreshed/).waitFor({timeout:10000});
  await nav.getByRole('button',{name:'Sell',exact:true}).click();
  await p.getByRole('button',{name:/Sample cordless drill/}).click();
  await p.getByText(/1 item/).filter({visible:true}).first().waitFor();
  await nav.getByRole('button',{name:'Add Stock',exact:true}).click();
  await nav.getByRole('button',{name:'Inventory',exact:true}).click();
  if(role==='cashier')assert.equal(await nav.getByRole('button',{name:'Vault',exact:true}).count(),0);
  else {await nav.getByRole('button',{name:'Vault',exact:true}).click();await nav.getByRole('button',{name:'SAPS Register',exact:true}).click();await p.getByTitle('View Form 21 Record').filter({visible:true}).first().waitFor({timeout:10000});}
  const blocked=await p.evaluate(async()=>{const r=await fetch('https://preview.supabase.invalid/rest/v1/rpc/complete_retail_sale',{method:'POST',body:'{}'});return r.status});
  assert.equal(blocked,403);
 }
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
 console.log(role,width,'PASS',await p.evaluate(()=>window.__LM_REVIEW_STATS));await ctx.close();
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
