import {owns,grantLegacy} from './items.js';
import {basePrice,offerFor} from './offers.js';
export {basePrice as quoteItem};
export function purchaseHistory(profile){
 return (profile?.purchases||[]).slice().reverse().map(entry=>({...entry}));
}
function fail(code,message,status=400){
 throw Object.assign(new Error(message),{code,status,purchaseError:true});
}
// 纯计算。只有调用方确认整份存档写入后，才能向界面报告购买成功。
export function settlePurchase(old,request,at=Date.now(),clock=null,config){
 const {requestId,sku,expectedPrice,revision}=request??{};
 if(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{8,96}$/.test(requestId)||
    typeof sku!=='string'||!Number.isSafeInteger(expectedPrice)||expectedPrice<0||
    !Number.isSafeInteger(revision)||revision<0)fail('INVALID','购买请求无效');
 const history=old.purchases??[];
 const prior=history.find(x=>x.requestId===requestId);
 // 重试可能晚于改价、后续奖励甚至其他购买。只返回原凭证，不回滚当前存档。
 if(prior){
  if(prior.sku!==sku||prior.price!==expectedPrice)fail('REUSED','交易编号已用于不同请求',409);
  return {profile:old,receipt:prior,replayed:true};
 }
 const offer=offerFor(sku,old,clock,config);
 const price=offer?.price??null;
 if(price===null)fail('UNAVAILABLE','该物品不可购买');
 if(!offer.grants.length)fail('OWNED','已持有该物品',409);
 if(offer.remaining===0)fail('LIMIT','本期限购已用完',409);
 if((request.offerKey??null)!==offer.key||expectedPrice!==price)fail('PRICE_CHANGED','价格已变化，请刷新后重新确认',409);
 if(revision!==(old.revision??0))fail('STALE','云端存档已变化，请重新登录核对',409);
 const before=old.credits;
 if(!Number.isSafeInteger(before)||before<0)fail('BALANCE','余额异常，请重新登录');
 if(before<price)fail('FUNDS','金币不足');
 const profile=structuredClone(old);
 for(const id of offer.grants){
  if(!grantLegacy(profile,id))fail('GRANT','物品授权失败');
 }
 if(!owns(profile,sku))fail('GRANT','组合授权不完整');
 profile.credits=before-price;
 const receipt={requestId,sku,granted:offer.grants,base:offer.base,discount:offer.discount,price,before,after:profile.credits,at,revision:revision+1};
 if(offer.quota)receipt.quota=offer.quota;
 profile.purchases=[...history,receipt];
 return {profile,receipt,replayed:false};
}
