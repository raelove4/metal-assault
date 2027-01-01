// Decimal bytes in the unpacked browser package. Count lazy JS conservatively.
export function budget(files,limits){
 const categories=Object.fromEntries(Object.keys(limits.groups).map(k=>[k,0]));
 let startup=0,largest=0;
 for(const {name,bytes} of files){
  const dir=name.split('/')[1];
  const group=name.startsWith('app/')?'code':name.startsWith('css/')||name==='assets/hangar.webp'?'ui':
   name.startsWith('assets/')&&Object.hasOwn(categories,dir)?dir:'other';
  categories[group]+=bytes;
  if(!name.startsWith('assets/')||!limits.lazyDirs.includes(dir))startup+=bytes;
  largest=Math.max(largest,bytes);
 }
 const over=Object.keys(categories).filter(k=>categories[k]>limits.groups[k]);
 return {startup,categories,largest,over};
}
