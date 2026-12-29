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
  // Typing is short-lived. Keep text and draft contents out of presence events.
  await pool.query('CREATE TABLE IF NOT EXISTS market_chat_files (id uuid PRIMARY KEY, body bytea NOT NULL)')
  const activity=new Map()
  const signatures=new Map([
    ['image/jpeg','ffd8ff'],['image/png','89504e470d0a1a0a'],
    ['application/pdf','255044462d'],['audio/webm','1a45dfa3']
  ])
  async function enrich(db,t,kind,merchant){
    const [type,id]=t.context.split('/')
    const result={...t,kind,typing:!t.blocked&&activity.get(t.id+(merchant?'buyer':'shop'))>Date.now()}
    if(type==='request'){
      const r=(await db.query('SELECT data FROM market_bargains WHERE id=$1',[id])).rows[0]?.data
      const o=r?.offers.find(q=>q.kind===kind&&q.id===t.offer)
      if(o)result.card={limit:r.limit,all:r.all,goods:o.goods,fee:o.fee,expires:o.expires,
        status:o.status==='pending'&&o.expires<=Date.now()?'expired':o.status,request:r.status}
    }else if(type==='product'||type==='order'){
      const shop=(await db.query('SELECT shop FROM market_shops WHERE kind=$1',[kind])).rows[0].shop
      if(type==='product'){
        const p=shop.products.find(p=>String(p.publicId)===id&&p.published)
        result.card=p?{price:Math.round(p.price*100),available:p.qty-p.reserved,image:p.image}:null
      }else{
        const o=shop.orders.find(o=>o.connected&&o.id===id)
        if(o)result.card={method:o.method,status:o.cancellation?.state==='Pending'?'Cancellation requested':o.issue?'Under review':o.status}
      }
    }
    return result
  }
  async function handle(db,x,merchant){
    const {kind,op,buyer,context,offer=null,key,text,thread}=x
    if(merchant?!types.includes(kind):!uuid(buyer))return invalid
    if(op==='list'){
      const rows=await db.query('SELECT kind,blocked,threads FROM market_chats WHERE '+(merchant?'kind':'buyer')+'=$1',[merchant?kind:buyer])
      const list=[]
      for(const row of rows.rows)for(const t of row.threads)
        list.push(await enrich(db,{...t,blocked:row.blocked},row.kind,merchant))
      return [200,list]
    }
    if(!types.includes(kind))return invalid
    if(!merchant&&op==='block'&&typeof x.blocked==='boolean'){
      await db.query('INSERT INTO market_chats(buyer,kind,blocked) VALUES($1,$2,$3) ON CONFLICT(buyer,kind) DO UPDATE SET blocked=excluded.blocked',[buyer,kind,x.blocked])
      return [200,{blocked:x.blocked}]
    }
    if(!['send','ack','typing','file'].includes(op))return invalid
    if(op==='send'&&(!uuid(key)||!safe(text)))return invalid
    if(op!=='send'&&!uuid(thread))return invalid
    let owner=buyer
    if(merchant){
      if(!uuid(thread))return invalid
      owner=(await db.query('SELECT buyer FROM market_chats WHERE kind=$1 AND threads @> $2::jsonb',[kind,JSON.stringify([{id:thread}])])).rows[0]?.buyer
      if(!owner)return missing
    }else if(op==='send'){
      if(typeof context!=='string'||(offer!==null&&!uuid(offer)))return invalid
      await db.query('INSERT INTO market_chats(buyer,kind) VALUES($1,$2) ON CONFLICT DO NOTHING',[buyer,kind])
    }
    // Serialize both participants, retries and blocks against the same row.
    const row=(await db.query('SELECT blocked,threads FROM market_chats WHERE buyer=$1 AND kind=$2 FOR UPDATE',[owner,kind])).rows[0]
    if(!row)return missing
    if(row.blocked)return [403,{}]
    const threads=row.threads
    let t=threads.find(t=>merchant||op!=='send'?t.id===thread:t.context===context&&t.offer===offer)
    const from=merchant?'shop':'buyer'
    if(op!=='send'){
      if(!t)return missing
      if(op==='file'){
        const file=t.messages.find(m=>m.file?.id===x.id)?.file
        if(!file)return missing
        const data=(await db.query('SELECT body FROM market_chat_files WHERE id=$1',[file.id])).rows[0]
        return data?[200,{data:data.body.toString('base64')}]:missing
      }
      if(op==='typing'){
        activity.set(t.id+from,Date.now()+4200)
        if(activity.size>100)for(const [id,until] of activity)if(until<Date.now())activity.delete(id)
        return [200,{}]
      }
      const end=t.messages.findIndex(m=>m.key===key&&m.from!==from)
      if(end<0)return missing
      let changed=false
      for(const m of t.messages.slice(0,end+1)){
        if(m.from===from)continue
        if(!m.delivered){m.delivered=Date.now();changed=true}
        if(x.read===true&&!m.read){m.read=Date.now();changed=true}
      }
      if(changed)await db.query('UPDATE market_chats SET threads=$1 WHERE buyer=$2 AND kind=$3',[JSON.stringify(threads),owner,kind])
      return [200,{}]
    }
    let bytes
    if(x.reply!==undefined&&(!uuid(x.reply?.key)||!['buyer','shop'].includes(x.reply.from)))return invalid
    if(x.file!==undefined){
      const {mime,data}=x.file||{}
      if(!signatures.has(mime)||typeof data!=='string'||x.product!==undefined)return invalid
      bytes=Buffer.from(data,'base64')
      if(bytes.length>1048576||bytes.toString('base64')!==data||
        !bytes.subarray(0,8).toString('hex').startsWith(signatures.get(mime)))return invalid
    }
    for(const existing of threads){
      const prior=existing.messages.find(msg=>msg.key===key&&msg.from===from)
      if(!prior)continue
      if(existing!==t||prior.text!==text.trim()||prior.product?.id!==x.product||
        prior.reply?.key!==x.reply?.key||prior.reply?.from!==x.reply?.from||
        prior.file?.mime!==x.file?.mime)return conflict
      if(bytes){
        const saved=await db.query('SELECT body FROM market_chat_files WHERE id=$1',[prior.file.id])
        if(!saved.rows[0]?.body.equals(bytes))return conflict
      }
      return [200,t]
    }
    if(!t){
      if(merchant)return missing
      const label=await topic(db,x)
      if(!label)return missing
      t={id:randomUUID(),context,offer,label,messages:[]}
      threads.push(t)
    }
    const message={key,from,text:text.trim(),at:Date.now()}
    if(x.reply){
      const target=t.messages.find(m=>m.key===x.reply.key&&m.from===x.reply.from)
      if(!target)return missing
      message.reply={key:target.key,from:target.from,text:target.text}
    }
    if(bytes){
      message.file={id:randomUUID(),mime:x.file.mime,size:bytes.length}
      await db.query('INSERT INTO market_chat_files VALUES($1,$2)',[message.file.id,bytes])
    }
    if(x.product!==undefined){
      const shop=(await db.query('SELECT shop FROM market_shops WHERE kind=$1',[kind])).rows[0].shop
      const p=shop.products.find(p=>p.published&&p.publicId===x.product)
      if(!p)return missing
      message.product={id:p.publicId,name:p.name,variant:p.variant}
    }
    activity.delete(t.id+from)
    t.messages.push(message)
    await db.query('UPDATE market_chats SET threads=$1 WHERE buyer=$2 AND kind=$3',[JSON.stringify(threads),owner,kind])
    return [200,t]
  }
  return async(req,send,merchant=false)=>{
    if(!req.headers.origin||req.headers['content-type']!=='application/json')return send(403,{})
    let raw='',input
    req.setEncoding('utf8')
    for await(const part of req){raw+=part;if(raw.length>1408000)return send(413,{})}
    try{input=JSON.parse(raw)}catch{return send(422,{})}
    if(raw.length>8192&&!input?.file)return send(413,{})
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
