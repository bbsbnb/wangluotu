(() => {
  const {dateAt} = window.Schedule;
  const {xml} = window.Charts;
  const stages = [
    ['清单数据清洗','识别表头，清理重复表头、汇总行与空行'],
    ['工程量提取','整理工程量、计量单位与分项文本'],
    ['施工内容编排','划分施工区，编排工序和前置依赖'],
    ['工期计算','计算工序起止时间、时差和关键线路'],
    ['结果校验','核对总工期、分区、前置编号与环路'],
    ['完成打包','整理项目数据、保存并打开画布']
  ];
  function open({dialog,popup,project,onResult}) {
    const available = ['http:','https:'].includes(location.protocol);
    const countOptions = ['20-30','30-50','50-70','70-90','90-110','110-150']
      .map(count=>'<option value="'+count+'">'+count+' 道</option>').join('');
    popup('AI 生成进度计划',
      '<p class="ai-subtitle">上传工程量清单，自动识别任务、分区、工期与依赖。</p>'+
      (available?'<details class="ai-card ai-model-config"><summary><strong>大模型配置</strong><span id="ai-model-status" role="status">正在读取…</span></summary>'+
      '<small id="ai-model-info"></small><div id="ai-model-edit" hidden><label>API Key<input id="ai-model-key" type="password" autocomplete="off" maxlength="2048"></label>'+
      '<button id="ai-model-save" type="button">保存 API Key</button></div><small id="ai-model-message" role="status"></small></details>':'')+
      '<div class="ai-card"><label><b class="required-mark">*</b> 项目名称 <input name="title" maxlength="120" required value="'+
      xml(project.title)+'" placeholder="请输入项目名称"></label></div>'+
      '<div class="ai-card"><div class="ai-dates"><label>开始日期<input type="date" name="start" required value="'+xml(project.start)+'"></label>'+
      '<span>＋</span><label>总工期（天）<input type="number" name="days" min="1" max="3000" required value="'+project.days+'"></label>'+
      '<span>＝</span><label>结束日期<output id="ai-end-date"></output></label></div>'+
      '<small>按日历天生成，开工日计入工期，支持 1–3000 天。</small></div>'+
      '<div class="ai-options"><label>分区数量<select name="zones"><option value="">自动</option>'+
      [1,2,3,4,5].map(n=>'<option value="'+n+'">'+n+' 个</option>').join('')+'</select></label>'+
      '<label>工序数量<select name="count"><option value="">自动</option>'+countOptions+'</select></label></div>'+
      '<label>招标范围（选填）<textarea name="scope" rows="2" maxlength="5000" placeholder="可补充施工范围、楼栋或楼层、工期要求及里程碑"></textarea></label>'+
      '<input id="ai-files" type="file" accept=".xls,.xlsx,.xlsm,.pdf" multiple hidden>'+
      '<button class="ai-drop" id="ai-drop" type="button"><span class="ai-upload-symbol" aria-hidden="true">↑</span>'+
      '<strong>点击或拖拽工程量清单到此处上传</strong><small>支持 XLS、XLSX、XLSM 和含文本的 PDF。扫描 PDF 请先进行 OCR。</small></button>'+
      '<ul id="ai-file-list" aria-label="待分析文件" hidden></ul>'+
      '<div class="ai-info"><strong>ⓘ 生成说明</strong><p>模型会根据清单内容和招标范围生成可编辑的进度计划。提取的工程资料将发送给 shaobianer.com 的 6 Astra 模型。</p></div>'+
      '<p id="ai-feedback" role="status" aria-live="polite" hidden></p>'+
      (!available?'<p class="ai-local-tip">AI 生成需要本地服务。请通过启动工作台脚本打开网页。</p>':''),
      '<button type="button" data-action="close">取消</button>'+
      '<button class="primary" type="submit" id="ai-submit" '+(!available?'disabled':'')+'>开始生成进度计划</button>',
      data=>{if(available) run(data);return false;});
    dialog.classList.add('ai-dialog');
    const panel = dialog.querySelector('#dialog-content');
    const fileInput = panel.querySelector('#ai-files');
    const drop = panel.querySelector('#ai-drop');
    const list = panel.querySelector('#ai-file-list');
    const feedback = panel.querySelector('#ai-feedback');
    const submit = dialog.querySelector('#ai-submit');
    const start = panel.querySelector('[name=start]');
    const days = panel.querySelector('[name=days]');
    const end = panel.querySelector('#ai-end-date');
    let files = [];
    let request = null;
    let active = true;
    let timer;
    const cancelButton=dialog.querySelector('#dialog-actions [data-action=close]');
    const heading=dialog.querySelector('#dialog-title');
    let progressPanel;
    dialog.addEventListener('close',()=>{active=false;request?.abort();clearInterval(timer);},{once:true});
    if(available) {
      const status=panel.querySelector('#ai-model-status');
      const info=panel.querySelector('#ai-model-info');
      const editor=panel.querySelector('#ai-model-edit');
      const keyInput=panel.querySelector('#ai-model-key');
      const save=panel.querySelector('#ai-model-save');
      const message=panel.querySelector('#ai-model-message');
      async function updateConfig(options) {
        const response=await fetch('/api/ai/config',options);
        const config=await response.json().catch(()=>({}));
        if(!response.ok) throw Error(config.error || '无法访问配置服务，请重新启动工作台。');
        status.textContent=config.environmentKey?'由环境变量配置':config.configured?'已配置':'未配置';
        info.textContent=config.model+' · '+config.endpoint;
        editor.hidden=config.environmentKey;
      }
      updateConfig().catch(error=>{status.textContent='读取失败';message.textContent=error.message;});
      async function saveKey() {
        if(save.disabled) return;
        const value=keyInput.value.trim();
        if(!value) {message.textContent='请输入 API Key。';keyInput.focus();return;}
        save.disabled=true;
        message.textContent='正在保存…';
        try {
          await updateConfig({method:'PUT',body:value});
          keyInput.value='';
          message.textContent='已保存，可以上传清单并开始生成。';
        } catch(error) {message.textContent=error.message;}
        finally {save.disabled=false;}
      }
      save.addEventListener('click',saveKey);
      keyInput.addEventListener('keydown',event=>{
        if(event.key==='Enter') {event.preventDefault();saveKey();}
      });
    }
    function datePreview() {
      if(start.validity.valid && days.validity.valid && Number(days.value)>0)
        end.value = dateAt(start.value,Number(days.value)-1);
      else end.value = '—';
    }
    panel.addEventListener('input',event=>{if(event.target===start || event.target===days) datePreview();});
    datePreview();
    function report(message,error=false) {
      feedback.hidden = !message;
      feedback.textContent = message;
      feedback.classList.toggle('error',error);
    }
    function showFiles() {
      list.replaceChildren();
      list.hidden = !files.length;
      files.forEach((file,index)=>{
        const li = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = file.name;
        const button = document.createElement('button');
        button.textContent = '移除';
        button.type = 'button';
        button.disabled = Boolean(request);
        button.addEventListener('click',()=>{files.splice(index,1);showFiles();report('');});
        li.append(name,button);list.append(li);
      });
    }
    function addFiles(selected) {
      if(request) return;
      const next = [...files];
      for(const file of selected) {
        if(!/\.(xlsx?|xlsm|pdf)$/i.test(file.name)) return report('请选择 XLS、XLSX、XLSM 或含文本的 PDF。',true);
        if(!file.size || file.size>10*1024*1024) return report('单个文件需大于 0 且不超过 10 MB。',true);
        if(!next.some(old=>old.name===file.name && old.size===file.size && old.lastModified===file.lastModified)) next.push(file);
      }
      if(next.length>8 || next.reduce((n,file)=>n+file.size,0)>24*1024*1024) return report('最多 8 个文件，合计不超过 24 MB。',true);
      files=next;
      showFiles();
      report('');
    }
    drop.addEventListener('click',()=>fileInput.click());
    fileInput.addEventListener('change',()=>{addFiles(fileInput.files);fileInput.value='';});
    drop.addEventListener('dragover',event=>{event.preventDefault();if(!request) drop.classList.add('dragover');});
    drop.addEventListener('dragleave',()=>drop.classList.remove('dragover'));
    drop.addEventListener('drop',event=>{event.preventDefault();drop.classList.remove('dragover');addFiles(event.dataTransfer.files);});
    function showProgress(data) {
      if(!progressPanel) {
        const fields=document.createElement('div');
        fields.id='ai-entry-fields';
        while(panel.firstChild) fields.append(panel.firstChild);
        progressPanel=document.createElement('section');
        progressPanel.className='ai-progress-panel';
        panel.append(fields,progressPanel);
      }
      panel.querySelector('#ai-entry-fields').hidden=true;
      progressPanel.hidden=false;
      heading.textContent='AI 正在生成工程进度计划…';
      cancelButton.textContent='取消生成';
      progressPanel.innerHTML='<div class="ai-progress-summary">'+[['项目名称',data.get('title')],['目标总工期',data.get('days')+' 天'],
        ['开工日期',data.get('start')],['预计竣工',end.value]].map(([label,value])=>'<div><small>'+label+'</small><strong>'+xml(value)+'</strong></div>').join('')+
        '</div><div class="ai-progress-heading" role="status"><span>正在上传工程量清单</span><strong>已完成 0 / 6 个环节</strong></div>'+
        '<div class="ai-step-track" aria-hidden="true">'+stages.map(()=>'<i></i>').join('')+'</div>'+
        '<ol class="ai-step-list">'+stages.map(([label,detail],i)=>'<li><span class="ai-step-number">'+(i+1)+'</span><div><strong>'+label+
        '</strong><small>'+detail+'</small></div><b>等待处理</b></li>').join('')+'</ol><p class="ai-step-detail"></p>';
      panel.scrollTop=0;
      let elapsed=0;
      submit.textContent='生成中（0 秒）…';
      timer=setInterval(()=>{submit.textContent='生成中（'+(++elapsed)+' 秒）…';},1000);
    }
    function showStage(step,detail) {
      const progressHeading=progressPanel.querySelector('.ai-progress-heading');
      progressHeading.querySelector('span').textContent=step===7?'进度计划已保存':'当前环节　'+stages[step-1][0];
      progressHeading.querySelector('strong').textContent='已完成 '+(step-1)+' / 6 个环节';
      progressPanel.querySelectorAll('.ai-step-list li').forEach((row,i)=>{
        row.dataset.state=i+1<step?'done':i+1===step?'active':'';
        row.querySelector('b').textContent=i+1<step?'已完成':i+1===step?'正在处理…':'等待处理';
      });
      progressPanel.querySelectorAll('.ai-step-track i').forEach((bar,i)=>{bar.dataset.state=i+1<step?'done':i+1===step?'active':'';});
      progressPanel.querySelector('.ai-step-detail').textContent=detail || '环节数量不代表剩余时间。';
    }
    async function readResult(response) {
      if(!response.headers.get('content-type')?.includes('application/x-ndjson')) {
        const data=await response.json().catch(()=>({}));
        if(!response.ok) throw Error(data.error || '未连接到本地生成服务，请通过启动脚本重新打开。');
        return data;
      }
      let pending='', result;
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
      function handle(line) {
        if(!line.trim()) return;
        const message=JSON.parse(line);
        if(message.type==='progress' && active) showStage(message.step,message.detail);
        if(message.type==='error') throw Error(message.error);
        if(message.type==='result') result=message;
      }
      try {
        for(;;) {
          const {value,done}=await reader.read();
          if(done) break;
          const lines=(pending+value).split('\n');
          pending=lines.pop();
          lines.forEach(handle);
        }
        handle(pending);
        return result || {};
      } finally {await reader.cancel().catch(()=>{});}
    }
    async function run(data) {
      if(request) return;
      if(!files.length) return report('请先选择工程量清单或招标文件。',true);
      for(const file of files) data.append('files',file,file.name);
      request = new AbortController();
      submit.disabled = true;
      submit.textContent = '正在生成…';
      drop.disabled = true;
      showFiles();
      report('');
      showProgress(data);
      try {
        const response = await fetch('/api/ai/generate',{method:'POST',body:data,signal:request.signal,
          headers:{Accept:'application/x-ndjson'}});
        const payload = await readResult(response);
        if(!payload.project) throw Error('生成服务没有返回可用的项目。');
        if(!active) return;
        onResult(payload);
        showStage(7);
        dialog.close();
      } catch(error) {
        if(active && error.name!=='AbortError') {
          progressPanel.hidden=true;
          panel.querySelector('#ai-entry-fields').hidden=false;
          heading.textContent='AI 生成进度计划';
          cancelButton.textContent='取消';
          report(error.message || '生成失败，请重试。',true);
          feedback.scrollIntoView({block:'nearest'});
        }
      } finally {
        clearInterval(timer);
        request = null;
        if(active) {
          submit.disabled = false;
          submit.textContent = '开始生成进度计划';
          drop.disabled = false;
          showFiles();
        }
      }
    }
  }
  window.ScheduleAI = {open};
})();
