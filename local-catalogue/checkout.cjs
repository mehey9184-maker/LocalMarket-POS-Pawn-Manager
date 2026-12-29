'use strict'
const {randomUUID}=require('node:crypto')
const {isDeepStrictEqual}=require('node:util')
const {support,summary}=require('./support.cjs')
const merchants={furniture:0,electronics:3,fashion:1,general:6,hardware:4}
const paid='Paid · demo'
const active=[paid,'Preparing','Ready']
const paths={
  Collection:[paid,'Accepted','Preparing','Ready','Collected'],
  LocalRide:[paid,'Accepted','Preparing','Ready','Handed to LocalRide','Delivered']
}
function ordinaryClaims(shop,i){
  return shop.orders.filter(o=>!o.connected && o.item===i && active.includes(o.status))
    .concat(shop.bargains.filter(b=>b.item===i && b.status==='Reserved'))
    .reduce((n,x)=>n+x.qty,0)
}
// The existing preview may change ordinary demo claims. It must never overwrite
// connected orders, rename a reserved SKU or free another buyer's reservation.
function compatible(old,next){
  const linked=s=>s.orders.filter(o=>o.connected)
  const shared=s=>s.cases.filter(c=>c.connected)
  return isDeepStrictEqual(shared(old),shared(next)) && isDeepStrictEqual(linked(old),linked(next)) && old.products.every((p,i)=>{
    const q=next.products[i]
    return q && (!p.reserved || (q.name===p.name && q.variant===p.variant)) &&
      q.reserved-ordinaryClaims(next,i)===p.reserved-ordinaryClaims(old,i)
  })
}
async function setup(pool,clock=Date.now){
  await pool.query('CREATE TABLE IF NOT EXISTS market_checkouts (token uuid PRIMARY KEY, state text NOT NULL, expires bigint NOT NULL, groups jsonb NOT NULL)')
  // Lock in one order across the five rehearsal shops. Each operation is atomic
  // across shops, including the conversion of an entire basket to paid orders.
  async function transaction(fn){
    const db=await pool.connect()
    try{
      await db.query('BEGIN')
      const rows=await db.query('SELECT kind,shop FROM market_shops ORDER BY kind FOR UPDATE')
      const shops=new Map(rows.rows.map(r=>[r.kind,r.shop]))
      const dirty=new Set()
      function change(kind){dirty.add(kind);return shops.get(kind)}
      const now=clock()
      function release(groups){
        for(const g of groups)for(const l of g.lines){
          const p=change(g.kind).products[l.item]
          if(p.reserved<l.qty)throw Error('Inconsistent reservation')
          p.reserved-=l.qty
        }
      }
      const due=await db.query("UPDATE market_checkouts SET state='expired' WHERE state='held' AND expires<=$1 RETURNING groups",[now])
      for(const r of due.rows)release(r.groups)
      const result=await fn({db,shops,change,release,now})
      for(const kind of dirty)await db.query('UPDATE market_shops SET shop=$1,version=version+1 WHERE kind=$2',[shops.get(kind),kind])
      await db.query('COMMIT')
      return result
    }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
  }
  async function expire(){
    if((await pool.query("SELECT 1 FROM market_checkouts WHERE state='held' AND expires<=$1 LIMIT 1",[clock()])).rowCount)
      await transaction(()=>{})
  }
  async function checkout({db,shops,change,release,now},input){
    const {token,op,groups}=input
    const row=(await db.query('SELECT * FROM market_checkouts WHERE token=$1',[token])).rows[0]
    if(!row){
      if(op!=='hold')return [404,{}]
      if(!Array.isArray(groups)||!groups.length||groups.length>5)return [422,{}]
      const seen=new Set(), saved=[]
      let total=0
      for(const g of groups){
        const shop=shops.get(g?.kind)
        if(!shop || seen.has(g.kind)||!Array.isArray(g.lines)||!g.lines.length ||
           typeof g.ride!=='boolean'||g.m!==merchants[g.kind])return [422,{}]
        if(!require('./hours.cjs')(shop,now).open)return [409,{state:'closed'}]
        seen.add(g.kind)
        let goods=0,large=false
        const lines=[]
        for(const l of g.lines){
          if(!Number.isSafeInteger(l?.qty)||l.qty<1||seen.has(l.id))return [422,{}]
          seen.add(l.id)
          const item=shop.products.findIndex(p=>p.publicId===l.id),p=shop.products[item]
          if(!p?.published||p.qty-p.reserved<l.qty||Math.round(p.price*100)!==l.amount)return [409,{}]
          large ||= g.kind==='furniture'||(g.kind==='general' && [0,2,4,6,8,12,14].includes(p.image))
          goods+=l.qty*l.amount
          lines.push({item,id:l.id,amount:l.amount,qty:l.qty,name:p.name,variant:p.variant,sku:p.id})
        }
        const fee=g.ride?(large?35000:6900):0
        total+=goods+fee
        if(g.goods!==goods||g.fee!==fee||!Number.isSafeInteger(total)||
          (g.ride&&(![1,2].includes(g.destination)||(large&&g.stairs))))return [422,{}]
        saved.push({kind:g.kind,request:g,lines,goods,fee,method:g.ride?'LocalRide':'Collection'})
      }
      for(const g of saved)for(const l of g.lines)change(g.kind).products[l.item].reserved+=l.qty
      const until=now+900000
      await db.query("INSERT INTO market_checkouts VALUES($1,'held',$2,$3)",[token,until,JSON.stringify(saved)])
      return [200,{state:'held',until}]
    }
    if(op==='support'){
      const g=row.groups.find(g=>g.id===input.id)
      if(row.state!=='paid'||!g)return [404,{}]
      const result=support({shops,change,now},g.kind,input,false)
      if(result[0]!==200)return result
    }
    if(op==='cancel'){
      const g=row.groups.find(g=>g.id===input.id)
      if(row.state!=='paid'||!g)return [404,{}]
      const o=shops.get(g.kind).orders.find(o=>o.connected&&o.id===g.id)
      if(!o)return [404,{}]
      if(typeof input.details!=='string'||!input.details.trim()||input.details.length>500)return [422,{}]
      if(!o.cancellation){
        if(![paid,'Accepted','Preparing','Ready'].includes(o.status)||input.from!==o.status)
          return [409,{status:o.status}]
        change(g.kind)
        o.cancellation={state:'Pending',details:input.details.trim(),file:input.file===true,at:now}
        o.events.push({status:'Cancellation requested',at:now})
      }else if(o.cancellation.details!==input.details.trim())return [409,{}]
    }
    if(op==='hold'&&!isDeepStrictEqual(row.groups.map(g=>g.request),groups))return [409,{}]
    if(row.state==='held' && (op==='pay'||op==='release')){
      const valid=row.groups.every(g=>g.lines.every(l=>{
        const p=shops.get(g.kind).products[l.item]
        return p.published&&p.publicId===l.id&&(g.bargain||Math.round(p.price*100)===l.amount)&&p.reserved>=l.qty
      }))
      if(op==='release'||!valid){
        release(row.groups)
        row.state='released'
      }else{
        row.state='paid'
        for(const [i,g] of row.groups.entries()){
          g.id='LM'+randomUUID().replaceAll('-','').slice(0,16)
          const issue=input.partial===true && i===row.groups.length-1
          change(g.kind).orders.unshift({connected:true,id:g.id,item:g.lines[0].item,lines:g.lines,
            ...(g.bargain?{bargain:g.bargain}:{}),qty:g.lines.reduce((n,l)=>n+l.qty,0),goods:g.goods,fee:g.fee,method:g.method,
            status:paid,issue,events:[{status:paid,at:now}]})
        }
      }
      await db.query('UPDATE market_checkouts SET state=$1,groups=$2 WHERE token=$3',[row.state,JSON.stringify(row.groups),token])
    }
    const orders=row.state==='paid'?row.groups.map(g=>{
      const o=shops.get(g.kind).orders.find(o=>o.id===g.id)
      return {id:o.id,status:o.status,issue:o.issue,cancellation:o.cancellation,
        revision:o.events.length+(o.supportRevision||0),at:o.events.at(-1).at,
        ...summary(shops.get(g.kind),o)}
    }):[]
    return [200,{state:row.state,until:Number(row.expires),orders}]
  }
  function advance({shops,change,now,release},{kind,id,from,action='advance',revision}){
    const o=shops.get(kind)?.orders.find(o=>o.connected&&o.id===id)
    if(!o)return [409,{}]
    const pending=o.cancellation?.state==='Pending'
    if(action==='reject'&&o.status==='Rejected' ||
       action==='approve'&&o.cancellation?.state==='Approved' ||
       action==='decline'&&o.cancellation?.state==='Declined')return [200,{status:o.status}]
    if(revision!==undefined && revision!==o.events.length)return [409,{status:o.status}]
    if(action!=='advance'){
      if(o.status!==from)return [409,{status:o.status}]
      if(action==='reject'){
        if(pending||o.status!==paid)return [409,{}]
      }else if(!pending||!['approve','decline'].includes(action))return [409,{}]
      change(kind)
      if(pending)o.cancellation.state=action==='approve'?'Approved':'Declined'
      if(action!=='decline'){
        release([{kind,lines:o.lines}])
        o.status=action==='approve'?'Cancelled':'Rejected'
        o.issue=false
      }
      o.events.push({status:action==='decline'?'Cancellation declined':o.status,at:now})
      return [200,{status:o.status}]
    }
    if(pending||o.issue)return [409,{}]
    const path=paths[o.method],index=path.indexOf(from)
    if(index<0||!path[index+1])return [409,{}]
    if(o.status!==from)return [path.indexOf(o.status)>index?200:409,{status:o.status}]
    const next=path[index+1],shop=change(kind)
    if(['Collected','Handed to LocalRide'].includes(next)){
      for(const l of o.lines){
        const p=shop.products[l.item]
        if(p.reserved<l.qty||p.qty<l.qty)throw Error('Missing reserved stock')
        p.reserved-=l.qty
        p.qty-=l.qty
      }
    }
    o.status=next
    o.events.push({status:next,at:now})
    return [200,{status:next}]
  }
  async function post(req,send,merchant=false){
    if(!req.headers.origin||req.headers['content-type']!=='application/json')return send(403,{})
    let raw='',input
    req.setEncoding('utf8')
    for await(const chunk of req){raw+=chunk;if(raw.length>64000)return send(413,{})}
    try{input=JSON.parse(raw)}catch{return send(400,{})}
    if(!input||(!merchant&&(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(input.token)||
      !['hold','pay','release','status','cancel','support'].includes(input.op))))return send(422,{})
    const result=await transaction(ctx=>{
      if(!merchant)return checkout(ctx,input)
      return input.action==='support'?support(ctx,input.kind,input,true):advance(ctx,input)
    })
    send(...result)
  }
  const bargains=await require('./bargains.cjs')(pool,transaction,merchants)
  return {post,expire,compatible,bargains}
}
module.exports=setup
