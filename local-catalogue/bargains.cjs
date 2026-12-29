'use strict'
const {randomUUID}=require('node:crypto')
const {isDeepStrictEqual}=require('node:util')
const hour=3600000
const normal=s=>s.trim().toLowerCase().replace(/\s+/g,' ')
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)
const amount=n=>Number.isSafeInteger(n)&&n>0&&n<1e9
const conflict=[409,{error:'Bargain or stock changed. Review the latest details.'}]
const invalid=[422,{error:'Check the items, quantities and budget.'}]
function valid(d){
  return amount(d?.limit)&&[0,1].includes(d.all)&&[0,1].includes(d.ride)&&
    Array.isArray(d.lines)&&d.lines.length&&d.lines.every(l=>typeof l?.name==='string'&&
      l.name.trim()&&l.name.length<=96&&Number.isInteger(l.qty)&&l.qty>=1&&l.qty<=10&&
      [0,1,2].includes(l.state)&&[0,1].includes(l.flex))&&d.limit>=pieces(d)
}
const pieces=d=>d.lines.reduce((n,l)=>n+l.qty,0)
// Customer capabilities and other shops' quotes never enter the merchant feed.
function view(r,kind){
  const {id,status,expires,lines,limit,ride,all,round,offers,winner,until}=r
  return {id,status,expires,lines,limit,ride,all,round,
    last:offers.findLast(o=>o.kind===kind),won:winner?.kind===kind,until,
    declined:r.passed.includes(kind)}
}
function build(r,ctx,input,merchants){
  const {kind,ids,exact}=input, shop=ctx.shops.get(kind)
  if(!Array.isArray(ids)||ids.length!==r.lines.length||typeof exact!=='boolean')return
  const lines=[],counts=new Map()
  let large=false
  for(const [i,l] of r.lines.entries()){
    const item=shop.products.findIndex(p=>p.publicId===ids[i]),p=shop.products[item]
    counts.set(item,(counts.get(item)||0)+l.qty)
    if(!p?.published||p.qty-p.reserved<counts.get(item)||l.state===1)return
    const name=p.name+' · '+p.variant
    const match=normal(l.name)===normal(name)||normal(l.name)===normal(p.name)
    if(!match&&(exact||!l.flex))return
    large ||= kind==='furniture'||(kind==='general'&&[0,2,4,6,8,12,14].includes(p.image))
    lines.push({item,id:p.publicId,sku:p.id,name:p.name,variant:p.variant,state:0,qty:l.qty})
  }
  const fee=r.ride?(large?35000:6900):0
  const goods=exact?r.limit-(r.all?fee:0):input.goods
  if(!amount(goods)||goods<pieces(r))return
  const each=Math.floor(goods/pieces(r))
  lines.forEach((l,i)=>l.amount=each*l.qty+(i?0:goods-each*pieces(r)))
  return {kind,m:merchants[kind],lines,goods,fee,exact}
}
async function reserve(ctx,r,o){
  const token=randomUUID()
  const g={kind:o.kind,m:o.m,lines:o.lines,goods:o.goods,fee:o.fee,bargain:r.id,
    method:r.ride?'LocalRide':'Collection'}
  for(const l of g.lines)ctx.change(g.kind).products[l.item].reserved+=l.qty
  for(const q of r.offers)if(q.status==='pending')q.status=q===o?'accepted':'withdrawn'
  r.status='reserved'
  r.winner=o
  r.until=ctx.now+hour
  r.token=token
  await ctx.db.query("INSERT INTO market_checkouts VALUES($1,'held',$2,$3)",[token,r.until,JSON.stringify([g])])
}
// Called under checkout's ordered shop locks. The checkout ledger owns every release.
async function reconcile(ctx,r){
  if(r.status==='reserved'){
    const {state}=(await ctx.db.query('SELECT state FROM market_checkouts WHERE token=$1',[r.token])).rows[0]
    if(state==='paid')r.status='converted'
    else if(state!=='held'){
      r.status=state==='expired'?'open':'cancelled'
      r.offers.find(o=>o.id===r.winner.id).status=state==='expired'?'expired':'withdrawn'
      r.round++
      r.passed=[]
      delete r.winner
      delete r.token
      delete r.until
    }
  }
  if(r.status==='open'&&r.expires<=ctx.now)r.status='expired'
  for(const o of r.offers)if(o.status==='pending'&&(o.expires<=ctx.now||r.status!=='open'))o.status='expired'
}
async function apply(ctx,r,input,merchants){
  const {op,kind,offer}=input
  if(op==='cancel'){
    if(!['reserved','open'].includes(r.status))return conflict
    if(r.token){
      const row=await ctx.db.query("UPDATE market_checkouts SET state='released' WHERE token=$1 AND state='held' RETURNING groups",[r.token])
      if(!row.rowCount)return conflict
      ctx.release(row.rows[0].groups)
    }
    r.status='cancelled'
    for(const o of r.offers)if(['accepted','pending'].includes(o.status))o.status='withdrawn'
    delete r.winner
    delete r.token
    return
  }
  if(r.status!=='open')return conflict
  if(op==='quote'||op==='pass'){
    const last=r.offers.findLast(o=>o.kind===kind)
    if(r.passed.includes(kind)||input.round!==r.round||(last?.id??null)!==input.previous)return conflict
    if(op==='pass'){
      if(last?.status==='pending')last.status='withdrawn'
      r.passed.push(kind)
      return
    }
    if(input.exact&&!require('./hours.cjs')(ctx.shops.get(kind),ctx.now).open)return conflict
    const terms=build(r,ctx,input,merchants)
    if(!terms)return conflict
    if(last?.status==='pending')last.status='superseded'
    const o={...terms,id:randomUUID(),status:'pending',expires:Math.min(ctx.now+2*hour,r.expires)}
    r.offers.push(o)
    if(o.exact)await reserve(ctx,r,o)
  }else{
    const o=r.offers.find(q=>q.id===offer&&q.status==='pending')
    if(!o)return conflict
    if(op==='decline'){o.status='declined';return}
    if(!require('./hours.cjs')(ctx.shops.get(o.kind),ctx.now).open)return conflict
    const fresh=build(r,ctx,{...o,ids:o.lines.map(l=>l.id)},merchants)
    if(!fresh||!isDeepStrictEqual(fresh.lines,o.lines)||fresh.fee!==o.fee)return conflict
    await reserve(ctx,r,o)
  }
}
module.exports=async function setup(pool,transaction,merchants){
  await pool.query('CREATE TABLE IF NOT EXISTS market_bargains (secret uuid PRIMARY KEY, id uuid UNIQUE NOT NULL, data jsonb NOT NULL, created timestamptz DEFAULT now())')
  return async function post(req,send,merchant=false){
    if(!req.headers.origin||req.headers['content-type']!=='application/json')return send(403,{})
    let raw='',input
    req.setEncoding('utf8')
    for await(const part of req){raw+=part;if(raw.length>64000)return send(413,{})}
    try{input=JSON.parse(raw)}catch{return send(400,{})}
    if(!input)return send(422,{})
    const {op,secret,kind,id,draft}=input
    if(merchant?(!Object.hasOwn(merchants,kind)||!['inbox','quote','pass'].includes(op)||(op!=='inbox'&&!uuid(id))):
      (!uuid(secret)||!['post','read','cancel','accept','decline'].includes(op)))return send(422,{})
    const result=await transaction(async ctx=>{
      const {db,now}=ctx
      const rows=(await db.query(op==='inbox'?'SELECT data FROM market_bargains ORDER BY created DESC':
        merchant?'SELECT data FROM market_bargains WHERE id=$1':'SELECT data FROM market_bargains WHERE secret=$1',
        op==='inbox'?[]:[merchant?id:secret])).rows
      if(op==='post'){
        if(!valid(draft))return invalid
        if(rows.length){
          const r=rows[0].data
          if(!isDeepStrictEqual(draft,{lines:r.lines,limit:r.limit,all:r.all,ride:r.ride}))return conflict
        }else{
          const r={lines:draft.lines.map(({name,qty,state,flex})=>({name,qty,state,flex})),
            limit:draft.limit,all:draft.all,ride:draft.ride,id:randomUUID(),status:'open',
            offers:[],passed:[],round:0,expires:now+24*hour}
          await db.query('INSERT INTO market_bargains(secret,id,data) VALUES($1,$2,$3)',[secret,r.id,r])
          return [200,r]
        }
      }
      if(!rows.length&&op!=='inbox')return [404,{}]
      const feed=[]
      for(const {data:r} of rows){
        const before=structuredClone(r)
        await reconcile(ctx,r)
        const error=['inbox','read','post'].includes(op)?null:await apply(ctx,r,input,merchants)
        if(!isDeepStrictEqual(before,r))await db.query('UPDATE market_bargains SET data=$1 WHERE id=$2',[r,r.id])
        if(error)return error
        if(op!=='inbox')return [200,merchant?view(r,kind):r]
        if(r.status==='open'||r.winner?.kind===kind||r.offers.some(o=>o.kind===kind))feed.push(view(r,kind))
      }
      return [200,feed]
    })
    send(...result)
  }
}
