// 只记录实际通过的项目，跳过、重练均不覆盖之前的成绩。
export const lessons=['move','jump','roll','hit','reload','knife','grenade','supply','board','map'];
const valid=items=>lessons.filter(id=>Array.isArray(items)&&items.includes(id));
export function readCourse(key){
  try{return valid(JSON.parse(localStorage.getItem(key)))}catch{return []}
}
export function createCourse(key,repeat=false){
  const history=new Set(readCourse(key));
  const done=new Set(repeat||history.size===lessons.length?[]:history);
  let lastX=null,travel=0,seen=false;
  const course={
    done,current:null,saved:true,flash:'',time:0,
    start(id=lessons.find(k=>!done.has(k))){
      this.current=id||null;
      travel=0;lastX=null;seen=false;
    },
    next(){
      this.start(lessons.slice(lessons.indexOf(this.current)+1).find(id=>!done.has(id))||null);
    },
    signal(id){
      if(!this.current||this.current!==id)return;
      done.add(id);history.add(id);
      try{localStorage.setItem(key,JSON.stringify([...history]));this.saved=true}
      catch{this.saved=false}
      this.flash=id;this.time=1.1;
      this.next();
    },
    tick(s,dt){
      this.time=Math.max(0,this.time-dt);
      const p=s.player;
      if(!p.alive){lastX=null;seen=false;return}
      if(this.current==='move'){
        const dir=Number(!!s.keys.KeyD)-Number(!!s.keys.KeyA);
        if(lastX!==null&&dir&&p.onGround&&p.rollTimer<=0)
          travel+=Math.max(0,Math.min(16,(p.x-lastX)*dir));
        lastX=p.x;
        if(travel>=65)this.signal('move');
      }else if(this.current==='board'||this.current==='map'){
        const open=this.current==='board'?s.keys.Tab&&!s.showTacticalMap:s.showTacticalMap;
        if(open)seen=true;
        else if(seen)this.signal(this.current);
      }
    },
    get distance(){return Math.min(65,Math.floor(travel))}
  };
  course.start();
  return course;
}
