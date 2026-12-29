const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const {execFileSync}=require('node:child_process')
const {Pool}=require('pg')
const root=path.resolve(__dirname,'../.market-local')
const data=path.join(root,'data')
const key=path.join(root,'password')
const host='127.0.0.1', port=55887, user='market_local'
function pg(bin,args){
  const exe=path.join(process.env.PG_BIN||'',bin+(process.platform==='win32'?'.exe':''))
  return execFileSync(exe,args,{cwd:root,stdio:bin==='pg_ctl'?'ignore':['ignore','pipe','pipe'],windowsHide:true,timeout:60000})
}
function start(schema='public'){
  if(!/^(public|market_practice|market_test_[a-f0-9]{16})$/.test(schema))throw Error('Invalid schema')
  fs.mkdirSync(root,{recursive:true,mode:0o700})
  if(!fs.existsSync(key)){
    if(fs.existsSync(data))throw Error('Existing cluster missing its key')
    fs.writeFileSync(key,crypto.randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})
  }
  if(!fs.existsSync(path.join(data,'PG_VERSION'))){
    pg('initdb',['-D',data,'-U',user,'--pwfile='+key,'-A','scram-sha-256','--no-locale','-E','UTF8'])
  }
  let running=false
  try{pg('pg_ctl',['status','-D',data]);running=true}catch{}
  if(!running){
    pg('pg_ctl',['start','-D',data,'-l',path.join(root,'postgres.log'),'-o','-h '+host+' -p '+port,'-w'])
  }
  // Explicit connection parameters only. Never load an application .env or DATABASE_URL.
  return new Pool({host,port,user,password:fs.readFileSync(key,'utf8').trim(),database:'postgres',
    ssl:false,connectionTimeoutMillis:3000,options:'-c search_path='+schema})
}
module.exports={start}
if(require.main===module){
  if(process.argv[2]==='stop')pg('pg_ctl',['stop','-D',data,'-m','fast','-w'])
  else {
    const pool=start()
    pool.query('select version(),inet_server_addr(),inet_server_port()').then(r=>console.log(r.rows[0])).finally(()=>pool.end())
  }
}
