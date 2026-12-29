// 旧版共用键只在首次启动无登录凭据时归游客。登录中的旧缓存保留原位，不给游客读取。
let suffix='';
try{
 const marker='ma_h5_guest_suffix_v1';
 suffix=localStorage.getItem(marker)??(localStorage.getItem('ma_auth_token_v1')?':guest':'');
 localStorage.setItem(marker,suffix);
}catch{}
export function storageKey(key,account){
 return key+(account?.uid?':uid:'+account.uid:suffix);
}
