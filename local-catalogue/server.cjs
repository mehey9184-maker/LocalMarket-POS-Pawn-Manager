'use strict'
const http=require('node:http')
const path=require('node:path')
const fs=require('node:fs')
const {shops,fresh}=require('../preview/business/fixtures.js')
const {validProfile}=require('../preview/business/settings.js')
const {start}=require('./database.cjs')
const host='127.0.0.1'
const root=path.resolve(__dirname,'..')
const types=Object.keys(shops)
const mime={'.html':'text/html; charset=utf-8','.woff':'font/woff','.webp':'image/webp','.svg':'image/svg+xml','.css':'text/css','.js':'text/javascript'}
function serve(port,handler){
  const address=host+':'+port
  const server=http.createServer(async(req,res)=>{
    const send=(code,value,content='application/json')=>{
      res.writeHead(code,{'Content-Type':content,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'})
      res.end(content==='application/json'?JSON.stringify(value):value)
    }
    if(req.headers.host!==address || (req.headers.origin && req.headers.origin!=='http://'+address))return send(403,{})
    try{await handler(req,send,res)}catch(e){console.error('Local API error',e.code||e.name);send(503,{error:'Local catalogue unavailable'})}
  })
  return new Promise((resolve,reject)=>server.once('error',reject).listen(port,host,()=>resolve(server)))
}
function valid(data){
  if(!data || !validProfile(data) || !['orders','bargains','receipts','cases','history','products'].every(k=>Array.isArray(data[k])))return false
  const normalize=value=>value.trim().replace(/\s+/g,' ').toLowerCase()
  const seen=new Set()
  function unique(p){
    const pair=JSON.stringify([normalize(p.name),normalize(p.variant)])
    if(seen.has(pair))return false
    seen.add(pair)
    return true
  }
  return data.products.length>0 && data.products.every((p,i)=>p && p.id==='LM-'+String(i+1).padStart(4,'0') &&
    ['name','variant','spec'].every(k=>typeof p[k]==='string' && p[k].trim()) && unique(p) &&
    typeof p.published==='boolean' && Number.isSafeInteger(p.qty) && Number.isSafeInteger(p.reserved) &&
    p.reserved>=0 && p.reserved<=p.qty && Number.isInteger(p.image) && p.image>=0 && p.image<16 &&
    typeof p.price==='number' && p.price>=1 && Number.isSafeInteger(Math.round(p.price*100)) &&
    Math.round(p.price*100)/100===p.price)
}
const availability=require('./hours.cjs')
async function run(test=false,clock,authenticated=true){
  // Only disposable legacy fixtures may use the original unauthenticated protocol.
  if(!test&&!authenticated)throw Error('Authentication required')
  const schema=test?'market_test_'+require('node:crypto').randomBytes(8).toString('hex'):'market_practice'
  const pool=start(schema)
  await pool.query('CREATE SCHEMA IF NOT EXISTS '+schema)
  const customer=require(path.resolve(process.argv[2]||'../LocalMarket','local-catalogue/server.cjs'))
  // Dedicated cluster only. No migrations or credentials from either production project.
  await pool.query('CREATE TABLE IF NOT EXISTS market_shops (kind text PRIMARY KEY, version integer NOT NULL DEFAULT 1, shop jsonb NOT NULL)')
  // SKU numbers start at LM-0001 in every shop. Allocate a stable, global customer ID
  // without reusing the standalone customer's original 0–15 catalogue indexes.
  await pool.query('CREATE SEQUENCE IF NOT EXISTS market_product_ids AS integer START 16')
  async function assignIds(shop,previous=[]){
    for(const [i,p] of shop.products.entries()){
      const old=previous[i]
      p.publicId=old?.publicId && old.id===p.id && old.name===p.name && old.variant===p.variant ?
        old.publicId : (await pool.query("SELECT nextval('market_product_ids')::int AS id")).rows[0].id
    }
    return shop
  }
  for(const kind of types){
    const found=await pool.query('SELECT 1 FROM market_shops WHERE kind=$1',[kind])
    if(!found.rowCount)await pool.query('INSERT INTO market_shops(kind,shop) VALUES($1,$2) ON CONFLICT DO NOTHING',[kind,await assignIds(fresh(shops[kind]))])
  }
  const chat=await require('./chat.cjs')(pool,types)
  const room={js:fs.readFileSync(path.join(__dirname,'room.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'extras.js'),'utf8'),css:fs.readFileSync(path.join(__dirname,'room.css'),'utf8')}
  const checkout=await require('./checkout.cjs')(pool,test?clock:undefined)
  const rows=async()=> (await pool.query('SELECT kind,version,shop FROM market_shops ORDER BY kind')).rows
  const mail=require('./test-inbox.cjs')()
  const authorize=authenticated?await require('./access.cjs')(pool,types,mail):null
  async function merchant(req,send,res){
    let scope
    if(authorize&&req.url.startsWith('/api/')){
      scope=await authorize(req,send)
      if(!scope)return
      req=scope.req
    }
    const url=req.url
    if(req.method==='POST'&&url==='/api/chat')return chat(req,send,true)
    if(req.method==='POST'&&url==='/api/bargains')return checkout.bargains(req,send,true)
    if(req.method==='POST'&&url==='/api/orders')return checkout.post(req,send,true)
    if(url.startsWith('/api/shops'))await checkout.expire()
    if(req.method==='GET' && url==='/api/shops')return send(200,(await rows()).filter(r=>!scope||scope.kind===r.kind))
    const kind=url.split('/').pop()
    if(req.method==='PUT' && types.includes(kind) && url==='/api/shops/'+kind){
      if(!req.headers.origin || req.headers['content-type']!=='application/json')return send(403,{})
      let raw=''
      req.setEncoding('utf8')
      for await(const chunk of req){raw+=chunk;if(raw.length>2000000)return send(413,{})}
      let input
      try{input=JSON.parse(raw)}catch{return send(400,{})}
      if(!Number.isSafeInteger(input?.version)||!valid(input.shop))return send(422,{})
      const current=await pool.query('SELECT shop FROM market_shops WHERE kind=$1 AND version=$2',[kind,input.version])
      if(!current.rowCount)return send(409,{error:'Shop changed'})
      if(!checkout.compatible(current.rows[0].shop,input.shop))return send(409,{error:'Reserved stock or order changed'})
      await assignIds(input.shop,current.rows[0].shop.products)
      const result=await pool.query('UPDATE market_shops SET shop=$1, version=version+1 WHERE kind=$2 AND version=$3 RETURNING version',[input.shop,kind,input.version])
      return result.rowCount?send(200,result.rows[0]):send(409,{error:'Shop changed'})
    }
    if(req.method!=='GET')return send(405,{})
    if(url==='/')return send(200,'Open /business/ for the retail preview. The specialist workspace is separate.','text/plain')
    if(!/^\/(business|brand)\/([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]*$/.test(url)||url.includes('..'))return send(404,{})
    if(url==='/business/room.js')return send(200,room.js,mime['.js'])
    if(url==='/business/room.css')return send(200,room.css,mime['.css'])
    if(authenticated&&['/business/access.js','/business/access.css'].includes(url)){
      return send(200,fs.readFileSync(path.join(__dirname,path.basename(url))),mime[path.extname(url)])
    }
    const file=url==='/business/connected.js'?path.join(__dirname,'merchant.js'):
      url==='/business/chat.js'?path.join(__dirname,'chat.js'):
      url==='/business/inbox.js'?path.join(__dirname,'inbox.js'):
      path.join(root,url.startsWith('/brand/')?'public':'preview',url,url==='/business/'?'index.html':'')
    const content=mime[path.extname(file)]
    if(!content || !fs.existsSync(file))return send(404,{})
    res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob:; media-src blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'")
    const bytes=fs.readFileSync(file)
    if(authenticated&&content.startsWith('text/html')){
      const shell=bytes.toString().replace(/<script defer[^>]*><\/script>/g,'').replace('</head>',
        '<link rel="stylesheet" href="/business/room.css"><link rel="stylesheet" href="/business/access.css"><script defer src="/business/fixtures.js"></script><script defer src="/business/access.js"></script></head>')
      return send(200,shell,content)
    }
    send(200,content.startsWith('text/html')?bytes.toString().replace('<script defer','<link rel="stylesheet" href="/business/room.css"><script defer src="/business/room.js"></script><script defer src="/business/connected.js"></script><script defer src="/business/inbox.js"></script><script defer src="/business/chat.js"></script><script defer'):bytes,content)
  }
  // Only allow-listed public product fields cross the customer API boundary.
  async function publicCatalogue(){
    await checkout.expire()
    const result=await pool.query("SELECT kind,shop->'products' AS products, shop->'profile' AS profile, shop->>'displayName' AS display FROM market_shops ORDER BY kind")
    return result.rows.map(({kind,products,profile,display})=>({
      kind,name:(display||shops[kind].name).replaceAll('<','‹').replaceAll('>','›').replaceAll('\"','”'),mark:profile?.mark||'',tagline:profile?.tagline||'',
      color:shops[profile?.theme||kind].color,...availability({profile},clock?.()),
      products:products.flatMap(p=>p.published?[{
        sku:p.id,id:p.publicId,name:p.name,variant:p.variant,image:p.image,
        cents:Math.round(p.price*100),available:p.qty-p.reserved
      }]:[])
    }))
  }
  const admin=await serve(test?4792:4802,merchant)
  const client=await serve(test?4791:4801,customer(publicCatalogue,checkout.post,checkout.bargains,chat,room))
  const inbox=authenticated?await serve(test?4793:4803,mail.serve):null
  if(!test)console.log('Ready: http://127.0.0.1:4801/ and http://127.0.0.1:4802/business/#choose')
  return async()=>{
    inbox?.close()
    admin.close()
    client.close()
    if(test)await pool.query('DROP SCHEMA '+schema+' CASCADE')
    await pool.end()
  }
}
module.exports=run
if(require.main===module)run().catch(err=>{console.error('Local start failed:',err.code||err.name);process.exit(1)})
