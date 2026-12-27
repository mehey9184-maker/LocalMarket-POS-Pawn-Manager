/* Browser verification uses real production renderer + synthetic HTTP responses.
 * No real account, Supabase, live data, authentication token or mutation. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const shop='00000000-0000-4000-8000-000000000101', uid='00000000-0000-4000-8000-000000000201';
const date=new Date().toISOString(), server='https://pos-review.invalid', backend='https://preview.supabase.invalid';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const shopRow={id:shop,shop_name:'Aloe Park Traders',shop_code:'DEMO',address:'Fictional sample shop',phone:'0000000000',email:'demo@example.invalid',timezone:'Africa/Johannesburg',metadata:{}};
const stock=[
{id:id(301),shop_id:shop,sku:'LM-000301',title:'Sample cordless drill',category:'Tools',condition:'Good',acquisition_type:'Existing Stock',cost_basis:230,retail_price:499,status:'Retail Floor',serial_or_imei:'DEMO-DRILL',image_url:'',added_at:date,updated_at:date},
{id:id(302),shop_id:shop,sku:'LM-000302',title:'Sample pledged radio',category:'Electronics',condition:'Good',acquisition_type:'Pawn',cost_basis:400,retail_price:0,status:'Vault Hold',pawn_ticket_id:'DEMO-PAWN',serial_or_imei:'DEMO-RADIO',image_url:'',added_at:date,updated_at:date},
{id:id(303),shop_id:shop,sku:'LM-000303',title:'Sample acquired toolbox',category:'Power Tools',condition:'Good',acquisition_type:'Buy',cost_basis:200,retail_price:399,status:'Retail Floor',serial_or_imei:'DEMO-TOOLBOX',image_url:'',added_at:date,updated_at:date}
];
const people={customers:[{id:id(401),shop_id:shop,full_name:'Sample Pawn Client',id_type:'Passport',id_number:'DEMO-CUST',mobile:'0000000000',address:'Fictional',verified:false,created_at:date,updated_at:date}],sellers:[{id:id(402),shop_id:shop,full_name:'Sample Seller Person',id_type:'Passport',id_number:'DEMO-SELLER',mobile:'0000000000',address:'Fictional',verified:false,created_at:date,updated_at:date}]};
const fixtureSale={id:id(601),shop_id:shop,receipt_number:'DEMO-RECEIPT',timestamp:date,items:[{item:{id:id(602),sku:'LM-000602',title:'Sample sold toolbox',retailPrice:399,costBasis:200,status:'Sold',category:'Power Tools'},quantity:1}],subtotal:399,vat_amount:0,total:399,tender_method:'cash',amount_tendered:400,change:1,receipt_type:'thermal',cashier:'Sample cashier',updated_at:date};
const fixtureLoan={id:id(701),shop_id:shop,ticket_number:'DEMO-PAWN',customer_id:id(401),customer_name:'Sample Pawn Client',customer_id_number:'DEMO-CUST',customer_mobile:'0000000000',customer_address:'Fictional',item_id:id(302),item_title:'Sample pledged radio',item_category:'Audio & Visual',condition:'Good',serial_or_imei:'DEMO-RADIO',principal:400,ncr_monthly_rate:0.01,monthly_interest:4,monthly_storage_admin_fee:0,total_redemption_amount:404,extension_fee:4,start_date:date.slice(0,10),expiry_date:new Date(Date.now()+86400000*2).toISOString().slice(0,10),days_remaining:2,days_elapsed:0,vault_shelf:'SAMPLE A1',status:'Active',history:[],updated_at:date};
const fixtureEntry={id:id(801),shop_id:shop,entry_number:'DEMO-REGISTER',timestamp:date,customer_id:id(402),customer_name:'Sample Seller Person',customer_id_number:'DEMO-SELLER',customer_address:'Fictional',customer_phone:'0000000000',item_description:'Sample previously purchased toolbox',category:'Power Tools',serial_or_imei:'DEMO-TOOLBOX',condition:'Good',acquisition_type:'Buy',consideration_paid:200,officer_name:'',police_station_ref:'Not recorded',verification_status:'PENDING',barcode_ref:'LM-000303',is_cancelled:false,updated_at:date};
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.woff':'font/woff','.json':'application/json','.ico':'image/x-icon'};
const root=path.resolve('dist'), evidence=path.resolve(process.env.PAWN_EVIDENCE||'/tmp/pawn-review-evidence');fs.mkdirSync(evidence,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
 try {
 for(const [role,width] of [['owner',1440],['owner',768],['owner',390],['owner',320],['cashier',390],['cashier',1440],['new-owner',390],['guest',390]]){
  const ctx=await browser.newContext({viewport:{width,height:width<500?844:960},serviceWorkers:'block',reducedMotion:'reduce'});
  const page=await ctx.newPage(), errors=[], unhandled=[], mutations=[];
  page.on('pageerror',e=>errors.push(e.message));
  const roleName=role==='new-owner'?'owner':role;
  const profile={id:uid,shop_id:role==='new-owner'?null:shop,full_name:'Sample '+roleName,role:roleName,is_active:true,permissions:{},email:'demo@example.invalid',created_at:date};
  const user={id:uid,aud:'authenticated',role:'authenticated',email:'demo@example.invalid',email_confirmed_at:date,confirmed_at:date,app_metadata:{provider:'email',providers:['email']},user_metadata:{full_name:'Sample '+roleName},created_at:date};
  const payload=Buffer.from(JSON.stringify({sub:uid,exp:Math.floor(Date.now()/1000)+3600,role:'authenticated',aud:'authenticated'})).toString('base64url');
  const token='eyJhbGciOiJub25lIn0.'+payload+'.fixture';
  await ctx.addInitScript(({role,session})=>{
    window.print=()=>{window.__printText=document.querySelector('#print-root')?.innerText||''};
    if(role!=='guest'){
      localStorage.setItem('lm_supabase_url','https://preview.supabase.invalid');
      localStorage.setItem('lm_supabase_anon_key','fictional-preview-key-never-real-1234567');
      localStorage.setItem('sb-preview-auth-token',JSON.stringify(session));
    }
  },{role,session:{access_token:token,refresh_token:'fixture-only',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user}});
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),method=req.method();
    const mock=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS','content-range':'0-1/2'},body:JSON.stringify(data)});
    if(method==='OPTIONS') return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,OPTIONS'}});
    if(url.origin===backend){
     if(url.pathname==='/auth/v1/user')return mock(user);
     if(url.pathname.includes('/auth/v1/token'))return mock({access_token:token,refresh_token:'fixture-only',token_type:'bearer',expires_in:3600,user});
     const table=url.pathname.split('/').pop();
     if(url.pathname.includes('/rpc/')){
      if(table==='check_active_terminal_session')return mock({has_active_session:false});
      if(table==='activate_terminal_session')return mock({session_id:id(501)});
      if(table==='heartbeat_terminal_session')return mock({success:true,status:'active'});
      return mock([],200);
     }
     if(method!=='GET'&&method!=='HEAD'){mutations.push(url.pathname);return mock({message:'Fixture writes blocked'},403)}
     const records={profiles:[profile],shop_profiles:[shopRow],shop_items:stock,...people,pawn_loans:[fixtureLoan],sales:[fixtureSale],saps_entries:[fixtureEntry],seller_transactions:[]}[table]||[];
     const single=(req.headers().accept||'').includes('vnd.pgrst.object');
     return mock(single?(records[0]||null):records);
    }
    if(url.origin===server){
      if(url.pathname.startsWith('/api/'))return mock({success:false,error:'Preview: service disconnected'},503);
      const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
      if(file.startsWith(root+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({status:200,contentType:mime[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
      return route.fulfill({status:404,body:'Not found'});
    }
    unhandled.push(url.origin);return route.abort();
  });
  page.setDefaultTimeout(9000); await page.goto(server+'/'); await page.waitForTimeout(1200);
  const shot=async(name)=>{await page.waitForTimeout(80);await page.screenshot({path:path.join(evidence,role+'-'+width+'-'+name+'.png')});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,'document overflow '+name)};
  if(role==='guest'){
   await page.getByText('Sign in to LocalMarket',{exact:false}).waitFor({timeout:12000});await shot('auth');
  }else if(role==='new-owner'){
   await page.getByText(/shop setup|set up your shop|create your shop|shop name/i).first().waitFor({timeout:12000}); await shot('setup');
  }else{
   const nav=page.getByRole('navigation',{name:'Main Navigation'});await nav.waitFor({timeout:15000});
   const go=async(label)=>{await nav.getByRole('button',{name:label,exact:true}).click();await shot(label.toLowerCase().replaceAll(' ','-'))};
   await go('Home'); if(role==='owner'){await page.getByText(/Receipts refreshed/).waitFor();assert.ok(await page.getByText(/R 399[,\.]00/).filter({visible:true}).first().isVisible());} const search=page.getByRole('textbox',{name:'Search permitted shop records'});
   await search.fill('Sample Pawn Client');await page.waitForTimeout(300);
   if(role==='cashier'){assert.equal(await page.getByText('Pawn Customers',{exact:true}).count(),0);assert.ok(await page.getByRole('status').getByText(/No matching records/).isVisible());assert.equal(await nav.getByRole('button',{name:'Vault',exact:true}).count(),0);assert.equal(await nav.getByRole('button',{name:'SAPS Register',exact:true}).count(),0);assert.equal(await nav.getByRole('button',{name:'Analysis',exact:true}).count(),0);}
   else {await page.getByText('Sample Pawn Client',{exact:true}).first().waitFor({timeout:15000});await shot('search-customer');}
   await search.press('Escape');await search.fill('');
   await go('Sell');
   await page.getByRole('button',{name:/Sample cordless drill/}).click();
   await page.getByText(/1 item/).filter({visible:true}).first().waitFor();
   if(width<1024){await page.getByRole('button',{name:/Sale basket · 1 item/}).click(); await shot('basket')}
   // No finalise, payment or server mutation.
   await go('Add Stock');await go('Inventory');
   if(role==='owner'){await go('Vault');
      await page.getByTestId('tab-active-vault').waitFor({state:'visible'});
      await go('SAPS Register');
      const view=page.getByTitle('View Form 21 Record').filter({visible:true}).first();await view.waitFor({timeout:10000});await view.click();
      await page.getByRole('button',{name:'Print Sheet',exact:true}).click();
      await page.waitForFunction(()=>window.__printText?.includes('DEMO-REGISTER')&&window.__printText?.includes('DEMO-SELLER'));
      await shot('register-detail');
      await page.getByRole('button',{name:'Close',exact:true}).filter({visible:true}).first().click();
      await go('Customers');
      await page.getByRole('button',{name:'Pawn Ledger (NCR)',exact:true}).click();
      await page.getByText('DEMO-PAWN',{exact:true}).filter({visible:true}).first().waitFor({timeout:10000});await shot('pawn-ledger');
      await page.getByRole('button',{name:'Buy Registry',exact:true}).click();
      await page.getByText('Sample acquired toolbox',{exact:true}).filter({visible:true}).first().waitFor({timeout:10000});await shot('buy-ledger');
      await go('Analysis');
      await search.fill('Sample Seller Person');await page.getByText('Sample Seller Person',{exact:true}).first().waitFor({timeout:15000});await search.press('Enter');
      await page.getByText('Previous seller found',{exact:false}).filter({visible:true}).first().waitFor({timeout:10000});await shot('seller-handoff');
   }
   await page.getByRole('button',{name:'Open profile'}).click();await shot('profile');
  }
  assert.deepEqual(errors,[],'uncaught page errors');assert.deepEqual(mutations,[],'no business writes');
  assert.deepEqual(unhandled,[],'unexpected external requests');console.log(role,width,'PASS');await ctx.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
