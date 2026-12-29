// South Africa is UTC+2 throughout the year. Absent schedules keep the original demo open.
module.exports=function availability(shop,now=Date.now()){
  const hours=shop.profile?.hours
  if(!hours)return {open:true,hours:null,status:'Hours not set'}
  const sa=new Date(now+7200000),day=(sa.getUTCDay()+6)%7,pair=hours[day]
  const time=sa.toISOString().slice(11,16)
  const open=!!pair&&time>=pair[0]&&time<pair[1]
  const status=!pair?'Closed today':open?'Open until '+pair[1]:time<pair[0]?'Closed · opens at '+pair[0]:'Closed for today'
  return {open,hours,status}
}
