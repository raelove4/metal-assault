// Three.js 资源不随 Group.clear 自动释放。共享材质由 StylePipeline 管理。
export function disposeVisualTree(root, retainedMaterials = new Set()) {
  const geos=new Set(), mats=new Set(), texs=new Set();
  root.traverse(obj=>{
    if (obj.geometry) geos.add(obj.geometry);
    if (obj.material) for (const mat of Array.isArray(obj.material)?obj.material:[obj.material]) {
      if (!retainedMaterials.has(mat)) mats.add(mat);
    }
  });
  for (const mat of mats) for (const v of Object.values(mat)) if (v?.isTexture) texs.add(v);
  texs.forEach(t=>t.dispose()); mats.forEach(m=>m.dispose()); geos.forEach(g=>g.dispose());
}
