'use strict'
const {randomUUID}=require('node:crypto')
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x)
const safe=x=>typeof x==='string'&&x.trim()&&x.length<=300&&!/https?:|www\.|@|\d(?:[\s-]*\d){6}|whats\s*app|pay me/i.test(x)
const invalid=[422,{}],missing=[404,{}],conflict=[409,{}]

// Resolve labels from the database. Never forward order tokens or buyer keys.
async function topic(db,{kind,context,offer,proof}){
  if(typeof context!=='string'||context.length>100)return
  const [type,id,...extra]=context.split('/')
  if(!id||extra.length||(offer&&type!=='request'))return
  if(type==='product'){
    const p=(await db.query('SELECT shop FROM market_shops WHERE kind=$1',[kind])).rows[0]?.shop.products
      .find(p=>p.published&&String(p.publicId)===id)
    if(p)return p.name+' · '+p.variant
  }
  if(type==='shop'&&id===kind)return 'Shop question'
  if(!uuid(proof))return
  if(type==='request'&&uuid(id)&&uuid(offer)){
    const r=(await db.query('SELECT data FROM market_bargains WHERE id=$1 AND secret=$2',[id,proof])).rows[0]?.data
    const o=r?.offers.find(o=>o.kind===kind&&o.id===offer)
    if(o)return 'Bargain #'+id.slice(0,8)+' · Offer #'+offer.slice(0,8)+' · R '+((o.goods+o.fee)/100).toFixed(2)
  }
  if(type==='order'){
    const g=(await db.query("SELECT groups FROM market_checkouts WHERE token=$1 AND state='paid'",[proof])).rows[0]?.groups
      .find(g=>g.id===id&&g.kind===kind)
    if(g)return 'Order #'+id+' · '+g.lines.map(l=>l.name).join(', ')
  }
}
module.exports=async function chats(pool,types){
  await pool.query('CREATE TABLE IF NOT EXISTS market_chats (buyer uuid, kind text, blocked boolean NOT NULL DEFAULT false, threads jsonb NOT NULL DEFAULT \'[]\', PRIMARY KEY(buyer,kind))')
  async function handle(db,x,merchant){
    const {kind,op,buyer,context,offer=null,key,text,thread}=x
    if(merchant?!types.includes(kind):!uuid(buyer))return invalid
    if(op==='list'){
      const rows=await db.query('SELECT kind,blocked,threads FROM market_chats WHERE '+(merchant?'kind':'buyer')+'=$1',[merchant?kind:buyer])
      return [200,rows.rows.flatMap(row=>row.threads.map(t=>({...t,kind:row.kind,blocked:row.blocked})))]
    }
    if(!types.includes(kind))return invalid
    if(!merchant&&op==='block'&&typeof x.blocked==='boolean'){
      await db.query('INSERT INTO market_chats(buyer,kind,blocked) VALUES($1,$2,$3) ON CONFLICT(buyer,kind) DO UPDATE SET blocked=excluded.blocked',[buyer,kind,x.blocked])
      return [200,{blocked:x.blocked}]
    }
    if(op!=='send'||!uuid(key)||!safe(text))return invalid
    let owner=buyer
    if(merchant){
      if(!uuid(thread))return invalid
      owner=(await db.query('SELECT buyer FROM market_chats WHERE kind=$1 AND threads @> $2::jsonb',[kind,JSON.stringify([{id:thread}])])).rows[0]?.buyer
      if(!owner)return missing
    }else{
      if(typeof context!=='string'||(offer!==null&&!uuid(offer)))return invalid
      await db.query('INSERT INTO market_chats(buyer,kind) VALUES($1,$2) ON CONFLICT DO NOTHING',[buyer,kind])
    }
    // Serialize both participants, retries and blocks against the same row.
    const row=(await db.query('SELECT blocked,threads FROM market_chats WHERE buyer=$1 AND kind=$2 FOR UPDATE',[owner,kind])).rows[0]
    if(row.blocked)return [403,{}]
    const threads=row.threads
    let t=threads.find(t=>merchant?t.id===thread:t.context===context&&t.offer===offer)
    const from=merchant?'shop':'buyer'
    for(const existing of threads){
      const prior=existing.messages.find(msg=>msg.key===key&&msg.from===from)
      if(prior)return existing===t&&prior.text===text.trim()?[200,t]:conflict
    }
    if(!t){
      if(merchant)return missing
      const label=await topic(db,x)
      if(!label)return missing
      t={id:randomUUID(),context,offer,label,messages:[]}
      threads.push(t)
    }
    t.messages.push({key,from,text:text.trim(),at:Date.now()})
    await db.query('UPDATE market_chats SET threads=$1 WHERE buyer=$2 AND kind=$3',[JSON.stringify(threads),owner,kind])
    return [200,t]
  }
  return async(req,send,merchant=false)=>{
    if(!req.headers.origin||req.headers['content-type']!=='application/json')return send(403,{})
    let raw='',input
    req.setEncoding('utf8')
    for await(const part of req){raw+=part;if(raw.length>8192)return send(413,{})}
    try{input=JSON.parse(raw)}catch{return send(422,{})}
    if(!input)return send(422,{})
    const db=await pool.connect()
    try{
      await db.query('BEGIN')
      const result=await handle(db,input,merchant)
      await db.query(result[0]===200?'COMMIT':'ROLLBACK')
      send(...result)
    }catch(err){await db.query('ROLLBACK');throw err}finally{db.release()}
  }
}
