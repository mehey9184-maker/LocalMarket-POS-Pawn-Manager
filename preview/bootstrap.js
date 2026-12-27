/* Static preview ONLY. Never import this from the production app.
   Every data response is fictional; all real service/financial writes are blocked. */
(() => {
'use strict';
const shop='00000000-0000-4000-8000-000000000101', uid='00000000-0000-4000-8000-000000000201';
const date=new Date().toISOString(), server=location.origin, backend='https://preview.supabase.invalid';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const shopRow={id:shop,shop_name:'Aloe Park Traders',shop_code:'DEMO',address:'Fictional sample shop',phone:'0000000000',email:'demo@example.invalid',timezone:'Africa/Johannesburg',metadata:{}};
const stock=[
{id:id(301),shop_id:shop,sku:'LM-000301',title:'Sample cordless drill',category:'Tools',condition:'Good',acquisition_type:'Existing Stock',cost_basis:230,retail_price:499,status:'Retail Floor',serial_or_imei:'DEMO-DRILL',image_url:'',added_at:date,updated_at:date},
{id:id(302),shop_id:shop,sku:'LM-000302',title:'Sample pledged radio',category:'Electronics',condition:'Good',acquisition_type:'Pawn',cost_basis:400,retail_price:0,status:'Vault Hold',pawn_ticket_id:'DEMO-PAWN',serial_or_imei:'DEMO-RADIO',image_url:'',added_at:date,updated_at:date},
{id:id(303),shop_id:shop,sku:'LM-000303',title:'Sample acquired toolbox',category:'Power Tools',condition:'Good',acquisition_type:'Buy',cost_basis:200,retail_price:399,status:'Retail Floor',serial_or_imei:'DEMO-TOOLBOX',image_url:'',added_at:date,updated_at:date}
];
const people={customers:[{id:id(401),shop_id:shop,full_name:'Sample Pawn Client',id_type:'Passport',id_number:'DEMO-CUST',mobile:'0000000000',address:'Fictional',verified:false,created_at:date,updated_at:date}],sellers:[{id:id(402),shop_id:shop,full_name:'Sample Seller Person',id_type:'Passport',id_number:'DEMO-SELLER',mobile:'0000000000',address:'Fictional',verified:false,created_at:date,updated_at:date}]};
const fixtureSale={id:id(601),shop_id:shop,receipt_number:'DEMO-RECEIPT',timestamp:date,items:[{item:{id:id(602),sku:'LM-000602',title:'Sample sold toolbox',retailPrice:399,costBasis:200,status:'Sold',category:'Power Tools'},quantity:1}],subtotal:399,vat_amount:0,total:399,tender_method:'cash',amount_tendered:400,change:1,receipt_type:'thermal',cashier:'Sample cashier',updated_at:date};
const fixtureLoan={id:id(701),shop_id:shop,ticket_number:'DEMO-PAWN',customer_id:id(401),customer_name:'Sample Pawn Client',customer_id_number:'DEMO-CUST',customer_mobile:'0000000000',customer_address:'Fictional',item_id:id(302),item_title:'Sample pledged radio',item_category:'Audio & Visual',condition:'Good',serial_or_imei:'DEMO-RADIO',principal:400,ncr_monthly_rate:0.01,monthly_interest:4,monthly_storage_admin_fee:0,total_redemption_amount:404,extension_fee:4,start_date:date.slice(0,10),expiry_date:new Date(Date.now()+86400000*2).toISOString().slice(0,10),days_remaining:2,days_elapsed:0,vault_shelf:'SAMPLE A1',status:'Active',history:[],updated_at:date};
const fixtureEntry={id:id(801),shop_id:shop,entry_number:'DEMO-REGISTER',timestamp:date,customer_id:id(402),customer_name:'Sample Seller Person',customer_id_number:'DEMO-SELLER',customer_address:'Fictional',customer_phone:'0000000000',item_description:'Sample previously purchased toolbox',category:'Power Tools',serial_or_imei:'DEMO-TOOLBOX',condition:'Good',acquisition_type:'Buy',consideration_paid:200,officer_name:'',police_station_ref:'Not recorded',verification_status:'PENDING',barcode_ref:'LM-000303',is_cancelled:false,updated_at:date};

const roles=['owner','manager','senior_cashier','cashier','new-owner','guest'];
const requested=new URL(location.href).searchParams.get('role')||'owner';
const role=roles.includes(requested)?requested:'owner', roleName=role==='new-owner'?'owner':role;
const profile={id:uid,shop_id:role==='new-owner'?null:shop,full_name:'Sample '+roleName.replace('_',' '),role:roleName,is_active:true,permissions:{},email:'demo@example.invalid',created_at:date};
const user={id:uid,aud:'authenticated',role:'authenticated',email:'demo@example.invalid',email_confirmed_at:date,confirmed_at:date,app_metadata:{provider:'email',providers:['email']},user_metadata:{full_name:profile.full_name},created_at:date};
const payload=btoa(JSON.stringify({sub:uid,exp:Math.floor(Date.now()/1000)+3600,role:'authenticated',aud:'authenticated'})).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const token='eyJhbGciOiJub25lIn0.'+payload+'.fixture';
const session={access_token:token,refresh_token:'fixture-only',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user};
localStorage.setItem('lm_supabase_url',backend);
localStorage.setItem('lm_supabase_anon_key','fictional-preview-key-never-real-1234567');
if(role==='guest')localStorage.removeItem('sb-preview-auth-token');else localStorage.setItem('sb-preview-auth-token',JSON.stringify(session));
const nativeFetch=window.fetch.bind(window);
const stats={mockReads:0,blockedWrites:0,blockedOther:0};
Object.defineProperty(window,'__LM_REVIEW_STATS',{value:stats});
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json','content-range':'0-1/2'}});
window.fetch=async(input,init)=>{
 const raw=typeof input==='string'||input instanceof URL?String(input):input.url;
 const url=new URL(raw,location.href),method=(init?.method||input?.method||'GET').toUpperCase(),headers=new Headers(init?.headers||input?.headers||{});
 if(url.origin===backend){
  if(url.pathname==='/auth/v1/user')return json(role==='guest'?{message:'Preview guest'}:user,role==='guest'?401:200);
  if(url.pathname.includes('/auth/v1/token')&&role!=='guest')return json(session);
  if(url.pathname.includes('/rpc/')){
   const name=url.pathname.split('/').pop();
   if(name==='check_active_terminal_session')return json({has_active_session:false});
   if(name==='activate_terminal_session')return json({session_id:id(501)});
   if(name==='heartbeat_terminal_session')return json({success:true,status:'active'});
   stats.blockedWrites++; return json({code:'REVIEW_ONLY',message:'Preview only: no real transaction or server mutation is permitted.'},403);
  }
  if(method!=='GET'&&method!=='HEAD'){stats.blockedWrites++;return json({code:'REVIEW_ONLY',message:'Preview only: changes to live services are disabled.'},403)}
  const table=url.pathname.split('/').pop();
  const records={profiles:[profile],shop_profiles:[shopRow],shop_items:stock,...people,pawn_loans:[fixtureLoan],sales:[fixtureSale],saps_entries:[fixtureEntry],seller_transactions:[]}[table]||[];
  stats.mockReads++;
  const single=(headers.get('accept')||'').includes('vnd.pgrst.object');
  return json(single?(records[0]||null):records);
 }
 // Permit static assets from this specific preview origin, nothing else.
 if(url.origin===server&&method==='GET'&&/^\/(?:assets|brand)\/[\w.\/-]+$/.test(url.pathname))return nativeFetch(input,init);
 stats.blockedOther++;
 return json({success:false,error:'Cloudflare review only: external service disabled.'},503);
};
// Deny actual Realtime connections as well. CSP also denies all network connections.
class PreviewSocket extends EventTarget {
 static CONNECTING=0; static OPEN=1; static CLOSING=2; static CLOSED=3;
 constructor(url){super();this.url=String(url);this.readyState=3;setTimeout(()=>{const e=new Event('close');this.dispatchEvent(e);this.onclose?.(e)},0)}
 close(){} send(){}
}
window.WebSocket=PreviewSocket;
const warn=()=>{const n=document.getElementById('review-message');if(n){n.textContent='External communication is disabled in this fictional review.';setTimeout(()=>{n.textContent='Fictional data · no live transactions'},3500)}};
window.open=(url)=>{warn();return null};
document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(a&&new URL(a.href,location.href).origin!==location.origin){e.preventDefault();warn()}},true);
document.addEventListener('DOMContentLoaded',()=>{
 const selector=document.getElementById('review-role');
 if(selector){selector.value=role;selector.onchange=()=>{const u=new URL(location.href);u.searchParams.set('role',selector.value);location.replace(u)}}
 document.getElementById('review-reset')?.addEventListener('click',async()=>{
  if(!confirm('Reset only this fictional dashboard preview?'))return;
  // This isolated origin has no production workspace or records.
  localStorage.clear();sessionStorage.clear();
  try{for(const db of await indexedDB.databases())if(db.name)indexedDB.deleteDatabase(db.name)}catch{}
  location.replace(location.pathname+'?role='+encodeURIComponent(role));
 });
 const b=document.getElementById('review-bar');if(b){new ResizeObserver(()=>document.documentElement.style.setProperty('--review-height',b.offsetHeight+'px')).observe(b)}
});
})();
