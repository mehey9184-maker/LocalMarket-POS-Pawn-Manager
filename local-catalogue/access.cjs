'use strict'
const {randomBytes,scrypt,timingSafeEqual}=require('node:crypto')
const derive=require('node:util').promisify(scrypt)
const {Readable}=require('node:stream')
const random=()=>randomBytes(32).toString('hex')
const roles=['Owner','Manager','Senior cashier','Cashier']
const defaults=[['staff','reports','pricing','inventory','refunds'],['staff','reports','pricing','inventory','refunds'],['inventory'],[]]
const pin=value=>typeof value==='string'&&/^[0-9]{6}$/.test(value)
const code=value=>typeof value==='string'&&/^[a-z0-9_-]{2,24}$/.test(value)
const clean=value=>typeof value==='string'?value.trim().toLowerCase():''
const hash=(value,salt)=>derive(value,salt,64,{N:32768,r:8,p:3,maxmem:67108864})
const rights=(role,shop)=>defaults[role].filter(k=>role===0||!shop.profile?.restricted?.includes(role+'-'+k))
const canManage=(role,target)=>role===0?target>=1:role===1&&target>=2
const loginLimit=5
async function access(pool,kinds,mail){
  await pool.query(`CREATE TABLE IF NOT EXISTS shop_accounts(
    kind text REFERENCES market_shops(kind), login text, name text NOT NULL,
    role integer NOT NULL CHECK(role BETWEEN 0 AND 3), salt text NOT NULL, digest bytea NOT NULL,
    failures integer NOT NULL DEFAULT 0, blocked_until bigint NOT NULL DEFAULT 0,
    enabled boolean NOT NULL DEFAULT true, PRIMARY KEY(kind,login))`)
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS single_owner ON shop_accounts(kind) WHERE role=0')
  await pool.query('ALTER TABLE shop_accounts ADD COLUMN IF NOT EXISTS verified boolean NOT NULL DEFAULT false')
  const sessions=new Map()
  const devices=await require('./devices.cjs')(pool,sessions)
  const revoke=(kind,login)=>{
    for(const [key,s] of sessions)if(s.kind===kind&&s.login===login)sessions.delete(key)
  }
  const locked=new Set()
  const validPassword=value=>typeof value==='string'&&value.trim().length>=12&&value.length<=128
  async function ownerMail(input,send){
    const {kind,op,secret,code}=input,login=clean(input.login)
    if(!kinds.includes(kind)||login.length>100)return send(422,{})
    const account=(await pool.query('SELECT kind,login,salt,verified FROM shop_accounts WHERE kind=$1 AND login=$2 AND role=0 AND enabled',[kind,login])).rows[0]
    if(op==='recover'){
      if(account)mail.issue(account,'reset')
      return send(202,{})
    }
    if(op==='reset'&&!validPassword(secret))return send(422,{})
    if(!account||!mail.consume(account,op,code))return send(410,{})
    const args=[kind,login,account.salt]
    if(op==='reset'){
      const salt=random()
      args.push(salt,await hash(secret,salt))
    }
    const result=await pool.query('UPDATE shop_accounts SET verified=true'+
      (op==='reset'?',salt=$4,digest=$5,failures=0,blocked_until=0':'')+
      ' WHERE kind=$1 AND login=$2 AND salt=$3 AND enabled AND role=0',args)
    if(!result.rowCount)return send(410,{})
    if(op==='reset')revoke(kind,login)
    send(200,{})
  }
  async function login(input,send,agent){
    const {kind,secret,op}=input,login=clean(input.login)
    if(!kinds.includes(kind)||typeof secret!=='string'||secret.length>128)return send(422,{})
    const identity=kind+':'+login
    if(locked.has(identity)||locked.size>=6)return send(429,{})
    locked.add(identity)
    try{
      if(op==='create'){
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)||login.length>100||!validPassword(secret))return send(422,{})
        const salt=random(),digest=await hash(secret,salt)
        const insert=await pool.query("INSERT INTO shop_accounts(kind,login,name,role,salt,digest) VALUES($1,$2,'Owner',0,$3,$4) ON CONFLICT DO NOTHING",[kind,login,salt,digest])
        if(!insert.rowCount)return send(409,{})
      }
      const a=(await pool.query('SELECT * FROM shop_accounts WHERE kind=$1 AND login=$2 AND enabled',[kind,login])).rows[0]
      if(!a||((op==='pin')!==(a.role!==0)))return send(401,{})
      if(a.blocked_until>Date.now())return send(429,{})
      if(a.role&&!pin(secret))return send(422,{})
      if(!timingSafeEqual(await hash(secret,a.salt),a.digest)){
        await pool.query('UPDATE shop_accounts SET failures=(failures+1)%$3,blocked_until=CASE WHEN failures+1>=$3 THEN $4::bigint ELSE 0 END WHERE kind=$1 AND login=$2 AND salt=$5',
          [kind,login,loginLimit,Date.now()+60000,a.salt])
        await devices.record(a,agent,null,false)
        return send(401,{})
      }
      if(!(await pool.query('UPDATE shop_accounts SET failures=0,blocked_until=0 WHERE kind=$1 AND login=$2 AND enabled AND salt=$3',[kind,login,a.salt])).rowCount)return send(401,{})
      if(!a.role&&!a.verified){
        mail.issue(a,'verify')
        return send(202,{verify:true})
      }
      const token=random()
      const info=await devices.record(a,agent,input.deviceId,true)
      sessions.set(token,{...info,kind,login,salt:a.salt,until:info.start+8*3600000})
      send(200,{token})
    }finally{locked.delete(identity)}
  }
  async function staff(input,user,send){
    if(!user.rights.includes('staff'))return send(403,{})
    const {kind,role}=user,login=clean(input.code)
    if(input.op==='list'){
      const list=await pool.query('SELECT login AS code,name,role,enabled FROM shop_accounts WHERE kind=$1 AND role>$2 ORDER BY name',[kind,role])
      return send(200,list.rows)
    }
    if(!code(login))return send(422,{})
    const existing=(await pool.query('SELECT role FROM shop_accounts WHERE kind=$1 AND login=$2',[kind,login])).rows[0]
    if(existing&&!canManage(role,existing.role))return send(403,{})
    if(input.op==='add'){
      if(!Number.isInteger(input.role)||!roles[input.role]||!canManage(role,input.role))return send(403,{})
      if(!pin(input.pin)||typeof input.name!=='string'||!input.name.trim()||input.name.length>48)return send(422,{})
      const salt=random()
      const result=await pool.query('INSERT INTO shop_accounts(kind,login,name,role,salt,digest) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',
        [kind,login,input.name.trim(),input.role,salt,await hash(input.pin,salt)])
      return send(result.rowCount?200:409,{})
    }
    if(!existing)return send(404,{})
    if(input.op==='disable')await pool.query('UPDATE shop_accounts SET enabled=false WHERE kind=$1 AND login=$2',[kind,login])
    else if(input.op==='reset'&&pin(input.pin)){
      const salt=random()
      await pool.query('UPDATE shop_accounts SET salt=$3,digest=$4,enabled=true,failures=0,blocked_until=0 WHERE kind=$1 AND login=$2',[kind,login,salt,await hash(input.pin,salt)])
    }else return send(422,{})
    revoke(kind,login)
    send(200,{})
  }
  return async function authorize(req,send){
    const url=req.url,token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
    let input={}
    if(req.method!=='GET'){
      if(!req.headers.origin||req.headers['content-type']!=='application/json')return send(403,{})
      let raw=''
      req.setEncoding('utf8')
      for await(const part of req){raw+=part;if(raw.length>2000000)return send(413,{})}
      try{input=JSON.parse(raw)}catch{return send(400,{})}
      if(!input||typeof input!=='object'||Array.isArray(input))return send(422,{})
      const copy=Readable.from([raw])
      Object.assign(copy,{headers:req.headers,method:req.method,url})
      req=copy
    }
    if(url==='/api/login'&&req.method==='POST'){
      if(input.op==='shops'){
        const active=(await pool.query('SELECT kind FROM shop_accounts WHERE role=0')).rows.map(x=>x.kind)
        const names=Object.fromEntries((await pool.query("SELECT kind,shop->>'displayName' AS name FROM market_shops")).rows.map(r=>[r.kind,r.name]))
        return send(200,{active,names})
      }
      if(['recover','verify','reset'].includes(input.op))return ownerMail(input,send)
      if(!['create','owner','pin'].includes(input.op))return send(422,{})
      return login(input,send,req.headers['user-agent'])
    }
    for(const [key,s] of sessions)if(s.until<=Date.now())sessions.delete(key)
    const session=sessions.get(token)
    if(!session)return send(401,{})
    if(url==='/api/logout'){sessions.delete(token);return send(200,{})}
    const {kind}=session
    const a=(await pool.query('SELECT a.name,a.role,s.shop,s.version FROM shop_accounts a JOIN market_shops s USING(kind) WHERE a.kind=$1 AND login=$2 AND enabled AND (role<>0 OR verified) AND salt=$3',[kind,session.login,session.salt])).rows[0]
    if(!a||!sessions.has(token))return send(401,{})
    session.last=Date.now()
    const {role,shop,version}=a
    const user={kind,shopName:shop.displayName,name:a.name,role,rights:rights(role,shop),title:roles[role]}
    if(url==='/api/session')return send(200,{...user,warning:await devices.alert(session)})
    if(input.kind!==undefined&&input.kind!==kind)return send(403,{})
    if(url==='/api/devices'&&req.method==='POST')return devices.manage(session,user,input,send)
    if(url==='/api/staff'&&req.method==='POST')return staff(input,user,send)
    if(url==='/api/counter'&&req.method==='GET'){
      const products=shop.products.map(p=>({id:p.id,name:p.name,variant:p.variant,image:p.image,price:p.price,available:p.qty-p.reserved}))
      const orders=shop.orders.filter(o=>o.connected&&o.status==='Ready'&&!o.issue&&o.cancellation?.state!=='Pending').map(o=>({id:o.id,method:o.method,revision:o.events.length,items:o.lines.map(l=>l.qty+' × '+l.name+' · '+l.variant)}))
      const cases=user.rights.includes('refunds')?shop.cases.filter(c=>c.connected&&!c.approval&&c.status==='Awaiting review').map(c=>{
        const o=shop.orders.find(o=>o.id===c.order)
        const previous=shop.cases.filter(x=>x.connected&&x.order===c.order).reduce((n,x)=>n+(x.approval?.amount||0),0)
        return {caseId:c.id,id:c.order,title:c.title,message:c.entries.at(-1)?.message,revision:c.entries.length,previous,remaining:o.goods-previous}
      }).filter(c=>c.remaining>0):[]
      const completed=shop.orders.filter(o=>['Collected','Delivered'].includes(o.status))
      const report=user.rights.includes('reports')?{orders:completed.length,goods:completed.reduce((n,o)=>n+(o.connected?o.goods:Math.round(o.price*(o.bargain?1:o.qty)*100)),0)}:null
      return send(200,{products,orders,cases,report,user,version,name:shop.displayName})
    }
    if(url==='/api/item'&&req.method==='POST'){
      const key=input.op==='price'?'pricing':input.op==='receive'?'inventory':null
      if(!user.rights.includes(key))return send(403,{})
      if(input.version!==version)return send(409,{})
      const p=shop.products.find(p=>p.id===input.id)
      if(!p||!Number.isSafeInteger(input.value)||input.value<1||input.value>999999)return send(422,{})
      if(key==='pricing'){
        if(input.value<100||p.reserved)return send(409,{})
        p.price=input.value/100
      }else{
        if(input.value>9999||!Number.isSafeInteger(p.qty+input.value))return send(422,{})
        p.qty+=input.value
        shop.receipts.unshift({sku:p.id,name:p.name,variant:p.variant,qty:input.value,supplier:'Local counter',reference:'',at:Date.now()})
      }
      const result=await pool.query('UPDATE market_shops SET shop=$1,version=version+1 WHERE kind=$2 AND version=$3',[shop,kind,version])
      return send(result.rowCount?200:409,{})
    }
    if(url==='/api/orders'&&input.kind===kind){
      if(role===0||input.action==='advance'&&input.from==='Ready'||input.action==='support'&&input.task==='approve'&&user.rights.includes('refunds'))return {req,kind,user}
    }
    if(role===0){
      if(url==='/api/shops'&&req.method==='GET'||url==='/api/shops/'+kind&&req.method==='PUT'||
         ['/api/chat','/api/bargains'].includes(url)&&input.kind===kind)return {req,kind,user}
    }
    return send(403,{})
  }
}
module.exports=access
