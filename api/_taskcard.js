import '../task-plan.js';
import {readFileSync} from 'node:fs';
import satori from 'satori';
import {Resvg} from '@resvg/resvg-js';
const fonts=[400,600,700].map(weight=>({name:'Inter',weight,data:readFileSync(new URL('./_fonts/inter-'+weight+'.woff',import.meta.url))}));
const div=(style,...children)=>({type:'div',props:{style:{display:'flex',boxSizing:'border-box',...style},children}});
const colors={P1:'#ff9064',P2:'#ffcb60',P3:'#b8c0cd',W:'#c4a4ff'};
export async function taskCard(tasks,events=[],now=Date.now()){
  const {labels,plan,date}=globalThis.TaskPlan;
  const groups=plan(tasks,events,now);
  const done=tasks.filter(t=>!t.duplicateOf&&t.completedAt&&date(t.completedAt)===date(now)&&t.status==='completed').length;
  const total=Object.values(groups).flat().length;
  const stamp=new Date(now).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'America/Los_Angeles'});
  const between={width:752,alignItems:'center',justifyContent:'space-between'};
  const lines=[div({...between,marginBottom:6},div({fontSize:44,fontWeight:700,letterSpacing:-1.5},'Today'),div({color:'#b5bdca',fontSize:25},stamp)),
    div({width:752,height:6,borderRadius:4,background:'#292e38',marginTop:14},div({background:'#67dbb0',borderRadius:4,width:(100*done/Math.max(1,groups.P1.length+done))+'%'}))];
  let shown=0;
  for(const [p,list] of Object.entries(groups)){
    if(!list.length||shown>=24)continue;
    const color=colors[p];
    lines.push(div({marginTop:32,marginBottom:8,fontSize:p==='P1'?28:23,fontWeight:700,letterSpacing:1.5,color},p==='P1'?'TODAY':labels[p].toUpperCase()));
    for(const t of list){
      if(shown>=24)break;
      const first=shown++===0&&p==='P1';
      const title=[t.project,t.name].filter(Boolean).join(' · ');
      lines.push(div({width:752,alignItems:'center',background:first?'#36241e':'#18181b',border:first?'2px solid #ff9064':'2px solid #232326',borderRadius:18,padding:'20px 22px',marginTop:8},
        div({width:36,height:36,flexShrink:0,border:'2px solid '+color,borderRadius:p==='P1'?18:9,marginRight:18,background:p==='P1'?color:'transparent',alignItems:'center',justifyContent:'center',fontSize:23,fontWeight:700,color:'#130f10'},p==='P1'?String(shown):''),
        div({flexDirection:'column',flexGrow:1,flexShrink:1,width:first?517:630},
          div({fontSize:p==='P1'?30:28,fontWeight:p==='P1'?700:600,letterSpacing:-0.65,wordBreak:'break-word'},title.length>125?title.slice(0,124)+'…':title),
          ...(t.step?[div({fontSize:23,color:'#b6becb',marginTop:6},t.step.slice(0,100))]:[])),
        ...(first?[div({fontSize:17,color:'#180e0e',background:color,padding:'7px 11px',borderRadius:7,fontWeight:700,letterSpacing:0.5},'UP FIRST')]:[])));
    }
  }
  if(total>shown)lines.push(div({marginTop:16},'+'+(total-shown)+' more in Tasks'));
  lines.push(div({...between,marginTop:34,fontSize:23,color:'#abb3c1'},groups.P1.length+' left today',div({color:'#67dbb0'},done+' done today')));
  const svg=await satori(div({width:840,alignItems:'flex-start',flexDirection:'column',background:'#0c0c0e',color:'#f3f5fa',fontFamily:'Inter',padding:'38px 44px'},...lines),{width:840,fonts});
  return new Resvg(svg).render().asPng();
}
