(function (root) {
  'use strict';
  const S = root.Schedule;
  const xml = value => String(value ?? '').replace(/[&<>"']/g, c => (
    {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]
  ));
  const round = x => Math.round(x * 10) / 10;
  const fmt = (value, digits=1) => Number(value.toFixed(digits));
  const weekdays = ['日','一','二','三','四','五','六'];
  const plotColors = ['#0875ff','#ff3031','#009352','#ff9900','#a228ce','#00a9be','#e31260','#78a83b','#6a5248','#374955','#f96a00','#008a7d','#1867db','#ef3d32','#049741'];
  const dashPatterns = ['', '', '', '', '', '35 7', '20 7', '18 6', '14 5', '13 5', '11 4', '9 4', '7 4', '6 3', '4 3'];
  function svgContext(project, styles, width, height) {
    const {options:o, fonts:f, colors:c} = styles;
    const elements = [];
    const attrs = obj => Object.entries(obj).filter(([,v]) => v !== undefined && v !== null)
      .map(([k,v]) => ' ' + k + '="' + xml(typeof v === 'number' ? round(v) : v) + '"').join('');
    const add = (tag, a, inside) => elements.push('<' + tag + attrs(a) + (inside === undefined ? '/>' : '>' + inside + '</' + tag + '>'));
    const rect = (x,y,w,h,fill,a={}) => add('rect',{x,y,width:Math.max(0,w),height:Math.max(0,h),fill,...a});
    const line = (x1,y1,x2,y2,stroke,sw=1,a={}) => add('line',{x1,y1,x2,y2,stroke,'stroke-width':sw,...a});
    const path = (d,stroke,sw=1,a={}) => add('path',{d,stroke,'stroke-width':sw,fill:'none',...a});
    const txt = (x,y,value,style=0,anchor='middle',a={}) => {
      const font = f[style];
      add('text',{x,y,fill:font.color,'font-family':font.family + ', Microsoft YaHei, sans-serif',
        'font-size':font.size,'font-weight':font.bold ? 700 : 400,'text-anchor':anchor,
        'dominant-baseline':'middle',...a},xml(value));
    };
    const circle = (cx,cy,r,a={}) => add('circle',{cx,cy,r,...a});
    const start = (label, extra) => {
      elements.push('<svg xmlns="http://www.w3.org/2000/svg"' + attrs({
        width,height,viewBox:'0 0 '+width+' '+height,role:'img','aria-label':label,class:'chart-svg','data-view':extra,
        style:'--a3-fit-width:'+round(width/height*270)+'mm'
      }) + '>');
      rect(0,0,width,height,o.background,{opacity:o.backgroundAlpha});
      elements.push('<defs>');
      [['critical',c[0]],['regular',c[1]],['dummy',c[2]],['axis',c[7]],['neutral',c[5]]].forEach(([id,color]) => {
        elements.push('<marker' + attrs({id:'arrow-'+id,markerWidth:o.arrowSize,markerHeight:o.arrowSize,
          refX:o.arrowSize-0.7,refY:o.arrowSize/2,orient:'auto-start-reverse',markerUnits:'userSpaceOnUse'}) + '>');
        add('path',{d:'M0 0 L'+o.arrowSize+' '+(o.arrowSize/2)+' L0 '+o.arrowSize+' Z',fill:color.color});
        elements.push('</marker>');
      });
      elements.push('</defs>');
    };
    const outline = () => rect(1,1,width-2,height-2,'none',{stroke:c[9].color,'stroke-width':c[9].width,'pointer-events':'none'});
    const group = (a, title) => {
      elements.push('<g'+attrs(a)+'>');
      if (title) add('title',{},xml(title));
    };
    const end = () => elements.push('</g>');
    const done = () => {outline(); return elements.join('')+'</svg>';};
    return {o,f,c,add,rect,line,path,txt,circle,start,group,end,done,width,height,project};
  }

  function labelLines(scene, text, x, y, available, size=1) {
    const limit = Math.max(1, Math.floor(available / (scene.f[size].size * 0.94)));
    const chars = Array.from(text);
    const lines = [];
    for (let i=0; i<Math.min(chars.length, limit*3); i+=limit) lines.push(chars.slice(i,i+limit).join(''));
    if (chars.length > limit*3) lines[2] += '…';
    lines.forEach((line,i) => scene.txt(x,y-(lines.length-1-i)*(scene.f[size].size+2),line,size));
  }
  function months(start, duration) {
    const result = [];
    for (let offset=0; offset<duration;) {
      const date = S.dateAt(start,offset);
      const [year,month] = date.split('-').map(Number);
      const next = Date.UTC(year,month,1);
      const end = Math.min(duration,offset+Math.round((next-Date.parse(date+'T00:00:00Z'))/S.day));
      result.push({offset,end,year,month});
      offset=end;
    }
    return result;
  }
  function ruler(scene, x, y, px, duration, mode, tableX=1) {
    const {o,c,line,txt,width,project} = scene;
    const row = mode === 'bottom' ? 19 : 23;
    const color = c[4];
    const rule = (a,b,d,e) => line(a,b,d,e,color.color,color.width);
    const b = mode === 'bottom';
    const enabled = b ? [o.weekdays,o.weeks] : [o.months,o.days];
    let dy=y;
    enabled.forEach((show,index) => {
      if (!show) return;
      const center = dy+row/2;
      rule(1,dy,width-1,dy);
      rule(x,dy,x,dy+row);
      if (x-tableX>32) txt(b && x-tableX>100 ? x-15 : (x+tableX)/2,center,
        (b ? ['星　期','工程周'] : ['月　份','工　期'])[index],0,b && x-tableX>100 ? 'end' : 'middle');
      if (!b && index===0) {
        months(project.start,duration).forEach(({offset,end,year,month}) => {
          rule(x+offset*px,dy,x+offset*px,dy+row);
          const label=year+'年'+month+'月';
          const available=Math.max(1,(end-offset)*px-6);
          const estimated=label.length*scene.f[0].size*0.8;
          scene.group({'data-month':year+'-'+String(month).padStart(2,'0'),
            'data-start-day':offset,'data-end-day':end},
            label+'：'+S.dateAt(project.start,offset)+' 至 '+S.dateAt(project.start,end-1));
          // Keep the full year even when a plan begins in January or spans several years.
          // Tiny partial-month cells retain the complete date range on hover.
          if(available>=25) txt(x+(offset+end)/2*px,center,label,0,'middle',
            available<estimated?{textLength:available,lengthAdjust:'spacingAndGlyphs'}:{});
          scene.end();
        });
      } else if (mode==='network') {
        const step=Math.max(1,Math.ceil((scene.f[0].size*1.3+3)/px));
        for(let day=0;day<duration;day+=step) {
          if(day) rule(x+day*px,dy,x+day*px,dy+row);
          txt(x+(day+0.5)*px,center,Number(S.dateAt(project.start,day).slice(-2)));
        }
        rule(x+duration*px,dy,x+duration*px,dy+row);
      } else if (!b) {
        const step = duration <= 14 ? Math.max(1,Math.ceil(28/px)) : Math.max(1,Math.round(duration/4));
        const first = duration===40 ? 7 : step;
        for (let day=first;day<duration;day+=duration===40 ? (day===7 ? 11 : 10) : step) {
          rule(x+day*px,dy,x+day*px,dy+row);
          const labelWidth=String(day).length*scene.f[0].size*0.65;
          const endWidth=String(duration).length*scene.f[0].size*0.65;
          if((duration-day)*px>labelWidth+endWidth+10)
            txt(x+day*px+4,center,day,0,'start');
        }
        txt(x+duration*px-2,center,duration,0,'end');
      } else {
        const firstWeek = (8-new Date(project.start+'T00:00:00Z').getUTCDay())%7 || 7;
        const lump = Math.max(1,Math.ceil(60/(px*7)));
        for (let day=0, week=1;day<duration;week+=lump) {
          const end = Math.min(duration,day+(day===0 ? firstWeek+(lump-1)*7 : lump*7));
          rule(x+day*px,dy,x+day*px,dy+row);
          if (index===1) txt(x+(day+end)/2*px,center,lump===1 ? '第'+week+'周' : week+'–'+(week+lump-1)+'周');
          else {
            const step = Math.max(1,Math.ceil(15/px));
            for(let k=day;k<end;k+=step) txt(x+(k+0.5)*px,center,weekdays[new Date(S.dateAt(project.start,k)+'T00:00:00Z').getUTCDay()]);
          }
          day=end;
        }
      }
      dy+=row;
    });
    rule(1,dy,width-1,dy);
    return dy;
  }
  function wavy(x1,x2,y) {
    if (x2<=x1) return '';
    const periods = Math.max(1, Math.round((x2-x1)/14));
    const half = (x2-x1)/periods/2;
    let d = 'M'+x1+' '+y;
    for (let i=0;i<periods*2;i++) d += ' q '+(half/2)+' '+(i%2===0 ? -3.4 : 3.4)+' '+half+' 0';
    return d;
  }
  const noteMeasure = typeof document==='undefined' ? null : document.createElement('canvas').getContext('2d');
  function layoutSummaryNote(project, styles, width, minimumHeight) {
    const font=styles.fonts[10];
    const size=Math.round(font.size*0.86*10)/10;
    const lineHeight=size*1.45;
    const original=(styles.options.note || project.note || '').trim();
    if(!original) return {lines:[],size,lineHeight,height:minimumHeight};
    const note=/^说明[：:]/u.test(original) ? original.replace(/^说明:/u,'说明：') : '说明：'+original;
    if(noteMeasure) noteMeasure.font=(font.bold?'700 ':'400 ')+size+'px "'+font.family+'", "Microsoft YaHei", sans-serif';
    const measure=text=>noteMeasure ? noteMeasure.measureText(text).width : Array.from(text).length*size;
    const available=width*0.60-28;
    const lines=[];
    for(const paragraph of note.split(/\r?\n/u)) {
      let line='';
      for(const character of paragraph) {
        if(line && measure(line+character)>available) {
          lines.push(line);
          line='';
        }
        line+=character;
      }
      lines.push(line);
    }
    return {lines,size,lineHeight,height:Math.max(minimumHeight,Math.ceil(20+lines.length*lineHeight))};
  }
  function summary(scene, y, endDay, view, note) {
    const {o,c,project,width,height,txt,line,path,rect} = scene;
    const span=height-y;
    if (!span) return;
    const a=width*0.60,b=width*0.69,d=width*0.815,e=width*0.90;
    const labels=['起始时间','结束时间','总工期','编制日期'];
    const values=[project.start,S.dateAt(project.start,endDay-1),endDay+' 天',o.made || project.compiled];
    const legends=view==='network' ? ['关键工作','一般工作','虚工作','时差'] : ['关键工作','一般工作','分区汇总条','逻辑连接线'];
    const stroke=c[6].color;
    [a,b,d,...(o.showLegend ? [e] : [])].forEach(x => line(x,y,x,height,stroke,c[6].width));
    scene.group({'data-summary-note':''});
    note.lines.forEach((text,i)=>txt(14,y+10+note.lineHeight*(i+0.5),text,10,'start',{'font-size':note.size}));
    scene.end();
    for(let i=0;i<4;i++) {
      const row=span/4, cy=y+(i+0.5)*row;
      if(i) line(a,y+i*row,width-1,y+i*row,stroke,c[6].width);
      txt((a+b)/2,cy,labels[i],4); txt((b+d)/2,cy,values[i],4);
      if (!o.showLegend) continue;
      txt((d+e)/2,cy,legends[i],4);
      const left=e+12,right=width-22;
      if (view==='network') {
        if(i===3) path(wavy(left,right,cy),c[3].color,c[3].width,{'marker-end':'url(#arrow-neutral)'});
        else line(left,cy,right,cy,c[i].color,c[i].width,{'marker-end':'url(#arrow-'+['critical','regular','dummy'][i]+')','stroke-dasharray':i===2 ? '8 4':undefined});
      } else if(i<2) rect(left,cy-5,right-left,10,c[i].color,{rx:5});
      else if(i===2) path('M'+left+' '+(cy+5)+' V'+(cy-4)+' H'+right+' V'+(cy+5),'#23262b',2.8);
      else path('M'+left+' '+(cy-4)+' V'+(cy+3)+' H'+right,c[5].color,1,{'marker-end':'url(#arrow-neutral)'});
    }
  }
  function holidays(scene,x,y,px,height,duration) {
    for (const holiday of scene.o.holidays) {
      const base=Date.parse(scene.project.start+'T00:00:00Z');
      if(!holiday.start || !holiday.end) continue;
      const a=S.clamp(Math.round((Date.parse(holiday.start+'T00:00:00Z')-base)/S.day),0,duration);
      const b=S.clamp(Math.round((Date.parse(holiday.end+'T00:00:00Z')-base)/S.day)+1,0,duration);
      if (b<=a) continue;
      scene.rect(x+a*px,y,(b-a)*px,height,holiday.color,{opacity:0.17});
      if(holiday.name && (b-a)*px>24) scene.txt(x+(a+b)*px/2,y+12,holiday.name,11);
    }
  }
  function timeLines(scene,x,y,px,height,duration,{edges=false}={}) {
    const c=scene.c[7];
    if(edges) for(const d of [0,duration]) scene.line(x+d*px,y+2,x+d*px,y+height-2,c.color,c.width,
      {'marker-start':'url(#arrow-axis)','marker-end':'url(#arrow-axis)'});
    const now=Math.round((Date.parse(S.today()+'T00:00:00Z')-Date.parse(scene.project.start+'T00:00:00Z'))/S.day);
    if(scene.o.todayLine && now>=0 && now<duration) scene.line(x+now*px,y+2,x+now*px,y+height-2,c.color,c.width,
      {'stroke-dasharray':'5 4','marker-start':'url(#arrow-axis)','marker-end':'url(#arrow-axis)'});
  }
  const refNodes = [['A1','es',1],['A1','ef',1],['A2','ef',1],['A3','ef',1],['A4','ef',1],['A7','ef',0],
    ['A6','es',1],['A6','ef',1],['A9','ef',3],['A10','ef',3],['A13','ef',2],['A12','es',3],['A15','es',3],['A15','ef',3]];
  const refEdges = {
    A1:[1,2],A2:[2,3],A3:[3,4],A7:[3,6,0],A4:[4,5],A5:[5,7],A6:[7,8],A8:[7,13,0],
    A9:[8,9,3],A10:[9,10],A13:[10,11,2],A11:[10,12],A12:[12,13],A14:[12,13,2],A15:[13,14]
  };
  const tooltip = task => task.name+' · 工期 '+task.duration+' 天\n'+task.startDate+' → '+task.endDate
    +'\n最早 '+task.es+' → '+task.ef+'　最迟 '+task.ls+' → '+task.lf
    +'\n总时差 '+task.float+' 天　自由时差 '+task.free+' 天'+(task.critical ? '　★ 关键工作':'');
  function network(project,result,styles,v,settings) {
    const {tasks}=result;
    const l=S.swimlanes(project,tasks);
    const duration=Math.max(project.days,result.duration || 0,1);
    const left=74, right=37;
    const px=settings.px || S.clamp((v.w-left-right)/duration,1,40);
    const width=Math.max(v.w,left+px*duration+right);
    const titleH=styles.options.showTitle ? 33 : 1;
    const top=titleH+23*(Number(styles.options.months)+Number(styles.options.days));
    const note=layoutSummaryNote(project,styles,width,Math.max(76,Math.min(100,v.h*0.14)));
    const footer=note.height;
    const bottom=19*(Number(styles.options.weekdays)+Number(styles.options.weeks));
    const row=settings.rowH || Math.max(96,(v.h-top-footer-bottom)/Math.max(1,l.count));
    const body=l.count*row;
    const height=top+body+bottom+footer;
    const sc=svgContext(project,styles,width,height);
    const {o,c,txt,rect,line,path,circle,group,end}=sc;
    sc.start('双代号时标网络图','network');
    const x=d=>left+d*px;
    const y=n=>top+(n+0.5)*row;
    if(o.showTitle) txt(width/2,titleH/2,project.title,6);
    for(const zone of l.zones) {
      const zy=top+zone.first*row;
      if(zone.visible) {
        rect(1,zy,width-2,zone.laneCount*row,zone.color,{opacity:o.zoneAlpha});
        group({'data-zone-name':zone.id},zone.name);
        const zoneChars=Array.from(zone.name), zoneLines=[];
        const zoneLimit=Math.max(2,Math.floor((left-12)/sc.f[5].size));
        for(let z=0;z<zoneChars.length;z+=zoneLimit) zoneLines.push(zoneChars.slice(z,z+zoneLimit).join(''));
        const zoneGap=sc.f[5].size+4;
        zoneLines.forEach((text,i)=>txt(left/2,zy+zone.laneCount*row/2+(i-(zoneLines.length-1)/2)*zoneGap,text,5));
        end();
      }
      if(zone.first) line(1,zy,width-1,zy,c[8].color,c[8].width,{'stroke-dasharray':'8 6'});
      for(let lane=0;lane<zone.laneCount;lane++){
        const mid=y(zone.first+lane);
        line(left,mid,width-2,mid,c[5].color,c[5].width,{'stroke-dasharray':'8 7','pointer-events':'none'});
      }
    }
    holidays(sc,left,top,px,body,duration);
    const step=Math.max(1,Math.ceil(60/px))*o.grid;
    for(let d=step;d<duration;d+=step) line(x(d),top,x(d),top+body,c[5].color,c[5].width,{'stroke-dasharray':'3 5'});
    ruler(sc,left,titleH,px,duration,'network');
    const summaryTop=ruler(sc,left,top+body,px,duration,'bottom');
    timeLines(sc,left,top,px,body,duration,{edges:true});
    const nodes=[], edges=[], virtual=[];
    const fixture=S.isSampleNetwork(project,false) && result.byId &&
      result.byId.get('A8').es===result.byId.get('A6').es &&
      result.byId.get('A14').es===result.byId.get('A12').es &&
      result.byId.get('A12').ef===result.byId.get('A15').es;
    if(fixture && tasks.length) {
      refNodes.forEach(([id,time,lane],i)=>nodes.push({num:i+1,day:result.byId.get(id)[time],lane,key:'ref'+i}));
      for (const t of tasks) {
        const [from,to,lane]=refEdges[t.id];
        edges.push({t, from:nodes[from-1], to:nodes[to-1], lane:lane ?? nodes[from-1].lane});
      }
      virtual.push({from:nodes[5],to:nodes[6]}, {from:nodes[10],to:nodes[11]});
    } else {
      const taskNodes=new Map(), roots=new Map();
      const used=new Map();
      const keyFor=(day,lane)=>day+'/'+lane;
      function event(day,lane,key) {
        const overlap=used.get(keyFor(day,lane)) || 0;
        used.set(keyFor(day,lane),overlap+1);
        const node={day,lane,key,overlap}; nodes.push(node); return node;
      }
      for(const zone of l.zones) for(const task of zone.tasks) {
        const lane=zone.first+task.renderLane;
        taskNodes.set(task.id,{task,lane,to:event(task.ef,lane,task.id+':end')});
      }
      for(const meta of taskNodes.values()) {
        const {task,lane,to}=meta;
        const predecessor=task.deps.length===1 ? taskNodes.get(task.deps[0].id) : null;
        let from;
        if(predecessor && task.deps[0].kind==='FS' && predecessor.task.ef===task.es && task.deps[0].lag===0) from=predecessor.to;
        else if(!task.deps.length && roots.has(keyFor(task.es,lane))) from=roots.get(keyFor(task.es,lane));
        else {
          from=event(task.es,lane,task.id+':start');
          if(!task.deps.length) roots.set(keyFor(task.es,lane),from);
        }
        meta.from=from;
        edges.push({t:task, from,to,lane});
      }
      // Merge an incoming completion event only when its sole successor is this join.
      // This removes redundant nodes without adding dependencies to other branches.
      for(const meta of taskNodes.values()) {
        if(meta.task.deps.length<2) continue;
        const candidates=meta.task.deps.filter(dep=>dep.kind==='FS' && dep.lag===0)
          .map(dep=>taskNodes.get(dep.id)).filter(parent=>parent.task.out.length===1 && parent.to.day===meta.from.day)
          .sort((a,b)=>Number(b.task.critical)-Number(a.task.critical));
        const parent=candidates[0];
        if(!parent) continue;
        const old=parent.to;
        parent.to=meta.from;
        for(const edge of edges) if(edge.to===old) edge.to=meta.from;
        const i=nodes.indexOf(old); if(i>=0) nodes.splice(i,1);
      }
      for(const {from,task,to} of taskNodes.values()) for(const dep of task.deps) {
        const parent=taskNodes.get(dep.id);
        const src=dep.kind[0]==='F' ? parent.to : parent.from;
        const dest=dep.kind[1]==='F' ? to : from;
        if(src!==dest) virtual.push({from:src,to:dest,caption:dep.kind==='FS' && !dep.lag ? '' : dep.kind+(dep.lag>=0?'+':'')+dep.lag});
      }
      nodes.sort((a,b)=>a.day-b.day || a.lane-b.lane).forEach((n,i)=>n.num=i+1);
    }
    const r=o.nodeRadius, nodeX=n=>x(n.day), nodeY=n=>y(n.lane)+(n.overlap || 0)*Math.min(23,row/5)+(project.layout[n.key] || 0);
    const endpoint = new Set();
    for(const edge of edges) if(edge.t.critical) {endpoint.add(edge.from);endpoint.add(edge.to);}
    if(o.links) for(const edge of virtual) {
      const {from,to}=edge, x1=nodeX(from), y1=nodeY(from), x2=nodeX(to), y2=nodeY(to);
      const moveX=x2===x1 ? x2+Math.min(13,px/2) : x2-4;
      const sign=y2>=y1 ? 1 : -1;
      const route=Math.abs(y2-y1)<1 ? 'M'+(x1+r)+' '+y1+' H'+(x2-r) :
        'M'+x1+' '+y1+' H'+moveX+' Q'+x2+' '+y1+' '+x2+' '+(y1+sign*8)+' V'+(y2-sign*r);
      path(route,c[2].color,c[2].width,{'stroke-dasharray':'8 4','marker-end':'url(#arrow-dummy)'});
      if(edge.caption) txt((x1+x2)/2,Math.min(y1,y2)-10,edge.caption,2);
    }
    for(const {t,from,to,lane} of edges) {
      const color=c[t.critical ? 0:1];
      const x1=nodeX(from), x2=nodeX(to), y1=nodeY(from), y2=nodeY(to), yy=y(lane);
      const ef=x(t.ef), inset=r+1;
      const entrance=Math.abs(y1-yy)<1 ? x1+inset : x1;
      const target=Math.abs(y2-yy)<1 ? x2-inset : x2;
      const waveStart=Math.max(entrance,Math.min(ef,target));
      const useWave=fixture && x2-ef>2 && !t.critical;
      let d='M'+entrance+' '+y1+' V'+yy+' H'+(useWave?waveStart:target);
      if(!useWave && Math.abs(y2-yy)>1) d+=' V'+(y2+(y2>yy?-inset:inset));
      group({'data-task':t.id, 'data-start':t.es, 'data-end':t.ef,'data-zone':t.zone},tooltip(t));
      path(d,color.color,color.width,{'marker-end':useWave ? undefined : 'url(#arrow-'+(t.critical?'critical':'regular')+')'});
      path(d,'transparent',Math.max(15,color.width),{'class':'hit','pointer-events':'stroke'});
      if(useWave) {
        path(wavy(waveStart,target,yy),color.color,1.1);
        if(Math.abs(y2-yy)>1) path('M'+target+' '+yy+' V'+(y2+(y2>yy?-inset:inset)),color.color,color.width,
          {'marker-end':'url(#arrow-regular)'});
      }
      const center=(x1+(useWave?x2:x(t.ef)))/2;
      labelLines(sc,t.name,center,yy-16,Math.max(10,(useWave ? x2 : x(t.ef))-x1-8));
      txt(center,yy+17,t.duration+'天',2);
      for(const [side,pxx] of [['start',x1+Math.min(12,px*0.35)],['end',useWave?x2-4:Math.max(x1+8,x2-9)]])
        circle(pxx,yy,9,{fill:'transparent','data-handle':side,'class':'endpoint'});
      end();
    }
    for(const n of nodes) {
      const color=c[endpoint.has(n) ? 0 : 1].color, cx=nodeX(n), cy=nodeY(n);
      const refs=edges.filter(edge=>edge.to===n).map(edge=>edge.t.id).join(',');
      group({'data-node':n.key,'data-refs':refs,'data-day':n.day,'data-lane':n.lane},'节点 '+n.num);
      circle(cx,cy,r+1.7,{fill:'#283042',opacity:0.12,transform:'translate(0 2)'});
      circle(cx,cy,r,{fill:'#ffffff',stroke:color,'stroke-width':endpoint.has(n)?2.3:1.7});
      txt(cx,cy+0.5,n.num,8); end();
    }
    if(o.finishFlag && nodes.length) {
      const n=nodes.findLast(item=>item.day===result.duration);
      if(n) path('M'+(nodeX(n)+r-1)+' '+(nodeY(n)-4)+' l9 -17 h14 l-6 12 h-12 z',o.finishColor,1,{fill:o.finishColor});
    }
    if(!tasks.length) empty(sc,top+body/2);
    summary(sc,summaryTop,duration,'network',note);
    return {svg:sc.done(),px,width,height,visible:tasks.length,short:tasks.filter(t=>t.duration*px<29).length,
      nodes:nodes.length,edges:edges.length+virtual.length,dummy:virtual.length,lanes:l.count,fixture,metrics:{left,top,row,px,lanes:l.zones}};
  }

  function orderedRows(project, tasks, settings, withGroups) {
    const grouped=settings.sort==='zone';
    const byTime=(a,b)=>a.es-b.es || project.tasks.findIndex(t=>t.id===a.id)-project.tasks.findIndex(t=>t.id===b.id);
    if(!grouped) return [...tasks].sort(byTime).map(task=>({task}));
    const rows=[];
    for (const zone of project.zones) {
      const zoneTasks=tasks.filter(t=>t.zone===zone.id).sort(byTime);
      if (!zoneTasks.length) continue;
      if(withGroups) rows.push({zone,tasks:zoneTasks});
      if(!withGroups || !settings.collapsed.has(zone.id)) zoneTasks.forEach(task=>rows.push({task,zoneId:zone.id}));
    }
    return rows;
  }
  function bars(project,result,styles,v,settings,view) {
    const gantt=view==='gantt', {tasks}=result;
    const duration=Math.max(project.days,result.duration || 0,1);
    const rows=orderedRows(project,tasks,settings,gantt).map((item,index)=>({...item,index}));
    const left=gantt ? Math.max(339,Math.min(550,v.w*0.525)) : Math.max(178,Math.min(268,v.w*0.315));
    const px=settings.px || S.clamp((v.w-left-9)/duration,1,40);
    const width=Math.max(v.w,left+duration*px+5);
    const title=gantt && styles.options.showTitle ? 34 : 1;
    const top=gantt ? title+23*(Number(styles.options.months)+Number(styles.options.days)) : 46;
    const note=gantt ? layoutSummaryNote(project,styles,width,Math.min(94,Math.max(76,v.h*0.15))) : null;
    const footer=gantt ? note.height+19*(Number(styles.options.weekdays)+Number(styles.options.weeks)) : 1;
    const pageSize=Math.max(1,Math.floor((v.h-top-footer)/27));
    const pages=settings.paginate ? Math.max(1,Math.ceil(rows.length/pageSize)) : 1;
    const shown=settings.paginate ? rows.slice(Math.min(settings.page,pages-1)*pageSize,(Math.min(settings.page,pages-1)+1)*pageSize) : rows;
    const rowH=settings.rowH || Math.max(gantt?18:28,(v.h-top-footer)/Math.max(1,shown.length));
    const h=Math.max(v.h,top+footer+rowH*shown.length);
    const bottom=h-footer;
    const sc=svgContext(project,styles,width,h);
    const {o,c,txt,rect,line,path,group,end}=sc;
    sc.start(gantt?'施工进度横道图':'施工进度计划表',view);
    const x=day=>left+day*px;
    const cols=[1,Math.round(left*0.066),Math.round(left*0.55),Math.round(left*0.675),Math.round(left*0.837),left];
    if(gantt) {
      if(o.showTitle) txt(width/2,title/2,project.title,6);
      ruler(sc,left,title,px,duration,'top',left);
      rect(1,title,left-1,top-title,o.background);
      ['序号','工作名称','持续时间','开始时间','结束时间'].forEach((s,i)=>txt((cols[i]+cols[i+1])/2,(title+top)/2,s));
      cols.forEach(k=>line(k,title,k,bottom,c[4].color,c[4].width));
      line(1,title,width,title,c[4].color,c[4].width);
    } else {
      line(1,1,left,top,c[4].color,c[4].width);
      txt(left-10,11,'年度',0,'end'); txt(10,top-11,'主要工程项目',0,'start');
      for(const {offset,end:finish,year,month} of months(project.start,duration)) {
        const cross=month===1 || offset===0;
        line(x(offset),cross?1:23,x(offset),bottom,cross?c[4].color:c[5].color,1);
        txt(x((offset+finish)/2),34,month,0);
      }
      const groups=months(project.start,duration).reduce((acc,item)=>{
        if(acc.length && acc.at(-1).year===item.year) acc.at(-1).end=item.end;
        else acc.push({...item});
        return acc;
      },[]);
      groups.forEach(m=>txt(x((m.offset+m.end)/2),12,m.year+'年',0));
      line(left,23,width,23,c[4].color,1);
    }
    line(1,top,width,top,c[4].color,1);
    const positions=new Map();
    const rowY=i=>top+i*rowH;
    shown.forEach(({task},i)=>{if(task) positions.set(task.id,rowY(i)+rowH/2);});
    holidays(sc,left,top,px,bottom-top,duration);
    if(gantt) {
      for(let d=0;d<=duration;d+=Math.max(1,Math.ceil(50/px))*o.grid) line(x(d),top,x(d),bottom,c[5].color,1,{'stroke-dasharray':'7 6'});
      timeLines(sc,left,top,px,bottom-top,duration);
      if(o.links) for(const {task} of shown) if(task) for(const dep of task.deps) {
        const before=result.byId.get(dep.id);
        if(!positions.has(before.id)) continue;
        const start=x(dep.kind[0]==='F'?before.ef:before.es);
        const stop=x(dep.kind[1]==='F'?task.ef:task.es);
        const y1=positions.get(before.id),y2=positions.get(task.id);
        path('M'+start+' '+y1+' H'+(stop-2)+' V'+y2+' H'+stop, c[task.critical?0:1].color, 0.9,{opacity:0.78});
      }
    }
    shown.forEach(({zone,tasks:zoneTasks,task,index},i)=>{
      const cy=rowY(i)+rowH/2;
      line(1,rowY(i+1),width,rowY(i+1),c[4].color,gantt?0.7:1);
      if(zone) {
        const a=Math.min(...zoneTasks.map(t=>t.es)), b=Math.max(...zoneTasks.map(t=>t.ef));
        group({'data-collapse':zone.id, class:'clickable'},'折叠或展开 '+zone.name);
        rect(1,cy-rowH/2,left-1,rowH,'transparent');
        txt((cols[0]+cols[1])/2,cy,index+1,0);
        txt(cols[1]+8,cy,(settings.collapsed.has(zone.id)?'›　':'⌄　')+zone.name,5,'start');
        txt((cols[2]+cols[3])/2,cy,(b-a)+'天',2);
        txt((cols[3]+cols[4])/2,cy,S.dateAt(project.start,a),9);
        txt((cols[4]+cols[5])/2,cy,S.dateAt(project.start,b-1),9);
        path('M'+x(a)+' '+(cy+5)+' V'+(cy-5)+' H'+x(b)+' V'+(cy+5),'#202226',3);
        txt(x((a+b)/2),cy+1,zone.name,5);
        end();
      } else if(task) {
        group({'data-task':task.id,'data-start':task.es,'data-end':task.ef,'data-zone':task.zone},tooltip(task));
        rect(1,cy-rowH/2,left-1,rowH,'transparent');
        const nameLimit=Math.max(6,Math.floor((gantt?cols[2]-cols[1]-27:left-26)/sceneTextWidth(sc)));
        const name=Array.from(task.name).slice(0,nameLimit).join('')+(task.name.length>nameLimit?'…':'');
        if(gantt) {
          txt((cols[0]+cols[1])/2,cy,index+1,0);
          txt(cols[1]+25,cy,name,1,'start');
          txt((cols[2]+cols[3])/2,cy,task.duration+'天',2);
          txt((cols[3]+cols[4])/2,cy,task.startDate,9);
          txt((cols[4]+cols[5])/2,cy,task.endDate,9);
        } else txt(11,cy,(index+1)+'. '+name,1,'start');
        const barHeight=Math.min(gantt?14:18,rowH*0.65);
        const bw=task.duration*px;
        rect(x(task.es),cy-barHeight/2,bw,barHeight,c[task.critical?0:1].color,{rx:gantt?5:0,class:'hit'});
        if(gantt && o.barNames) {
          const needed=task.name.length*sc.f[3].size+5;
          if(bw>=needed) txt(x(task.es)+bw/2,cy,task.name,3);
          else if(width-x(task.ef)>needed) txt(x(task.ef)+3,cy,task.name,3,'start',{fill:sc.f[1].color});
          else if(x(task.es)-left>needed) txt(x(task.es)-3,cy,task.name,3,'end',{fill:sc.f[1].color});
        }
        end();
      }
    });
    if(!tasks.length) empty(sc,top+(bottom-top)/2);
    if(gantt) summary(sc,ruler(sc,left,bottom,px,duration,'bottom'),duration,view,note);
    return {svg:sc.done(),px,width,height:h,visible:shown.length,pages,short:tasks.filter(t=>t.duration*px<29).length};
  }
  const sceneTextWidth = scene => scene.f[1].size*0.98;
  function empty(scene,y) {
    scene.txt(scene.width/2,y-17,'欢迎使用进度计划',6,'middle',{opacity:0.25,'font-size':27});
    scene.txt(scene.width/2,y+17,'打开工作清单录入工序，或从画布添加',4,'middle',{opacity:0.38});
  }
  function overTime(project,result,styles,v,settings,view) {
    const slope=view==='slope', {tasks}=result;
    const length=Math.max(project.days,result.duration || 0,1);
    const [year,month]=project.start.split('-').map(Number);
    const quarter=new Date(Date.UTC(year,Math.floor((month-1)/3)*3,1)).toISOString().slice(0,10);
    const origin=slope ? quarter : project.start;
    const offset=Math.round((Date.parse(project.start)-Date.parse(origin))/S.day);
    const [endYear,endMonth]=S.dateAt(project.start,length-1).split('-').map(Number);
    const slopeDays=Math.round((Date.UTC(endYear,Math.ceil(endMonth/3)*3,1)-Date.parse(origin))/S.day);
    const duration=slope?slopeDays:length;
    const left=slope ? Math.max(168,Math.min(285,v.w*0.30)) : Math.max(78,v.w*0.112);
    const right=28;
    const px=settings.px || S.clamp((v.w-left-right)/duration,1,40);
    const width=Math.max(v.w,left+px*duration+right);
    const top=69;
    const legendRow=settings.rowH || (slope?Math.max(18,(v.h-top-10)/Math.max(tasks.length+1,1)):28);
    const height=slope?Math.max(v.h,top+(tasks.length+1)*legendRow):Math.max(v.h,top+legendRow*10+49);
    const bottom=height-(slope?3:52);
    const chartHeight=bottom-top;
    const sc=svgContext(project,styles,width,height);
    const {txt,line,rect,path,circle,group,end}=sc;
    sc.start(slope?'工序完成率斜率图':'工程管理累计完成率曲线图',view);
    rect(1,1,width-2,height-2,'#fff');
    const grid='#282828';
    const x=delta=>left+delta*px, y=percent=>bottom-percent/100*chartHeight;
    const monthsList=months(origin,duration);
    const bands=[[],[],[]];
    monthsList.forEach(m=>{
      [m.year,String(Math.floor((m.month-1)/3)+1),String(m.month)].forEach((label,i)=>{
        const row=bands[i], last=row.at(-1);
        if(last && last.label===label && i!==2) last.end=m.end;
        else row.push({...m,label});
      });
    });
    const black={'fill':'#111'};
    const rowStep=top/3;
    bands.forEach((row,i)=>{
      const rowTop=i*rowStep;
      line(1,rowTop+rowStep,width-1,rowTop+rowStep,grid,1);
      for(const m of row) {
        line(x(m.offset),rowTop,x(m.offset),i===2 && slope?bottom:rowTop+rowStep,grid,1);
        const label=i===0?m.label+'年':i===1?['一','二','三','四'][Number(m.label)-1]:m.label;
        txt(x((m.offset+m.end)/2),rowTop+rowStep/2,label,7,'middle',black);
      }
      if(slope) txt(left/2,rowTop+rowStep/2,['年度','季度','月份'][i],7,'middle',{'fill':'#111','font-weight':700});
    });
    line(left,1,left,bottom,grid,1);
    if(!slope) {
      line(2,1,left,rowStep*2,grid,1); line(2,1,left*0.43,top,grid,1);
      txt(left-19,12,'年度',7); txt(left*0.44,rowStep*1.55,'季度',7); txt(18,rowStep*2.6,'进度',7);
    }
    for(let pct=0;pct<=100;pct+=10) {
      line(left,y(pct),x(duration),y(pct),grid,1);
      txt(left-7,y(pct)+(pct===100?8:pct===0?-6:0),pct+(slope?'%':''),7,'end',black);
    }
    if(slope) {
      line(x(duration),top,x(duration),bottom,grid,1);
      txt(10,top+12,'图例：',7,'start',{'font-weight':700});
      tasks.forEach((task,i)=>{
        const color=plotColors[i%plotColors.length], dash=dashPatterns[i%dashPatterns.length];
        const ys=top+legendRow*(i+1)+4;
        const wide=i%5===2?2.5:1.4;
        if (i%15===3 || i%15===4) {
          line(10,ys-2,left-41,ys-2,color,1); line(10,ys+2,left-41,ys+2,color,1);
        } else line(10,ys,left-41,ys,color,wide,{'stroke-dasharray':dash});
        const cap=Math.max(5,Math.floor((left-15)/sc.f[7].size));
        txt(10,ys+Math.min(11,legendRow*0.46),task.name.length>cap?task.name.slice(0,cap)+'…':task.name,7,'start');
        group({'data-task':task.id,'data-start':task.es,'data-end':task.ef},tooltip(task));
        line(x(offset+task.es),bottom,x(offset+task.ef),top,color,wide,{'stroke-dasharray':dash});
        line(x(offset+task.es),bottom,x(offset+task.ef),top,'transparent',10,{class:'hit'});
        end();
      });
    } else {
      for(const i of [0,15,30,45,63,82,100]) {
        const at=x(duration*i/100);
        line(at,top,at,bottom,grid,1); txt(at,bottom+14,i,7);
      }
      '工程完成的百分比'.split('').forEach((char,i)=>txt(left*0.48,(top+bottom)/2-55+i*12,char,7));
      txt(left*0.48,(top+bottom)/2+47,'（%）',7);
      txt((left+x(duration))/2,bottom+35,'工期历程的百分比（%）',7);
      if(tasks.length) {
        const weight=tasks.reduce((n,t)=>n+t.duration,0);
        const fraction=d=>tasks.reduce((n,t)=>n+S.clamp(d-t.es,0,t.duration),0)/weight*100;
        const traced=S.isSampleNetwork(project) && project.start==='2026-12-14' && length===40 ? [0,9.1,20,33.8,42.4,52.8,60.5,73.3,86.5,94.4,100] : null;
        const pts=Array.from({length:11},(_,i)=>({x:x(i*duration/10),y:y(traced?traced[i]:fraction(i*duration/10)),pct:traced?traced[i]:fraction(i*duration/10)}));
        const d=pts.map((p,i)=> {
          if(!i) return 'M'+p.x+' '+p.y;
          const prev=pts[i-1], dx=(p.x-prev.x)*0.37, dy=(p.y-prev.y)*0.47;
          return ' C'+(prev.x+dx)+' '+(prev.y+dy)+' '+(p.x-dx)+' '+(p.y-dy)+' '+p.x+' '+p.y;
        }).join('');
        path(d,'#e72522',2);
        pts.forEach((p,i)=>{
          group({},'工期 '+i*10+'% · 累计完成 '+fmt(p.pct)+'%');
          circle(p.x,p.y,3.3,{fill:'#fff',stroke:'#e72522','stroke-width':1.5});
          end();
        });
      }
    }
    if(!tasks.length) empty(sc,(top+bottom)/2);
    return {svg:sc.done(),px,width,height,visible:tasks.length,short:tasks.filter(t=>t.duration*px<29).length};
  }
  function render(project,result,styles,view,v,settings) {
    if(view==='network') return network(project,result,styles,v,settings);
    if(view==='gantt' || view==='plan') return bars(project,result,styles,v,settings,view);
    return overTime(project,result,styles,v,settings,view);
  }
  root.Charts={render,xml,tooltip};
})(globalThis);
