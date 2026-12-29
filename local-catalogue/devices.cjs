'use strict'
const {randomUUID,createHash}=require('node:crypto')
function label(agent=''){
  const browser=/Edg/.test(agent)?'Edge':/Firefox|FxiOS/.test(agent)?'Firefox':/Chrome|CriOS/.test(agent)?'Chrome':/Safari/.test(agent)?'Safari':'Other browser'
  const system=/iPhone/.test(agent)?'iPhone':/iPad/.test(agent)?'iPad':/Android/.test(agent)?'Android':/Windows/.test(agent)?'Windows':/Macintosh/.test(agent)?'Mac':/Linux/.test(agent)?'Linux':''
  return browser+(system?' · '+system:'')
}
module.exports=async function devices(pool,sessions){
  await pool.query(`CREATE TABLE IF NOT EXISTS shop_logins(
    id bigserial PRIMARY KEY, kind text NOT NULL, login text NOT NULL,
    at timestamptz DEFAULT now(), device text NOT NULL, fingerprint text,
    success boolean NOT NULL, warning text, reviewed boolean DEFAULT false,
    FOREIGN KEY(kind,login) REFERENCES shop_accounts(kind,login));
    CREATE INDEX IF NOT EXISTS shop_recent ON shop_logins(kind,login,id DESC)`)
  const scope=s=>[s.kind,s.login]
  const where=' WHERE kind=$1 AND login=$2'
  async function record(a,agent,deviceId,success){
    const device=label(agent)
    const fingerprint=success?createHash('sha256').update(JSON.stringify([...scope(a),device,
      typeof deviceId==='string'&&deviceId.length===36?deviceId:''])).digest('hex'):null
    let warning=null
    if(success){
      const known=await pool.query('SELECT bool_or(fingerprint=$3) AS seen FROM shop_logins'+where+' AND success',[...scope(a),fingerprint])
      if(known.rows[0].seen===false)warning='New browser'
    }else if(a.failures>=2)warning='Repeated failed attempts'
    await pool.query('INSERT INTO shop_logins(kind,login,device,fingerprint,success,warning) VALUES($1,$2,$3,$4,$5,$6)',
      [...scope(a),device,fingerprint,success,warning])
    await pool.query('DELETE FROM shop_logins WHERE id IN (SELECT id FROM shop_logins'+where+' ORDER BY id DESC OFFSET 50)',scope(a))
    const start=Date.now()
    return {id:randomUUID(),device,start,last:start}
  }
  async function alert(session){
    return (await pool.query('SELECT 1 FROM shop_logins'+where+' AND warning IS NOT NULL AND NOT reviewed LIMIT 1',scope(session))).rowCount>0
  }
  async function manage(session,user,input,send){
    const {op,target}=input
    let login=session.login
    if(target!==undefined){
      if(user.role!==0||typeof target!=='string'||!(await pool.query('SELECT 1 FROM shop_accounts'+where+' AND role>0',[session.kind,target])).rowCount)return send(403,{})
      login=target
    }
    if(!['list','review','end','others'].includes(op))return send(422,{})
    const args=[session.kind,login]
    if(op==='review'){
      if(target!==undefined||typeof input.through!=='string'||!/^\d{1,18}$/.test(input.through))return send(403,{})
      await pool.query('UPDATE shop_logins SET reviewed=true'+where+' AND id<=$3 AND warning IS NOT NULL',[...args,input.through])
    }
    const history=(await pool.query('SELECT id,at,device,success,warning,reviewed FROM shop_logins'+where+' ORDER BY id DESC',args)).rows
    if(![...sessions.values()].includes(session)||session.until<=Date.now())return send(401,{})
    const active=[]
    for(const [key,s] of sessions){
      if(s.kind!==session.kind||s.login!==login||s.until<=Date.now())continue
      const current=s===session
      if(!current&&(op==='others'||op==='end'&&input.id===s.id)){
        sessions.delete(key)
        continue
      }
      const {id,device,start,last}=s
      active.push({id,device,start,last,current})
    }
    active.sort((a,b)=>Number(b.current)-Number(a.current)||b.last-a.last)
    send(200,{active,history})
  }
  return {record,alert,manage}
}
