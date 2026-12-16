(function (root) {
  'use strict';
  const day = 86400000;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const iso = d => new Date(d).toISOString().slice(0, 10);
  const dateAt = (start, offset) => iso(Date.parse(start + 'T00:00:00Z') + offset * day);
  const today = () => {
    const now = new Date();
    return iso(now.getTime() - now.getTimezoneOffset() * 60000);
  };
  const copy = x => JSON.parse(JSON.stringify(x));
  const title = '仁宗街道办屋顶分布式发电施工进度计划';
  const fixtureRows = [
    ['A1', '施工准备', 5, ''],
    ['A2', '土建区植筋施工', 2, 'A1'],
    ['A3', '土建区设备基础施工', 3, 'A2'],
    ['A7', '土建区脚手架搭设', 6, 'A2'],
    ['A4', '土建区钢筋混凝土梁施工', 6, 'A3'],
    ['A5', '土建区屋面保温施工', 1, 'A4'],
    ['A8', '土建区脚手架拆除', 2, 'A7,A5'],
    ['A6', '土建区屋面防水施工', 4, 'A5'],
    ['A9', '电气区接地装置施工', 1, 'A6'],
    ['A10', '电气区光伏支架安装', 3, 'A9'],
    ['A13', '电气区桥架及配管敷设', 3, 'A10'],
    ['A11', '电气区光伏组件安装', 4, 'A10'],
    ['A14', '电气区电缆敷设', 4, 'A13,A11'],
    ['A12', '电气区逆变器并网柜安装及调试', 6, 'A11'],
    ['A15', '竣工验收', 5, 'A8,A12,A14']
  ];
  const palette = ['#7e57c2', '#baab6d', '#3d8ca7', '#d58374', '#7c9e62'];
  const fonts = [
    ['上下标尺', 11, '#8592a8', true], ['工序名称', 12, '#20252c', true],
    ['工期标签', 10.5, '#1672e8', true], ['条内文字', 10, '#ffffff', false],
    ['图注', 12, '#20252c', true], ['分区名', 12.5, '#60656e', true],
    ['项目名称', 16.5, '#20252c', true], ['曲线图', 11, '#111111', false],
    ['节点编号', 10, '#20252c', true], ['起止时间', 12.5, '#8592a8', false],
    ['说明', 12.5, '#20252c', true], ['假期名称', 13, '#20252c', true]
  ].map(([label, size, color, bold]) => ({label, family:'微软雅黑', size, color, bold}));
  const colors = [
    ['关键工作', '#ee302b', 2.4], ['一般工作', '#3980ef', 1.6], ['虚工作', '#3980ef', 1.3],
    ['时差', '#8d9aae', 1.1], ['标尺线框', '#a2afc0', 1], ['网格线', '#c8d3e2', 1],
    ['汇总栏线', '#252a31', 1], ['起始结束线', '#ff4d4f', 1], ['交界线', '#ff4d4f', 0.7],
    ['外边框', '#444b59', 2]
  ].map(([label, color, width]) => ({label, color, width}));
  const options = {
    showTitle:true, showLegend:true, finishFlag:true, todayLine:true, months:true, days:true,
    weekdays:true, weeks:true, barNames:true, links:true, finishColor:'#ff4d4f',
    background:'#f1f4f8', backgroundAlpha:1, zoneAlpha:0.18, nodeRadius:10, arrowSize:10,
    grid:1, made:'', note:'', holidays:[]
  };
  const baseStyles = () => copy({fonts, colors, options});
  const projectId = () => 'p-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function blank(name = '新建进度计划', start = today(), days = 60) {
    return {version:1, uid:projectId(), title:name, start, days, compiled:today(),
      zones:[{id:'z1', name:'分区1', color:palette[0], visible:true, lanes:5}], tasks:[],
      note:'', layout:{}};
  }
  function sample() {
    const p = blank(title, '2026-12-14', 40);
    p.uid = 'photovoltaic-sample';
    p.compiled = '2026-12-15';
    p.zones = [
      {id:'z1', name:'土建区', color:palette[0], visible:true, lanes:2},
      {id:'z2', name:'电气区', color:palette[1], visible:true, lanes:2}
    ];
    p.tasks = fixtureRows.map(([id, name, duration, pred], i) => ({
      id, name, duration, pred, earliest:0, zone:i < 8 ? 'z1' : 'z2',
      type:['A7','A8','A13','A14'].includes(id) ? '一般' : '主线',
      lane:['A7','A8','A13','A14'].includes(id) ? 0 : 1
    }));
    p.note = '本工程为街道办屋顶分布式光伏发电项目，按单位工程分两个施工区平行组织：土建区（房屋建筑与装饰工程：设备基础、钢筋混凝土梁、屋面保温防水）、电气区（电气设备安装工程：钢结构支架、光伏组件、逆变器并网柜、桥架电缆及接地）。土建区先行施工，电气区待屋面工作完成后插入，总工期40天。\n两区同步投入土建与电气班组，设备基础与钢结构支架安装衔接紧凑。光伏组件、逆变器提前订货按节点到场，关键线路优先供料。';
    return p;
  }
  function isSampleNetwork(project, exactDurations=true) {
    return project.zones.length === 2 && project.zones.every((zone, i) => zone.id === 'z' + (i + 1) && zone.lanes === 2)
      && project.tasks.length === fixtureRows.length && fixtureRows.every(([id,,duration,pred], i) => {
        const task = project.tasks.find(t => t.id === id);
        return task && (!exactDurations || task.duration === duration) && task.pred === pred && !task.earliest
          && task.zone === (i < 8 ? 'z1' : 'z2') && task.lane === (['A7','A8','A13','A14'].includes(id) ? 0 : 1);
      });
  }
  function parseDeps(source) {
    return String(source || '').trim().split(/[,，;；\s]+/u).filter(Boolean).map(token => {
      const relation = /^(.+?)(FS|SS|FF|SF)([+-]\d+)?$/i.exec(token);
      if (relation) return {id:relation[1], kind:relation[2].toUpperCase(), lag:Number(relation[3] || 0)};
      const lag = /^(.+?)([+-]\d+)$/.exec(token);
      if (lag) return {id:lag[1], kind:'FS', lag:Number(lag[2])};
      return {id:token, kind:'FS', lag:0};
    });
  }
  const weight = (pred, next, dep) => ({
    FS:pred.duration, SS:0, FF:pred.duration - next.duration, SF:-next.duration
  }[dep.kind] + dep.lag);

  function solve(project) {
    const rows = new Map(), errors = [];
    for (const item of project.tasks) {
      const task = {...item, id:String(item.id || '').trim(), duration:Number(item.duration),
        earliest:Number(item.earliest || 0), deps:parseDeps(item.pred), out:[]};
      if (!task.id || /[\s,，;；]/u.test(task.id)) errors.push('工序编号为空或包含空格／分隔符');
      else if (rows.has(task.id)) errors.push('工序编号重复：' + task.id);
      else if (!Number.isInteger(task.duration) || task.duration < 1 || task.duration > 3000)
        errors.push(task.id + ' 的工期须为 1–3000 天的整数');
      else if (!Number.isInteger(task.earliest) || task.earliest < 0 || task.earliest > 3000)
        errors.push(task.id + ' 的最早开工须为 0–3000 的整数');
      rows.set(task.id, task);
    }
    if (errors.length) return {errors, tasks:[]};
    for (const task of rows.values()) {
      if (String(task.pred || '').trim() && rows.has(String(task.pred).trim()))
        task.deps = [{id:String(task.pred).trim(), kind:'FS', lag:0}];
      else task.deps = task.deps.map((dep, i) => {
        const token = String(task.pred || '').trim().split(/[,，;；\s]+/u).filter(Boolean)[i];
        return rows.has(token) ? {id:token, kind:'FS', lag:0} : dep;
      });
      task.pending = task.deps.length;
      task.es = task.earliest;
      for (const dep of task.deps) {
        const parent = rows.get(dep.id);
        if (!parent) errors.push('工作 ' + task.id + ' 的前置 ' + dep.id + ' 不存在');
        else if (!Number.isSafeInteger(dep.lag) || Math.abs(dep.lag)>10000)
          errors.push('工作 ' + task.id + ' 的前置偏移超出允许范围（±10,000 天）');
        else parent.out.push({next:task, offset:weight(parent, task, dep)});
      }
    }
    if (errors.length) return {errors, tasks:[]};
    const ready = [...rows.values()].filter(task => !task.pending);
    for (let i = 0; i < ready.length; i++) {
      const task = ready[i];
      task.ef = task.es + task.duration;
      for (const {next, offset} of task.out) {
        next.es = Math.max(next.es, task.es + offset);
        if (--next.pending === 0) ready.push(next);
      }
    }
    if (ready.length !== rows.size) return {errors:['结构存在环路，请检查依赖关系'], tasks:[]};
    const duration = ready.reduce((maximum, task) => Math.max(maximum, task.ef), 0);
    if (!Number.isFinite(duration) || duration > 10000) return {errors:['排程跨度超过 10,000 天，请检查工期和前置偏移量'],tasks:[]};
    for (let i = ready.length - 1; i >= 0; i--) {
      const task = ready[i];
      task.ls = task.out.reduce((latest, {next, offset}) => Math.min(latest, next.ls - offset), duration - task.duration);
      task.lf = task.ls + task.duration;
      task.float = task.ls - task.es;
      task.free = task.out.reduce((free, {next, offset}) => Math.min(free, next.es - task.es - offset), duration - task.ef);
      task.critical = task.float === 0;
      task.startDate = dateAt(project.start, task.es);
      task.endDate = dateAt(project.start, task.ef - 1);
    }
    return {errors:[], duration, tasks:[...rows.values()], byId:rows};
  }

  function swimlanes(project, tasks) {
    const zones = project.zones.map(zone => {
      const laneEnds = Array.from({length:Math.max(1, Number(zone.lanes) || 1)}, () => -1);
      const occupied=laneEnds.map(()=>[]);
      const fits=(lane,task)=>!occupied[lane]?.some(other=>other.es<task.ef && task.es<other.ef);
      const automatic=tasks.filter(t=>t.zone===zone.id).every(t=>!Number.isInteger(t.lane));
      const ordered = tasks.filter(t => t.zone === zone.id).sort((a,b) =>
        (automatic ? Number(b.critical)-Number(a.critical) : 0) || a.es-b.es);
      for (const task of ordered) {
        let lane = Number.isInteger(task.lane) && task.lane >= 0 && task.lane < laneEnds.length && fits(task.lane,task)
          ? task.lane : laneEnds.findIndex((end,i) => fits(i,task));
        if (lane < 0) lane = laneEnds.length;
        (occupied[lane] ??= []).push(task);
        laneEnds[lane] = task.ef;
        task.renderLane = lane;
      }
      if(automatic) for(const task of ordered) task.renderLane=laneEnds.length-1-task.renderLane;
      return {...zone, laneCount:laneEnds.length, tasks:ordered};
    });
    let first = 0;
    zones.forEach(zone => {zone.first = first; first += zone.laneCount;});
    return {zones, count:first};
  }

  const api = {day, clamp, iso, dateAt, today, copy, title, palette, baseStyles, blank, sample,
    isSampleNetwork, projectId, parseDeps, solve, swimlanes};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Schedule = api;
})(globalThis);
