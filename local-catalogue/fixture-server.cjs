// Pre-login regression suites use synthetic temporary schemas only.
module.exports=(test,clock)=>{
  if(test!==true)throw Error('Disposable test data only')
  return require('./server.cjs')(true,clock,false)
}
