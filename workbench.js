(() => {
  'use strict';
  const S=window.Schedule, {render:draw,xml:e}=window.Charts;
  const $=selector=>document.querySelector(selector);
  const panel=$('#panel'), viewport=$('#viewport'), diagram=$('#diagram');
  const dialog=$('#dialog'), form=$('#dialog-form'), menu=$('#menu');
  const key='schedule-workbench-v1';
  function readStorage() {
    try {return JSON.parse(localStorage.getItem(key)) || {};}
    catch {return {};}
  }
  const stored=readStorage();
  let project=stored.draft || S.sample();
  let library=stored.library || {};
  const pendingProjects=new Map();
  let styles={...S.baseStyles(),...stored.styles};
  const presets=stored.presets || {};
  let view=['network','gantt','slope','curve','plan'].includes(stored.view)?stored.view:'network';
  let panelMode='', settingsTab='font', preset='standard', tool='', selection='', sort='zone';
  let paginate=false,page=0,px=0,rowH=0,result,chart,drag;
  let undo=[],redo=[];
  const collapsed=new Set();
  let toastTimer,resizeToken,dialogSubmit;
  const viewNames={network:'网络图',gantt:'横道图',slope:'斜率图',curve:'曲线图',plan:'计划表'};
  const toolNames={add:'添加工作',edit:'修改工作',remove:'删除工作',move:'换泳道／移节点',link:'调整依赖',lane:'增删空泳道'};

  const icons={
    network:'<circle cx="4" cy="8" r="1.6"/><circle cx="12" cy="8" r="1.6"/><path d="M6 8h4"/>',
    gantt:'<path d="M2 4h9M4 8h10M2 12h7"/>', slope:'<path d="m2 12 4-8h3l5 8"/>',
    curve:'<path d="M2 2v12h12M4 11q4 0 4-4t5-3"/>', plan:'<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M6 3v10M2 6h12M2 9h12"/>',
    settings:'<path d="M1 8q7-9 14 0-7 9-14 0Z"/><circle cx="8" cy="8" r="2"/>',
    new:'<path d="M4 2h5l3 3v9H4zM8 7v5m-2-2.5h4"/>',save:'<path d="M2 2h10l2 2v10H2zM5 2v4h5V2M5 14V9h6v5"/>',
    export:'<path d="M8 2v9m-3-3 3 3 3-3M3 14h10"/>', add:'<path d="M8 3v10M3 8h10"/>',
    edit:'<path d="m2 11 8-8 3 3-8 8H2zM7 14h7"/>', remove:'<path d="M3 4h10M6 4V2h4v2m2 1-1 9H5L4 5m3 1v5m2-5v5"/>',
    move:'<path d="M8 2v12M6 4l2-2 2 2M6 12l2 2 2-2"/>',link:'<path d="M2 8h8M7 5l3 3-3 3M13 3v10"/>',
    lane:'<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 8h12"/>',panel:'<rect x="2" y="2" width="12" height="12" rx="2"/><path d="M6 2v12"/>',
    open:'<path d="M2 13V4h5l2 2h5v7z"/>',sort:'<path d="M2 4h12M2 8h8M2 12h4"/>'
  };
  document.querySelectorAll('button>i').forEach(i=>{i.setAttribute('aria-hidden','true');i.innerHTML='<svg viewBox="0 0 16 16">'+(icons[i.textContent] || '')+'</svg>';});
  const help={
    add:'从工序结束节点拉出紧前工作，从工序线拉出搭接工作，从空白处拉出独立工作。双击工序可插入后续工作。',
    edit:'双击工序可修改名称、工期、前置、分区或类型。',
    remove:'双击要删除的工序。关联前置同步清理，可撤销。',
    move:'上下拖动节点或工序线以调整位置。',
    link:'拖动工序起端接到前置节点，或将末端接到后继工序。',
    lane:'双击泳道增加空层，按住 Shift 双击移除空层。'
  };
  function toast(message) {
    const t=$('#toast'); t.textContent=message; t.hidden=false;
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true;},3300);
  }
  function store(showError=false) {
    try {
      const latest={...readStorage().library,...Object.fromEntries(pendingProjects)};
      localStorage.setItem(key,JSON.stringify({draft:project,library:latest,styles,presets,view}));
      library=latest;
      pendingProjects.clear();
      return true;
    }
    catch {if(showError) toast('浏览器本地存储不可用，请下载项目 JSON 备份');return false;}
  }
  function edit(mutator, keepPanel=false) {
    const before=S.copy(project);
    mutator(project);
    if(JSON.stringify(before)===JSON.stringify(project)) return;
    undo.push(before);
    if(undo.length>20) undo.shift();
    redo=[];
    update(keepPanel);
    store();
  }
  function history(back) {
    const from=back?undo:redo,to=back?redo:undo;
    if(!from.length) return toast(back?'没有可撤销的更改':'没有可恢复的更改');
    to.push(S.copy(project));project=from.pop();selection='';
    update();store();toast(back?'已撤销':'已重做');
  }
  function switchProject(next) {
    project=S.copy(next);undo=[];redo=[];selection='';view='network';tool='';page=0;px=0;rowH=0;
    collapsed.clear();update();store();
  }
  const chip=(label,tone='')=>'<span class="chip '+tone+'">'+e(label)+'</span>';
  const minW=()=>view==='network'?320:view==='gantt'?440:350;
  function update(keepPanel=false) {
    const active=document.activeElement;
    [['project-title',project.title],['project-date',project.start],['project-days',project.days]].forEach(([id,v])=>{
      const node=$('#'+id); if(node!==active) node.value=v;
    });
    document.querySelectorAll('[data-view],[data-tool]').forEach(btn=>{
      const flag=btn.dataset.view===view || btn.dataset.tool===tool;
      btn.classList.toggle('active',flag);btn.setAttribute('aria-pressed',String(flag));
      if(btn.dataset.tool) btn.title=help[btn.dataset.tool];
    });
    for(const mode of ['list','zones','settings']) document.querySelector('[data-action='+mode+']').classList.toggle('active',panelMode===mode);
    panel.hidden=!panelMode;
    if(!keepPanel) renderPanel();
    result=S.solve(project);
    chart=draw(project,result,styles,view,{w:Math.max(minW(),viewport.clientWidth-1),h:Math.max(340,viewport.clientHeight-1)},
      {px,rowH,sort,collapsed,paginate,page});
    if(result.errors.length) diagram.innerHTML='<p class="chart-error">'+e('无法生成图表：'+result.errors[0])+'</p>'+chart.svg;
    else diagram.innerHTML=chart.svg;
    viewport.dataset.toolMode=tool;
    $('#height-range').value=rowH;
    $('#height-value').value=rowH;
    $('#width-range').value=chart.px;
    $('#width-value').value=chart.px.toFixed(1);
    $('#sort-button').hidden=!['gantt','plan'].includes(view);
    $('#sort-button').classList.toggle('active',sort==='zone');
    $('#sort-button').innerHTML='<i aria-hidden="true"><svg viewBox="0 0 16 16">'+icons.sort+'</svg></i>'+(sort==='zone'?'按分区':'按时间');
    $('#page-button').hidden=!['gantt','plan'].includes(view);
    $('#page-button').classList.toggle('active',paginate);
    const pageVisible=paginate && ['gantt','plan'].includes(view) && chart.pages>1;
    for(const id of ['previous','next','page-label']) $('#'+id).hidden=!pageVisible;
    if(pageVisible) {
      page=Math.min(page,chart.pages-1);
      $('#page-label').textContent=(page+1)+' / '+chart.pages;
      $('#previous').disabled=page===0;$('#next').disabled=page===chart.pages-1;
    }
    const status=$('#status');
    if(result.errors.length) status.innerHTML=chip(result.errors[0],'red');
    else if(!result.tasks.length) status.innerHTML=chip('空白画布 · 等待录入工序')+chip('总工期 '+project.days+' 天','blue')+chip('分区 '+project.zones.length+' 个');
    else {
      const differs=result.duration!==project.days;
      status.innerHTML=chip('✓ 全部校验通过','green')+
        (chart.short?'<button class="chip" data-action="zoom-short">ⓘ '+chart.short+' 道工序太短 · 点此放大</button>':'')+
        chip('总工期 '+result.duration+' 天','blue')+
        (view==='network'?chip('节点 '+chart.nodes+' 个　箭线 '+chart.edges+' 条　虚工作 '+chart.dummy+' 条　泳道 '+chart.lanes+' 条'):chip(result.tasks.length+' 道工序'))+
        chip(Math.round(chart.width)+' × '+Math.round(chart.height)+' px')+
        chip(differs?'给定工期 '+project.days+' 天':'与给定工期一致',differs?'blue':'');
    }
  }
  const idField=(text,task,field,type='text',more='')=>'<input type="'+type+'" aria-label="'+e(text)+'" value="'+e(task[field])+'" data-field="'+field+'" '+more+'>';
  const select=(options,current,attrs='')=>'<select '+attrs+'>'+options.map(([value,label])=>
    '<option value="'+e(value)+'"'+(value===current?' selected':'')+'>'+e(label)+'</option>').join('')+'</select>';
  const zoneOptions=()=>project.zones.map(zone=>[zone.id,zone.name]);
  function panelTitle(label,right='') {
    return '<div class="panel-heading"><h2>'+label+'</h2>'+right+'<button data-action="close-panel" aria-label="关闭侧栏">×</button></div>';
  }
  function renderPanel() {
    if(!panelMode) {panel.innerHTML='';return;}
    if(panelMode==='list') {
      panel.innerHTML=panelTitle('工作清单','<small>共 '+project.tasks.length+' 项</small>')+
        '<table class="task-list"><colgroup><col style="width:11%"><col style="width:24%"><col style="width:11%"><col style="width:11%"><col style="width:18%"><col style="width:13%"><col style="width:10%"><col style="width:5%"></colgroup><thead><tr>'+
        ['编号','工作名称','工期','最早','前置工作','分组','类型',''].map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+
        project.tasks.map(t=>'<tr data-row="'+e(t.id)+'" class="'+(selection===t.id?'selected':'')+'">'+[
          idField('编号 '+t.id,t,'id'),idField('工作名称 '+t.id,t,'name'),idField('工期 '+t.id,t,'duration','number','min="1" max="3000"'),
          idField('最早开工 '+t.id,t,'earliest','number','min="0" max="3000" title="从 0 起算，0 表示无额外限制"'),
          idField('前置工作 '+t.id,t,'pred','text','placeholder="A1 或 A1SS+3"'),
          select(zoneOptions(),t.zone,'aria-label="分组 '+e(t.id)+'" data-field="zone"'),
          select([['主线','主线'],['一般','一般']],t.type,'aria-label="类型 '+e(t.id)+'" data-field="type"'),
          '<button class="delete-task" data-action="delete-row" aria-label="删除 '+e(t.id)+'">×</button>'
        ].map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+
        '<div class="panel-actions"><button data-action="add-row">＋ 添加工作</button><button data-action="zones">分区</button></div>'+
        '<p class="panel-help">多个前置用逗号分隔。A1 表示完成后开始，A1SS+3 表示 A1 开始 3 天后搭接。修改编号会同步更新前置引用。</p>';
    } else if(panelMode==='zones') {
      panel.innerHTML=panelTitle('分区与泳道')+
        '<p class="panel-help">分区改名即时生效。隐藏色带保留工序；删除分区时，工序并入相邻分区。只可减少空泳道。</p>'+
        project.zones.map((z,i)=>'<section class="zone-card" data-zone-row="'+e(z.id)+'"><div class="zone-row">'+
          '<input type="color" data-zone-field="color" aria-label="分区颜色" value="'+e(z.color)+'">'+
          '<input type="text" data-zone-field="name" aria-label="分区名称" value="'+e(z.name)+'">'+
          '<label><input type="checkbox" data-zone-field="visible" '+(z.visible?'checked':'')+'>显示</label></div>'+
          '<div class="zone-row"><span>'+project.tasks.filter(t=>t.zone===z.id).length+' 项 · '+z.lanes+' 条泳道</span><div>'+
          '<button data-action="zone-less" aria-label="减少泳道">−</button><button data-action="zone-more" aria-label="增加泳道">＋</button> '+
          '<button data-action="zone-up" aria-label="上移分区" '+(i===0?'disabled':'')+'>▲</button>'+
          '<button data-action="zone-down" aria-label="下移分区" '+(i===project.zones.length-1?'disabled':'')+'>▼</button> '+
          '<button data-action="zone-delete" aria-label="删除分区" '+(project.zones.length===1?'disabled':'')+'>×</button></div></div></section>').join('')+
        '<button data-action="zone-add">＋ 增加分区</button>';
    } else {
      const tabs={font:'显示字体',color:'颜色线宽',other:'其他设置',help:'使用说明'};
      const fontFamilies=['宋体','仿宋_GB2312','仿宋','黑体','楷体_GB2312','等线','微软雅黑','Times New Roman'];
      const o=styles.options;
      const optionRows={
        showTitle:'项目名称',showLegend:'图例说明',finishFlag:'完工标志',todayLine:'今日线',months:'月份',
        days:'工期',weekdays:'星期',weeks:'工程周',barNames:'色块工序名',links:'逻辑连接线'
      };
      const opt=(k,label,field)=>'<div class="option-row"><span>'+label+'</span>'+field+'</div>';
      const other=()=>Object.entries(optionRows).map(([k,label])=>opt(k,label,
        (k==='finishFlag'?'<input aria-label="完工标志颜色" data-option="finishColor" type="color" value="'+e(o.finishColor)+'">':'')+
        '<label><input data-option="'+k+'" type="checkbox" '+(o[k]?'checked':'')+'>显示</label>')).join('')+
        opt('grid','分格样式',select([1,2,3,4,5,6].map(n=>[String(n),'分格 '+n]),String(o.grid),'data-option="grid" aria-label="分格样式"'))+
        opt('made','编制日期','<input type="date" data-option="made" aria-label="编制日期" value="'+e(o.made || project.compiled)+'">')+
        opt('note','汇总备注','<textarea data-option="note" aria-label="汇总备注">'+e(o.note || project.note)+'</textarea>')+
        '<div class="panel-heading"><strong>假期色块</strong><button data-action="holiday-add">＋ 添加假期</button></div>'+
        o.holidays.map((h,i)=>'<div class="zone-card" data-holiday="'+i+'"><div class="zone-row"><input type="text" data-holiday-field="name" aria-label="假期名称" value="'+e(h.name)+'"><input type="color" data-holiday-field="color" aria-label="假期颜色" value="'+e(h.color)+'"><button data-action="holiday-remove" aria-label="移除假期">×</button></div><div class="zone-row"><input type="date" data-holiday-field="start" aria-label="假期开始" value="'+e(h.start)+'"><input type="date" data-holiday-field="end" aria-label="假期结束" value="'+e(h.end)+'"></div></div>').join('');
      const colorControls=()=>styles.colors.map((c,i)=>'<div class="color-row" data-color-row="'+i+'"><span>'+e(c.label)+
        '</span><input aria-label="'+e(c.label)+'线宽" data-color-field="width" type="range" min="0.4" max="7" step="0.1" value="'+c.width+
        '"><output>'+c.width+'</output><input type="color" aria-label="'+e(c.label)+'颜色" data-color-field="color" value="'+e(c.color)+'"></div>').join('')+
        opt('background','背景色','<input type="color" data-option="background" aria-label="画布背景色" value="'+e(o.background)+'">')+
        [['backgroundAlpha','背景透明度',0,1,0.05],['zoneAlpha','分区透明度',0,1,0.05],
          ['nodeRadius','节点半径',5,18,1],['arrowSize','箭头大小',4,18,0.2]].map(([k,label,min,max,step])=>
          opt(k,label,'<input type="range" aria-label="'+label+'" data-option="'+k+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+o[k]+'"><output>'+o[k]+'</output>')).join('')+
        opt('palette','分区配色',select([['','选择色组'],['elegant','雅致'],['warm','暖陶'],['cool','冷蓝'],['neutral','中性'],['green','清新']], '', 'data-option="palette" aria-label="分区配色"'));
      const helpContent=()=>'<ol class="help-list">'+Object.keys(help).map((k,i)=>
        '<li><b>'+['A','E','D','M','G','L'][i]+' · '+toolNames[k]+'</b> '+help[k]+'</li>').join('')+
        '<li><b>Ctrl+Z / Ctrl+Y</b> 撤销／重做，最多 20 步。</li><li><b>Ctrl+滚轮 / Alt+滚轮</b> 调宽度／行高。</li><li><b>K / Z / O</b> 工作清单／分区／打开文件。</li><li><b>Ctrl+B / S</b> 切换网络图和横道图／改变排序。</li><li><b>Alt+N / Ctrl+S / Ctrl+E</b> 新建／保存／导出。</li></ol>';
      panel.innerHTML='<div class="tabs">'+Object.entries(tabs).map(([k,label])=>'<button data-action="setting-tab" data-tab="'+k+'" class="'+(k===settingsTab?'active':'')+'">'+label+'</button>').join('')+'</div><div class="settings-body">'+(
        settingsTab==='font'?styles.fonts.map((f,i)=>'<div class="font-row" data-font-row="'+i+'"><span>'+f.label+'</span>'+
          select(fontFamilies.map(name=>[name,name==='微软雅黑'?'雅黑':name]),f.family,'data-font-field="family" aria-label="'+f.label+'字体"')+
          '<input type="number" min="6" max="60" step="0.5" data-font-field="size" aria-label="'+f.label+'字号" value="'+f.size+'">'+
          '<input type="color" data-font-field="color" aria-label="'+f.label+'颜色" value="'+e(f.color)+'"><label><input type="checkbox" data-font-field="bold" '+(f.bold?'checked':'')+'>加粗</label></div>').join(''):
          settingsTab==='color'?colorControls():settingsTab==='other'?other():helpContent())+'</div>'+
          (settingsTab==='help'?'':'<div class="panel-actions"><button data-action="standard" class="'+(preset==='standard'?'active':'')+'">标准</button><button data-action="anonymous" class="'+(preset==='anonymous'?'active':'')+'">暗标</button><button data-action="restore-style">恢复默认</button><button class="primary" data-action="save-style">保存样式</button></div>');
    }
  }

  function popup(title, html, buttons, submit) {
    if(dialog.open) dialog.close();
    dialog.classList.remove('ai-dialog');
    $('#dialog-title').textContent=title;
    $('#dialog-content').innerHTML=html;
    $('#dialog-actions').innerHTML=buttons;
    dialogSubmit=submit;
    dialog.showModal();
  }
  const cancel='<button type="button" data-action="close">取消</button>';
  const confirmButton=label=>'<button class="primary" type="submit">'+e(label)+'</button>';
  const field=(label,markup,full=false)=>'<label'+(full?' class="full"':'')+'>'+label+markup+'</label>';
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(dialogSubmit?.(new FormData(form))!==false) dialog.close();
  });
  function nameId() {
    let n=1;
    while(project.tasks.some(t=>t.id==='W'+n)) n++;
    return 'W'+n;
  }
  const createTask=(data={})=>({
    id:nameId(),name:'新工作',duration:7,earliest:0,pred:'',zone:project.zones[0].id,type:'一般',lane:null,...data
  });
  function renameReferences(tasks, oldId, newId) {
    for(const t of tasks) t.pred=String(t.pred || '').split(/[,，;；\s]+/u).filter(Boolean).map(token=>{
      const dep=S.parseDeps(token)[0];
      if(token===oldId) return newId;
      return dep && dep.id===oldId?newId+token.slice(oldId.length):token;
    }).join(',');
  }
  function dropTask(id) {
    edit(p=>{
      p.tasks=p.tasks.filter(t=>t.id!==id);
      for(const t of p.tasks) t.pred=String(t.pred || '').split(/[,，;；\s]+/u).filter(token=>
        token && token!==id && (p.tasks.some(peer=>peer.id===token) || S.parseDeps(token)[0]?.id!==id)).join(',');
    });
    if(selection===id) selection='';
  }
  function taskDialog(item, insertAfter) {
    const existing=project.tasks.includes(item);
    popup(existing?'编辑工作':'添加工作','<div class="fields">'+
      field('编号','<input name="id" required maxlength="40" value="'+e(item.id)+'">')+
      field('工期（天）','<input name="duration" type="number" required min="1" max="3000" value="'+item.duration+'">')+
      field('工作名称','<input name="name" required maxlength="120" value="'+e(item.name)+'">',true)+
      field('最早开工','<input name="earliest" type="number" min="0" max="3000" value="'+item.earliest+'">')+
      field('前置工作','<input name="pred" value="'+e(item.pred)+'" placeholder="A1 或 A1SS+3">')+
      field('分区',select(zoneOptions(),item.zone,'name="zone"'))+
      field('类型',select([['主线','主线'],['一般','一般']],item.type,'name="type"'))+'</div>',
      cancel+confirmButton(existing?'确定修改':'添加工作'),data=>{
        const id=data.get('id').trim();
        if(!id || /[\s,，;；]/u.test(id) || project.tasks.some(t=>t!==item && t.id===id)) {toast('请输入有效且唯一的工序编号');return false;}
        const row={...item,id,name:data.get('name').trim(),duration:Number(data.get('duration')),earliest:Number(data.get('earliest')),
          pred:data.get('pred').trim(),zone:data.get('zone'),type:data.get('type')};
        if(!row.name) {toast('请输入工作名称');return false;}
        if(item.zone!==row.zone) row.lane=null;
        edit(p=>{
          const index=p.tasks.indexOf(item);
          if(index>=0) {
            p.tasks[index]=row;
            if(item.id!==id) renameReferences(p.tasks,item.id,id);
          } else {
            if(insertAfter) renameReferences(p.tasks,insertAfter,id);
            p.tasks.push(row);
          }
        });
        selection=id;
      });
  }
  function newProject() {
    popup('新建项目','<div class="fields">'+
      field('项目名称','<input name="title" required maxlength="120" placeholder="请输入项目名称">',true)+
      field('开工日期','<input type="date" name="start" required value="'+S.today()+'">')+
      field('总工期（天）','<input type="number" name="days" min="1" max="3000" required value="60">')+
      '</div>',cancel+confirmButton('确定新建'),data=>{
        const title=data.get('title').trim();
        if(!title) {toast('请输入项目名称');return false;}
        stashCurrent();
        switchProject(S.blank(title,data.get('start'),Number(data.get('days'))));
        panelMode='list';update();
      });
  }
  function stashCurrent() {
    rememberProject(project);
  }
  function rememberProject(item) {
    const entry={data:S.copy(item),saved:new Date().toISOString()};
    library[item.uid]=entry;
    pendingProjects.set(item.uid,entry);
  }
  function saveProject() {
    stashCurrent();
    if(store(true)) {undo=[];redo=[];toast('已保存到本地项目');}
  }
  function saveAs() {
    popup('另存为新项目','<div class="fields">'+field('项目名称','<input name="title" maxlength="120" required value="'+e(project.title)+'（副本）">',true)+'</div>',
      cancel+confirmButton('另存'),data=>{
        const title=data.get('title').trim();
        if(!title) return false;
        stashCurrent();
        project={...S.copy(project),uid:S.projectId(),title};
        saveProject();update();
      });
  }
  function projects() {
    library={...readStorage().library,...Object.fromEntries(pendingProjects)};
    const list=Object.entries(library).sort(([,a],[,b])=>String(b.saved).localeCompare(String(a.saved)));
    popup('本地项目','<div class="project-row"><strong>40 天光伏施工示例</strong><button type="button" data-action="sample">打开示例</button></div>'+
      list.map(([id,{data,saved}])=>'<div class="project-row"><div><strong>'+e(data.title)+'</strong><br><small>'+e(new Date(saved).toLocaleString('zh-CN'))+'</small></div>'+
        '<button type="button" data-action="project-load" data-id="'+e(id)+'">打开</button></div>').join('')+
      (list.length?'':'<p class="panel-help">点击工作台的「保存」即可将当前项目加入此处。</p>'),
      '<button type="button" data-action="close">关闭</button>');
  }
  const sanitizeName=name=>String(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,90);
  function download(data,type,suffix,title=project.title) {
    const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));
    const a=document.createElement('a');
    a.href=url;a.download=sanitizeName(title)+suffix;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function sheetExport() {
    if(result.errors.length) return toast(result.errors[0]);
    const header=['序号','编号','工作名称','持续时间','开始时间','结束时间','分组','类型','前置任务'];
    const rows=[header];
    let serial=0;
    for(const zone of project.zones) {
      const tasks=result.tasks.filter(t=>t.zone===zone.id).sort((a,b)=>a.es-b.es || (a.critical===b.critical?0:a.critical?-1:1));
      if(!tasks.length) continue;
      const start=Math.min(...tasks.map(t=>t.es)),finish=Math.max(...tasks.map(t=>t.ef));
      rows.push(['','',zone.name,finish-start,S.dateAt(project.start,start),S.dateAt(project.start,finish-1),zone.name,tasks.some(t=>t.critical)?'关键':'一般','']);
      for(const t of tasks) rows.push([++serial,t.id,t.name,t.duration,t.startDate,t.endDate,zone.name,t.critical?'关键':'一般',t.pred]);
    }
    const xml='\uFEFF<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>'+
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+
      '<Worksheet ss:Name="工作清单"><Table>'+rows.map(row=>'<Row>'+row.map(v=>'<Cell><Data ss:Type="'+(typeof v==='number'?'Number':'String')+'">'+e(v)+'</Data></Cell>').join('')+'</Row>').join('')+
      '</Table></Worksheet></Workbook>';
    download(xml,'application/vnd.ms-excel;charset=utf-8','_工作表格.xls');
  }
  function chartExport() {
    const {svg,width,height}=chart;
    const title=project.title;
    const suffix='_'+viewNames[view]+'.png';
    const scale=Math.min(4,8192/Math.max(width,height),Math.sqrt(32000000/(width*height)));
    const image=new Image();
    const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
    image.onload=()=>{
      try {
        const canvas=document.createElement('canvas');
        canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
        canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
        canvas.toBlob(file=>{if(file) download(file,'image/png',suffix,title);else toast('图片尺寸超出浏览器限制');},'image/png');
      } catch {toast('图片导出失败，请使用 SVG 或 PDF');}
      finally {URL.revokeObjectURL(url);}
    };
    image.onerror=()=>{URL.revokeObjectURL(url);toast('无法生成图片');};
    image.src=url;
  }

  function readRows(text, extension) {
    if(extension==='csv') {
      const cells=[];let row=[],data='',quote=false;
      for(let i=0;i<text.length;i++) {
        const char=text[i];
        if(char==='"') {if(quote && text[i+1]==='"'){data+='"';i++;}else quote=!quote;}
        else if(!quote && char===',') {row.push(data);data='';}
        else if(!quote && (char==='\r'||char==='\n')) {
          if(char==='\r' && text[i+1]==='\n') i++;
          row.push(data);cells.push(row);row=[];data='';
        } else data+=char;
      }
      if(quote) throw Error('CSV 字段引号未闭合');
      if(row.length || data) {row.push(data);cells.push(row);}
      return cells;
    }
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.querySelector('parsererror')) throw Error('此 XLS 需要是原站或本工作台导出的 XML 工作表');
    return [...doc.getElementsByTagNameNS('*','Row')].map(row=>{
      const cells=[];
      for(const cell of row.getElementsByTagNameNS('*','Cell')) {
        const index=Number(cell.getAttributeNS('urn:schemas-microsoft-com:office:spreadsheet','Index'));
        if(index>0) while(cells.length<index-1) cells.push('');
        cells.push(cell.getElementsByTagNameNS('*','Data')[0]?.textContent || '');
      }
      return cells;
    });
  }
  const validDate=s=>typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && S.iso(Date.parse(s))===s && s>='1900-01-01' && s<='9900-01-01';
  const safeColor=(color,fallback)=>typeof color==='string' && /^#[0-9a-f]{6}$/i.test(color)?color:fallback;
  function validateProject(raw) {
    if(!raw || typeof raw.title!=='string' || !raw.title.trim() || !validDate(raw.start) ||
      !Number.isInteger(raw.days) || raw.days<1 || raw.days>3000 ||
      !Array.isArray(raw.tasks) || !Array.isArray(raw.zones) || !raw.zones.length || raw.zones.length>100 || raw.tasks.length>3000)
      throw Error('项目 JSON 的基本字段或工序不完整');
    const next=S.blank(raw.title.slice(0,120),raw.start,raw.days);
    next.compiled=validDate(raw.compiled)?raw.compiled:next.compiled;
    next.note=String(raw.note || '').slice(0,10000);
    const used=new Set();
    next.zones=raw.zones.map((z,i)=>{
      if(!z || typeof z.id!=='string' || !z.id || used.has(z.id)) throw Error('分区编号无效');
      used.add(z.id);
      return {id:z.id,name:String(z.name || '分区 '+(i+1)).slice(0,60),visible:z.visible!==false,
        color:safeColor(z.color,S.palette[i%S.palette.length]),lanes:S.clamp(Math.round(Number(z.lanes)||1),1,100)};
    });
    next.tasks=raw.tasks.map(t=>{
      if(!t || typeof t.id!=='string' || typeof t.name!=='string' || !used.has(t.zone)) throw Error('工序的编号、名称或分区无效');
      return {id:t.id,name:t.name.slice(0,120),duration:Number(t.duration),earliest:Number(t.earliest || 0),
        pred:String(t.pred || ''),zone:t.zone,type:t.type==='主线'?'主线':'一般',lane:Number.isInteger(t.lane)&&t.lane>=0?t.lane:null};
    });
    next.layout=Object.fromEntries(Object.entries(raw.layout || {}).filter(([k,val])=>k.length<150 && Number.isFinite(val)&&Math.abs(val)<10000));
    const schedule=S.solve(next);
    if(schedule.errors.length) throw Error(schedule.errors[0]);
    return next;
  }
  function parseSheet(text,fileName,extension) {
    const rows=readRows(text,extension);
    const title=fileName.replace(/_?工作表格\.[^.]+$/,'').replace(/\.[^.]+$/,'') || '导入进度计划';
    const headerIndex=rows.findIndex(row=>row.includes('编号') && row.includes('工作名称') && row.includes('持续时间'));
    if(headerIndex<0) throw Error('找不到进度计划表头。请打开原站导出的工作表格，或本工作台的项目 JSON');
    const labels=rows[headerIndex],get=(row,name)=>row[labels.indexOf(name)] || '';
    const data=rows.slice(headerIndex+1).filter(row=>get(row,'编号') && get(row,'工作名称'));
    if(!data.length) return S.blank(title);
    const namedDates=data.map(row=>get(row,'开始时间')).filter(validDate).sort();
    const endDates=data.map(row=>get(row,'结束时间')).filter(validDate).sort();
    const start=namedDates[0] || S.today(), last=endDates.at(-1);
    const days=last?Math.round((Date.parse(last)-Date.parse(start))/S.day)+1:60;
    const p=S.blank(title,start,S.clamp(days,1,3000));
    const zoneMap=new Map();
    p.tasks=data.map(row=>{
      const zoneName=get(row,'分组') || '分区1';
      if(!zoneMap.has(zoneName)) {
        const i=zoneMap.size;
        zoneMap.set(zoneName,{id:'z'+(i+1),name:zoneName,color:S.palette[i%S.palette.length],visible:true,lanes:2});
      }
      return {id:get(row,'编号'),name:get(row,'工作名称'),duration:Number(get(row,'持续时间')),earliest:0,
        pred:get(row,'前置任务') || get(row,'前置工作'),zone:zoneMap.get(zoneName).id,
        type:get(row,'类型')==='关键'?'主线':'一般',lane:get(row,'类型')==='关键'?1:0};
    });
    p.zones=[...zoneMap.values()];
    // Preserve real start constraints if the exported dates are later than dependency-only dates.
    const calculated=S.solve(p);
    if(!calculated.errors.length) for(const row of data) {
      const t=p.tasks.find(t=>t.id===get(row,'编号'));
      const startDate=get(row,'开始时间');
      if(validDate(startDate) && calculated.byId.get(t.id).startDate<startDate)
        t.earliest=Math.round((Date.parse(startDate)-Date.parse(start))/S.day);
    }
    return validateProject(p);
  }
  $('#open-file').addEventListener('change',async event=>{
    const file=event.target.files[0]; event.target.value='';
    if(!file) return;
    try {
      if(file.size>15*1024*1024) throw Error('文件超过 15 MB');
      const text=(await file.text()).replace(/^\uFEFF/,'');
      const extension=file.name.split('.').at(-1).toLowerCase();
      const parsed=extension==='json'?validateProject(JSON.parse(text)):parseSheet(text,file.name,extension);
      stashCurrent();switchProject(parsed);toast('已打开 '+parsed.tasks.length+' 道工序');
    } catch(err) {toast(err.message || '无法读取项目文件');}
  });

  function showMenu(target,items) {
    if(!menu.hidden) {menu.hidden=true;return;}
    menu.innerHTML=items.map(([action,label])=>'<button data-action="'+action+'">'+e(label)+'</button>').join('');
    menu.hidden=false;
    const r=target.getBoundingClientRect();
    menu.style.left=Math.max(3,Math.min(r.left,innerWidth-menu.offsetWidth-6))+'px';
    menu.style.top=(r.bottom+menu.offsetHeight<innerHeight?r.bottom+3:r.top-menu.offsetHeight-3)+'px';
  }
  function scaleWidth(value) {
    px=S.clamp(Math.round(value*10)/10,1,40);update(true);
  }
  function scaleHeight(value) {
    rowH=value===0?0:S.clamp(Math.round(value),view==='network'?31:10,122);update(true);
  }
  const resolvedDay=()=>S.clamp(Math.round(Math.floor(result.duration || project.days)),1,3000);
  const menus={
    export:[['export-sheet','导出工作表格（Excel）'],['export-image','导出图片（4× 超清）'],['export-pdf','导出 PDF（A3 横向）'],['export-svg','导出 SVG'],['export-json','下载项目 JSON']],
    'save-menu':[['save','保存至本地'],['save-as','另存为新项目'],['export-json','下载项目 JSON']],
    more:[['undo','撤销 Ctrl+Z'],['redo','重做 Ctrl+Y'],['help','使用说明'],['projects','本地项目']]
  };
  function route(action,anchor) {
    if(menus[action]) {showMenu(anchor,menus[action]);return;}
    menu.hidden=true;
    if(['export-sheet','export-image','export-pdf','export-svg'].includes(action) && result.errors.length) {
      toast('请先修复排程错误：'+result.errors[0]);
      return;
    }
    if(['list','zones','settings'].includes(action)) {panelMode=panelMode===action?'':action; update();return;}
    if(action.startsWith('zone-')) {
      const id=anchor?.closest('[data-zone-row]')?.dataset.zoneRow;
      const pos=project.zones.findIndex(zone=>zone.id===id);
      if(action==='zone-add') {
        if(project.zones.length>=100) return toast('最多可添加 100 个分区');
        const n=project.zones.length;
        edit(p=>p.zones.push({id:S.projectId(),name:'分区 '+(n+1),lanes:2,color:S.palette[n%S.palette.length],visible:true}));
      } else if(pos>=0) {
        const zone=project.zones[pos];
        if(action==='zone-less') {
          const packed=S.swimlanes(project,result.tasks).zones[pos];
          if(zone.lanes<2 || packed.tasks.some(t=>t.renderLane>=zone.lanes-1)) return toast('该泳道中已有工作');
        }
        edit(p=>{
          if(action==='zone-less') zone.lanes--;
          if(action==='zone-more') zone.lanes=Math.min(100,zone.lanes+1);
          if(action==='zone-up' || action==='zone-down') {
            const target=pos+(action==='zone-up'?-1:1);
            if(p.zones[target]) [p.zones[pos],p.zones[target]]=[p.zones[target],p.zones[pos]];
          }
          if(action==='zone-delete' && p.zones.length>1) {
            const neighbor=p.zones[pos===0?1:pos-1];
            for(const task of p.tasks) if(task.zone===id) {task.zone=neighbor.id;task.lane=null;}
            p.zones.splice(pos,1);
          }
        });
      }
      return;
    }
    const actions={
      'close-panel':()=>{panelMode='';update();},
      'setting-tab':()=>{settingsTab=anchor.dataset.tab;renderPanel();panel.scrollTop=0;},
      'restore-style':()=>{styles=S.baseStyles();update();},
      standard:()=>{preset='standard';styles=S.copy(presets.standard || S.baseStyles());update();},
      anonymous:()=>{
        preset='anonymous';styles=S.copy(presets.anonymous || S.baseStyles());
        if(!presets.anonymous) {
          styles.fonts.forEach(f=>{f.family='宋体';f.color='#222222';});
          styles.colors.forEach(c=>{c.color='#252525';});styles.options.zoneAlpha=0;styles.options.background='#ffffff';
        }
        update();
      },
      'save-style':()=>{presets[preset]=S.copy(styles);if(store(true)) toast('样式已保存到本机');},
      'holiday-add':()=>{styles.options.holidays.push({name:'假期',start:project.start,end:project.start,color:'#ffb638'});update();},
      'holiday-remove':()=>{styles.options.holidays.splice(Number(anchor.closest('[data-holiday]').dataset.holiday),1);update();},
      help:()=>{panelMode='settings';settingsTab='help';update();},
      'add-row':()=>{
        if(project.tasks.length>=3000) return toast('已达到工序数上限');
        const task=createTask();selection=task.id;edit(p=>p.tasks.push(task));
        panel.querySelector('[data-field=name][aria-label="工作名称 '+task.id+'"]')?.select();
      },
      'delete-row':()=>dropTask(anchor.closest('[data-row]').dataset.row),
      'days-minus':()=>edit(p=>{p.days=Math.max(1,p.days-1);}),
      'days-plus':()=>edit(p=>{p.days=Math.min(3000,p.days+1);}),
      'zoom-short':()=>{const shortest=Math.min(...result.tasks.map(t=>t.duration));scaleWidth(Math.max(chart.px*1.22,32/shortest));},
      'width-minus':()=>scaleWidth(chart.px/1.1),
      'width-plus':()=>scaleWidth(chart.px*1.1),
      'height-minus':()=>scaleHeight(rowH===0?0:Math.max(0,rowH-5)),
      'height-plus':()=>scaleHeight((rowH || chart.metrics?.row || 30)+5),
      fit:()=>{rowH=0;px=0;page=0;viewport.scrollTo(0,0);update();},
      paginate:()=>{paginate=!paginate;page=0;update();},
      sort:()=>{sort=sort==='zone'?'time':'zone';page=0;update();},
      next:()=>{page=Math.min(page+1,chart.pages-1);update();},
      previous:()=>{page=Math.max(0,page-1);update();},
      new:newProject, projects, save:saveProject, 'save-as':saveAs,
      sample:()=>{stashCurrent();dialog.close();switchProject(S.sample());toast('已打开光伏施工示例');},
      'project-load':()=>{const item=library[anchor.dataset.id]?.data;if(item){const next=S.copy(item);stashCurrent();dialog.close();switchProject(next);}},
      open:()=>$('#open-file').click(),
      close:()=>dialog.close(),
      undo:()=>history(true),redo:()=>history(false),
      'export-sheet':sheetExport,'export-image':chartExport,'export-pdf':()=>window.print(),
      'export-svg':()=>download(chart.svg,'image/svg+xml;charset=utf-8','_'+viewNames[view]+'.svg'),
      'export-json':()=>download(JSON.stringify(project,null,2),'application/json;charset=utf-8','.json'),
      ai:()=>window.ScheduleAI.open({dialog,popup,project,onResult(payload){
        const next=validateProject(payload.project);
        stashCurrent();
        rememberProject(next);
        switchProject(next);
        toast(store()?'已生成并保存 '+next.tasks.length+' 道工序 · '+next.days+' 天':'已生成，浏览器存储不可用，请导出项目 JSON');
      }})
    };
    actions[action]?.();
  }

  document.addEventListener('click',event=>{
    const node=event.target.closest('button');
    if(node?.dataset.action) {
      event.preventDefault();
      route(node.dataset.action,node);
    } else if(node?.dataset.view) {
      view=node.dataset.view;px=0;rowH=0;page=0;tool='';menu.hidden=true;
      viewport.scrollTo(0,0);update();store();
    } else if(node?.dataset.tool) {
      tool=tool===node.dataset.tool?'':node.dataset.tool;menu.hidden=true;
      if(tool==='add' && view!=='network') {view='network';px=0;rowH=0;}
      if(tool) toast(help[tool]);
      update();
    } else if(!menu.contains(event.target)) menu.hidden=true;
  });
  document.addEventListener('change',event=>{
    const input=event.target;
    if(input.id==='project-title') {
      const title=input.value.trim();
      if(title) edit(p=>{p.title=title;});
      input.value=project.title;
    } else if(input.id==='project-date') {
      if(validDate(input.value)) edit(p=>{p.start=input.value;});
      input.value=project.start;
    } else if(input.id==='project-days') {
      const days=Number(input.value);
      if(Number.isFinite(days) && days>0) edit(p=>{p.days=S.clamp(Math.round(days),1,3000);});
      input.value=project.days;
    } else if(input.id==='width-value') scaleWidth(Number(input.value)||chart.px);
    else if(input.id==='height-value') scaleHeight(Number(input.value)||0);
    else if(input.dataset.field) {
      const id=input.closest('[data-row]').dataset.row;
      const t=project.tasks.find(task=>task.id===id);
      if(!t) return;
      const field=input.dataset.field;
      const old=t[field];
      let value=input.value.trim();
      if(field==='id' && (!value || /[\s,，;；]/u.test(value) || project.tasks.some(other=>other!==t && other.id===value))) {
        input.value=old;return toast('工序编号必须有效且唯一');
      }
      if(field==='name' && !value) {input.value=old;return toast('请输入工作名称');}
      if(field==='duration' || field==='earliest') {
        value=S.clamp(Math.round(Number(value)||0),field==='duration'?1:0,3000);
        input.value=value;
      }
      edit(p=>{
        t[field]=value;
        if(field==='id') {
          renameReferences(p.tasks,old,value);input.closest('[data-row]').dataset.row=value;
          if(selection===old) selection=value;
        }
        if(field==='zone') t.lane=null;
      },field!=='id');
    } else if(input.dataset.zoneField) {
      const zone=project.zones.find(z=>z.id===input.closest('[data-zone-row]').dataset.zoneRow);
      if(!zone) return;
      const field=input.dataset.zoneField;
      const value=field==='visible'?input.checked:input.value.trim();
      if(field==='name' && !value) {input.value=zone.name;return;}
      edit(()=>{zone[field]=value;},true);
    } else if(input.dataset.fontField || input.dataset.colorField || input.dataset.option || input.dataset.holidayField) {
      updateStyle(input);
    }
  });
  function updateStyle(input) {
    const option=input.dataset.option;
    const value=input.type==='checkbox'?input.checked:input.type==='range' || input.type==='number'?Number(input.value):input.value;
    if(input.dataset.fontField) {
      const f=styles.fonts[Number(input.closest('[data-font-row]').dataset.fontRow)];
      f[input.dataset.fontField]=input.type==='number'?S.clamp(value || 12,6,60):value;
    } else if(input.dataset.colorField) {
      const c=styles.colors[Number(input.closest('[data-color-row]').dataset.colorRow)];
      c[input.dataset.colorField]=value;
    } else if(input.dataset.holidayField) {
      const h=styles.options.holidays[Number(input.closest('[data-holiday]').dataset.holiday)];
      h[input.dataset.holidayField]=value;
    } else if(option==='palette') {
      const palettes={elegant:S.palette,warm:['#d48261','#cd9b6e','#929b70'],cool:['#5a82c5','#62a6b9','#827aca'],
        neutral:['#a6a7ad','#9fa9b0','#b7adb0'],green:['#79a368','#51a5a0','#739dcc']};
      const colors=palettes[value];
      if(colors) edit(p=>p.zones.forEach((z,i)=>{z.color=colors[i%colors.length];}),true);
    } else styles.options[option]=option==='grid'?Number(value):value;
    const out=input.parentElement.querySelector('output');
    if(out && input.type==='range') out.value=input.value;
    update(true);
  }
  $('#width-range').addEventListener('input',ev=>scaleWidth(Number(ev.target.value)));
  $('#height-range').addEventListener('input',ev=>scaleHeight(Number(ev.target.value)));
  viewport.addEventListener('wheel',event=>{
    if(event.ctrlKey || event.altKey) {
      event.preventDefault();
      if(event.ctrlKey) scaleWidth(chart.px*(event.deltaY<0?1.1:1/1.1));
      else scaleHeight((rowH || chart.metrics?.row || 30)+(event.deltaY<0?1:-1));
    }
  },{passive:false});

  function coords(event) {
    const r=diagram.querySelector('svg').getBoundingClientRect();
    return {x:event.clientX-r.left,y:event.clientY-r.top};
  }
  function laneAt(y) {
    const m=chart.metrics;
    const absolute=Math.floor((y-m.top)/m.row);
    const zone=m.lanes.find(z=>absolute>=z.first && absolute<z.first+z.laneCount);
    return zone?{zone,lane:absolute-zone.first}:null;
  }
  function locate(id) {
    selection=id;
    if(panelMode!=='list') {panelMode='list';update();}
    else renderPanel();
    [...panel.querySelectorAll('[data-row]')].find(row=>row.dataset.row===id)?.scrollIntoView({block:'nearest'});
  }
  diagram.addEventListener('click',event=>{
    if(drag?.didDrag || tool) return;
    const collapse=event.target.closest('[data-collapse]');
    if(collapse) {
      const id=collapse.dataset.collapse;
      if(collapsed.has(id)) collapsed.delete(id);else collapsed.add(id);
      update();return;
    }
    const target=event.target.closest('[data-task]');
    if(target && event.detail===1) locate(target.dataset.task);
  });
  diagram.addEventListener('dblclick',event=>{
    const target=event.target.closest('[data-task]'),zoneName=event.target.closest('[data-zone-name]');
    const task=target && project.tasks.find(t=>t.id===target.dataset.task);
    if(zoneName && !tool) {panelMode='zones';update();return;}
    if(tool==='lane' && chart.metrics) {
      const loc=laneAt(coords(event).y);
      if(!loc) return;
      const zone=project.zones.find(z=>z.id===loc.zone.id);
      if(event.shiftKey && (zone.lanes<=1 || loc.zone.tasks.some(t=>t.renderLane===loc.lane))) return toast('只能删除空泳道');
      if(!event.shiftKey && zone.lanes>=100) return;
      edit(p=>{
        zone.lanes=event.shiftKey?Math.max(1,loc.zone.laneCount-1):Math.min(100,loc.zone.laneCount+1);
        for(const laid of loc.zone.tasks) {
          const t=p.tasks.find(row=>row.id===laid.id);
          const shift=event.shiftKey?(laid.renderLane>loc.lane?-1:0):(laid.renderLane>=loc.lane?1:0);
          t.lane=laid.renderLane+shift;
        }
      });
    } else if(task && tool==='remove') {
      popup('删除工作','<p>删除「'+e(task.name)+'」？后续工作的对应前置引用也会移除。</p>',cancel+confirmButton('删除'),()=>dropTask(task.id));
    } else if(task && tool==='add') taskDialog(createTask({pred:task.id,zone:task.zone,lane:task.lane}),task.id);
    else if(task && (tool==='edit' || !tool)) taskDialog(task);
  });
  diagram.addEventListener('pointerdown',event=>{
    if(event.button!==0 || !chart.metrics || !['add','move','link'].includes(tool)) return;
    const task=event.target.closest('[data-task]');
    const node=event.target.closest('[data-node]');
    const handle=event.target.closest('[data-handle]');
    const point=coords(event),lane=laneAt(point.y);
    if(!lane || (tool==='link' && !handle) || (tool==='move' && !task && !node)) return;
    drag={from:point,task:task?.dataset, node:node?.dataset, handle:handle?.dataset.handle,lane,pointer:event.pointerId,didDrag:false};
  });
  diagram.addEventListener('pointermove',event=>{
    if(!drag || event.pointerId!==drag.pointer) return;
    const point=coords(event), start=drag.from;
    if(!drag.didDrag && Math.hypot(point.x-start.x,point.y-start.y)<5) return;
    drag.didDrag=true;
    if(!drag.line) {
      drag.line=document.createElementNS('http://www.w3.org/2000/svg','line');
      for(const [k,v] of Object.entries({x1:start.x,y1:start.y,stroke:'#2869e6','stroke-width':2,'stroke-dasharray':'6 4','pointer-events':'none'})) drag.line.setAttribute(k,v);
      diagram.querySelector('svg').append(drag.line);
    }
    drag.line.setAttribute('x2',point.x);drag.line.setAttribute('y2',point.y);
  });
  function parentRef(node) {
    const list=node?.refs?.split(',').filter(Boolean) || [];
    if(list.length<2) return list[0] || '';
    return list.find(id=>result.byId?.get(id)?.critical) || list[0];
  }
  window.addEventListener('pointerup',event=>{
    if(!drag || event.pointerId!==drag.pointer) return;
    const d=drag;drag=null;d.line?.remove();
    if(!d.didDrag) return;
    if(!diagram.contains(event.target)) return;
    const end=coords(event),lane=laneAt(end.y);
    if(!lane) return;
    const m=chart.metrics;
    const dayAt=x=>Math.max(0,Math.round((x-m.left)/m.px));
    if(tool==='add') {
      const source=project.tasks.find(t=>t.id===d.task?.task);
      const previous=parentRef(d.node);
      const startDay=d.node?Number(d.node.day):dayAt(d.from.x);
      const lag=d.task?Math.max(0,startDay-Number(d.task.start)):0;
      const pred=previous || (source?source.id+'SS+'+lag:'');
      taskDialog(createTask({duration:S.clamp(dayAt(end.x)-startDay,1,3000),earliest:pred?0:startDay,pred,zone:lane.zone.id,lane:lane.lane}));
    } else if(tool==='move' && d.node) {
      edit(p=>{p.layout[d.node.node]=(p.layout[d.node.node] || 0)+end.y-d.from.y;});
    } else if(tool==='move' && d.task) {
      const task=project.tasks.find(t=>t.id===d.task.task);
      if(task) edit(()=>{task.zone=lane.zone.id;task.lane=lane.lane;});
    } else if(tool==='link' && d.task) {
      const task=project.tasks.find(t=>t.id===d.task.task);
      if(!task) return;
      const hitNode=event.target.closest('[data-node]')?.dataset;
      const hitId=event.target.closest('[data-task]')?.dataset.task || parentRef(hitNode);
      if(d.handle==='start' && hitId!==task.id) {
        edit(()=>{task.pred=hitId || '';if(!hitId) task.earliest=S.clamp(dayAt(end.x),0,3000);});
      } else if(d.handle==='end' && hitId && hitId!==task.id) {
        const successor=project.tasks.find(t=>t.id===hitId);
        if(successor && !S.parseDeps(successor.pred).some(dep=>dep.id===task.id))
          edit(()=>{successor.pred=[successor.pred,task.id].filter(Boolean).join(',');});
      } else if(d.handle==='end' && !hitId) {
        edit(p=>p.tasks.forEach(other=>{
          if(other!==task) other.pred=String(other.pred).split(/[,，;；\s]+/u).filter(token=>token && S.parseDeps(token)[0]?.id!==task.id).join(',');
        }));
      }
    }
  });
  window.addEventListener('pointercancel',()=>{drag?.line?.remove();drag=null;});
  document.addEventListener('keydown',event=>{
    const editing=event.target.matches('input,textarea,select,[contenteditable]');
    if(dialog.open) return;
    const k=event.key.toLowerCase();
    if(k==='escape') {tool='';menu.hidden=true;update();return;}
    if(k==='s' && event.ctrlKey) {event.preventDefault();saveProject();return;}
    if(k==='e' && event.ctrlKey) {event.preventDefault();route('export',$('[data-action=export]'));return;}
    if(editing) return;
    if(event.ctrlKey || event.metaKey) {
      if(k==='z' || k==='y') {event.preventDefault();history(k==='z'&&!event.shiftKey);}
      if(k==='b') {event.preventDefault();$('[data-view='+(view==='network'?'gantt':'network')+']').click();}
      if(k===',') {event.preventDefault();route('settings');}
      if(k==='i') {event.preventDefault();route('ai');}
      return;
    }
    if(event.altKey && k==='n') {event.preventDefault();newProject();return;}
    if(event.altKey) return;
    const tools={a:'add',e:'edit',d:'remove',m:'move',g:'link',l:'lane'};
    if(tools[k]) $('[data-tool='+tools[k]+']').click();
    else if(k==='z') route('zones');
    else if(k==='k') route('list');
    else if(k==='o') route('open');
    else if(k==='s' && ['gantt','plan'].includes(view)) route('sort');
  });
  const resize=new ResizeObserver(()=>{
    cancelAnimationFrame(resizeToken);
    resizeToken=requestAnimationFrame(()=>update(true));
  });
  resize.observe(viewport);
  update();
})();
