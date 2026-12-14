// Shared by the interactive list and private image renderer.
(function(root){
  const labels={P1:'Today',P2:'Next',P3:'Later',W:'Waiting'};
  const key=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
  const date=ms=>new Date(ms).toLocaleDateString('sv-SE',{timeZone:'America/Los_Angeles'});
  function plan(tasks,events=[],now=Date.now()){
    const day=date(now);
    const calls=events.filter(e=>!e.past && e.start_iso && Date.parse(e.end_iso||e.start_iso)>now)
      .sort((a,b)=>Date.parse(a.start_iso)-Date.parse(b.start_iso));
    const result={P1:[],P2:[],P3:[],W:[]};
    for(const t of tasks){
      if(t.status==='completed'||t.duplicateOf)continue;
      const name=key([t.project,t.name,t.step].filter(Boolean).join(' '));
      const scheduled=Date.parse(t.when);
      const future=scheduled>now&&date(scheduled)>day;
      const due=scheduled>0&&date(scheduled)<=day;
      const event=!future&&/\b(call|meeting|prep|prepare|review)\b/.test(name)&&
        !/\b(tomorrow|next week|next sunday)\b/.test(name)&&calls.find(e=>
          (key(e.title).match(/[\p{L}]{4,}/gu)||[]).some(w=>
            !/^(call|calls|meeting|with|prep|review|zoom|team|sales|follow|google|busy|from|discovery|session|coaching|poppy|mohamed|intro|strategy)$/.test(w)&&name.split(/[^\p{L}]+/u).includes(w)));
      const urgent=due||event||/\b(today|tonight|asap|urgent)\b/.test(name);
      let p=t.priority||'P2';
      if(t.waiting)p='W';
      else if(!t.manual&&urgent&&!future)p='P1';
      else if(!t.manual&&future&&p==='P1')p='P2';
      result[p in result?p:'P2'].push({...t,hard:!!urgent&&!future,deadline:due?scheduled:event?Date.parse(event.start_iso):Infinity});
    }
    for(const list of Object.values(result)){
      const fixed=list.some(t=>t.manual);
      list.sort((a,b)=>(fixed?0:b.hard-a.hard||a.deadline-b.deadline)||
        (a.order??a.ts??0)-(b.order??b.ts??0));
    }
    let used=0;
    const overflow=[];
    result.P1=result.P1.filter(t=>{
      if(++used<=3||t.hard||t.manual)return true;
      overflow.push(t);return false;
    });
    result.P2.unshift(...overflow);
    return result;
  }
  root.TaskPlan={labels,key,plan,date};
})(globalThis);
