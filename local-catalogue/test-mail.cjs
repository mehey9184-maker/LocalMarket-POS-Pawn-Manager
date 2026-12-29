'use strict'
const assert=require('node:assert/strict')
let now=1000
const inbox=require('./test-inbox.cjs')(()=>now)
const owner={kind:'hardware',login:'demo@example.test',salt:'one'}
function read(site='none'){
  let result
  inbox.serve({method:'GET',url:'/',headers:{'sec-fetch-site':site}},(status,html)=>{
    result=status===200?html.match(/<strong>([0-9]{8})<\/strong>/)?.[1]:status
  },{setHeader(){}})
  return result
}
inbox.issue(owner,'verify')
const code=read()
assert(code)
assert.equal(read('cross-site'),403)
assert(!inbox.consume({...owner,salt:'two'},'verify',code))
assert(!inbox.consume(owner,'reset',code))
for(let i=0;i<5;i++)assert(!inbox.consume(owner,'verify','00000000'))
assert(!inbox.consume(owner,'verify',code))
now+=59999
inbox.issue(owner,'verify')
assert.equal(read(),undefined)
now++
inbox.issue(owner,'verify')
const replacement=read()
assert(replacement)
now+=600000
assert(!inbox.consume(owner,'verify',replacement))
assert.equal(read(),undefined)
inbox.issue(owner,'reset')
const reset=read()
assert(inbox.consume(owner,'reset',reset))
assert(!inbox.consume(owner,'reset',reset))
console.log('PASS simulated expiry, failed-code limit, resend delay, purpose and credential binding, one use, cross-site denial')
