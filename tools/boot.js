// Separate from the game graph so a missing chunk doesn't leave a blank screen.
const status=document.getElementById('ff-start');
const message=status.querySelector('p'),retry=status.querySelector('button');
retry.onclick=()=>location.reload();
const timer=setTimeout(()=>{retry.hidden=false},15000);
import('../js/main.js').then(()=>{
  clearTimeout(timer);
  status.remove();
}).catch(error=>{
  clearTimeout(timer);
  message.textContent='游戏加载失败，请检查网络或重新载入完整版本。';
  retry.hidden=false;
  console.error('findFlame startup',error);
});
