// 最近一次诊断仅保存在本页。保留原始异常对象，方便在控制台定位源码。
export const renderIssues = new EventTarget();
export function reportRenderIssue(stage,error,action) {
  const title = '[01B.1] ' + stage + ' · ' + action;
  console.warn(title,error);
  const detail = title + '\n' + (error?.stack || error?.message || String(error));
  renderIssues.dispatchEvent(new CustomEvent('issue',{detail}));
}
