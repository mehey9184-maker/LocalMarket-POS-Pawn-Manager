'use strict'
const {randomInt,timingSafeEqual}=require('node:crypto')

// Single-process practice inbox. No transport, persistent mail or URL tokens.
module.exports=function inbox(now=Date.now){
  const messages=new Map()
  const key=(kind,purpose)=>kind+':'+purpose
  function prune(){
    for(const [id,m] of messages)if(m.expires<=now())messages.delete(id)
  }
  function issue(account,purpose){
    prune()
    const {kind,login,salt}=account,id=key(kind,purpose),old=messages.get(id)
    if(old&&old.salt===salt&&old.sent+60000>now())return
    messages.set(id,{kind,login,salt,purpose,code:String(randomInt(10000000,100000000)),sent:now(),expires:now()+600000,left:5})
  }
  function consume(account,purpose,code){
    prune()
    const {kind,login,salt}=account,id=key(kind,purpose),m=messages.get(id)
    if(!m||m.login!==login||m.salt!==salt||!m.left)return false
    if(typeof code!=='string'||!/^\d{8}$/.test(code)||!timingSafeEqual(Buffer.from(code),Buffer.from(m.code))){
      m.left--
      return false
    }
    messages.delete(id)
    return true
  }
  function serve(req,send,res){
    if(req.method!=='GET'||req.url!=='/'||req.headers['sec-fetch-site']==='cross-site')return send(403,{})
    prune()
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Cross-Origin-Opener-Policy','same-origin')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    const cards=[...messages.values()].filter(m=>m.left).sort((a,b)=>b.sent-a.sent).map(m=>
      '<article><small>'+m.kind.toUpperCase()+' · '+m.login[0].replace(/[^a-z0-9]/g,'*')+'•••@•••</small><h2>'+
      (m.purpose==='verify'?'Verify your email':'Reset your password')+'</h2><strong>'+m.code+'</strong><p>Valid for up to '+Math.ceil((m.expires-now())/60000)+' min</p></article>').join('')
    send(200,'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Local test inbox</title>'+
      '<style>body{background:#f4f8f6;font:16px system-ui;color:#143f35;margin:6vh auto;width:min(90%,440px)}article{background:white;border:1px solid #d6e6df;border-radius:20px;padding:24px;margin:20px 0}small,a{color:#00644f;font-weight:700}h2{font-size:20px}strong{display:block;padding:12px;border-radius:12px;text-align:center;font:700 28px monospace;letter-spacing:4px;background:#e2f6ed;user-select:all}p{color:#526b63}a{display:inline-block;padding:12px 0}</style>'+
      '<small>LOCALMARKET · PRACTICE</small><h1>Test inbox</h1><p>Only on this computer. No email was sent.</p>'+
      (cards||'<article>No active codes.</article>')+'<a href="/">Refresh inbox</a>','text/html; charset=utf-8')
  }
  return {issue,consume,serve}
}
