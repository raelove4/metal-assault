// REL-01B 无平台凭据时的访客适配。不会读取、清除或写入网页账号。
export const API_BASE = '';
export const getSavedNickname = () => '训练员';
export const getSavedAccount = () => null;
export const getAuthToken = () => '';
export const getAuthHeaders = () => ({});
export const getUserIdentity = async () => ({provider:'guest', name:getSavedNickname(), token:''});
export function setSavedNickname() {}
export function logoutAccount() {}
export async function loginWithAccount(){return {ok:false,error:'平台身份尚未接入'}}
export const registerAccount=loginWithAccount;
