// 兼容性变化才递增 protocol，静态资源版本独立于联机协议。
export const BUILD='OPT-01H';
export const PROTOCOL=24;
import {recoveryPolicy} from './recovery.js';
export const REJOIN_SECONDS=recoveryPolicy.auto;
