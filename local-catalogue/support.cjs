'use strict'
const {randomUUID}=require('node:crypto')
const reasons=['Request a return','Dispute','Request a refund']
const restricted=/https?:|www\.|@|\d(?:[\s-]*\d){6}|whats\s*app|pay me/i
const pending='Awaiting review'
const casesFor=(shop,id)=>shop.cases.filter(c=>c.connected && c.order===id)
function summary(shop,o){
  const cases=casesFor(shop,o.id)
  const approved=cases.reduce((sum,c)=>sum+(c.approval?.amount||0),0)
  return {cases,approved}
}
// Called inside the checkout transaction while the merchant shop is locked.
// The original paid amounts and physical inventory never change on review.
function support({shops,change,now},kind,input,merchant){
  const shop=shops.get(kind)
  const o=shop?.orders.find(o=>o.connected && o.id===input.id)
  if(!o)return [404,{}]
  const {cases,approved}=summary(shop,o)
  const {task,reason,caseId,revision,target}=input
  let c=cases.find(c=>c.id===caseId)
  if(!c && task!=='open')return [404,{}]
  const entry=(sender,message,evidence=false)=>({sender,message,evidence,at:now})
  if(task==='open'||task==='reply'){
    const text=typeof input.details==='string'?input.details.trim():''
    if(!text||text.length>(merchant?300:500)||restricted.test(text))return [422,{}]
    const sender=merchant&&task==='reply'?'Merchant':'Sample buyer'
    const evidence=input.file===true
    if(task==='open'){
      if(!reasons.includes(reason))return [422,{}]
      c=cases.find(c=>c.title===reason)
      if(c)return [c.entries[0].message===text?200:409,{caseId:c.id}]
      c={id:'CASE-'+randomUUID().slice(0,12),order:o.id,connected:true,title:reason,
        stage:o.status,entries:[],status:pending}
      shop.cases.push(c)
    }else{
      if(c.entries.some(e=>e.sender===sender&&e.message===text&&e.evidence===evidence))
        return [200,{caseId:c.id}]
      if(revision!==c.entries.length)return [409,{}]
      if(!merchant)c.status=pending
    }
    c.entries.push(entry(sender,text,evidence))
  }else if(merchant && task==='approve'){
    // A cumulative target means a replay, even from another case, cannot add
    // the same amount again. Require the exact balance the reviewer saw.
    if(c.approval)return [target===c.approval.target?200:409,{caseId:c.id}]
    if(!Number.isSafeInteger(target)||target<=0||target>o.goods)return [422,{}]
    if(target<=approved||input.previous!==approved||revision!==c.entries.length||c.status!==pending)
      return [409,{}]
    c.approval={amount:target-approved,target,at:now}
    c.status='Refund approved · simulation only'
    c.entries.push(entry('Review',c.status+' · R '+(c.approval.amount/100).toFixed(2)))
  }else if(merchant && task==='review'){
    if(c.status!==pending)return [409,{}]
    if(revision!==c.entries.length)return [409,{}]
    c.status=c.approval?'Follow-up reviewed':'Reviewed · no refund'
    c.entries.push(entry('Review',c.status))
  }else return [422,{}]
  change(kind)
  o.supportRevision=(o.supportRevision||0)+1
  return [200,{caseId:c.id}]
}
module.exports={support,summary}
