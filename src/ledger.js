'use strict';
(function () {
const limits=Object.freeze({rows:100,bytes:32768,activity:80});
const methods=Object.freeze(['UT','VT','PT','MT','RT','ET','IR']);
const statuses=Object.freeze(['pending','confirmed']);
const fields=['date','method','start','end','duration','activity','status'];
const caps=[10,12,5,5,5,limits.activity,12];
const header='Date,Method,Start,End,Hours,Activity,Status';
const example=[
  header,
  '2026-03-16,UT,08:00,10:30,,Thickness practice,confirmed',
  '2026-03-16,UT,10:30,12:00,,Reference block,confirmed',
  '2026-03-17,MT,09:00,10:00,,Field checks,pending',
  '2026-03-17,MT,09:00,10:00,,Field checks,pending'
].join('\n');

function blank(){
  return {date:'',method:'UT',start:'',end:'',duration:'',activity:'',status:'pending'};
}
function fail(code){throw new Error(code);}
function checkCell(value,i){
  if(typeof value!=='string')fail('TYPE');
  if(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f]/.test(value))fail('CHARACTERS');
  const cell=value.trim();
  if(/^[=+@-]/.test(cell))fail('FORMULA');
  if(cell.length>caps[i])fail('CELL');
  return i===1?cell.toUpperCase():i===6?cell.toLowerCase():cell;
}
function split(line,separator){
  const cells=[];
  let cell='',quoted=false,closed=false;
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(quoted){
      if(c!=='"')cell+=c;
      else if(line[i+1]==='"'){cell+='"';i++;}
      else {quoted=false;closed=true;}
    }else if(c===separator){
      cells.push(cell);cell='';closed=false;
      if(cells.length>=fields.length)fail('COLUMNS');
    }else if(c==='"'&&!cell&&!closed)quoted=true;
    else if(c==='"'||closed)fail('QUOTES');
    else cell+=c;
  }
  if(quoted)fail('QUOTES');
  cells.push(cell);
  if(cells.length!==fields.length)fail('COLUMNS');
  return cells;
}
function parseRows(source){
  if(typeof source!=='string')fail('TYPE');
  if(source.length>limits.bytes||new TextEncoder().encode(source).length>limits.bytes)fail('SIZE');
  const lines=source.replace(/^\uFEFF/,'').split(/\r\n?|\n/).filter(s=>s.trim());
  if(!lines.length)fail('EMPTY');
  if(lines.length>limits.rows+1)fail('ROWS');
  const delimiter=lines[0].match(/[\t,;]/)?.[0];
  if(!delimiter)fail('COLUMNS');
  const rows=[];
  for(const [index,line] of lines.entries()){
    if(line.length>400)fail('CELL');
    const cells=split(line,delimiter);
    if(!index&&cells.map(s=>s.trim().toLowerCase()).join(',')===header.toLowerCase())continue;
    if(rows.length>=limits.rows)fail('ROWS');
    rows.push(Object.fromEntries(fields.map((key,i)=>[key,checkCell(cells[i],i)])));
  }
  if(!rows.length)fail('EMPTY');
  return rows;
}

function resolveDate(input,order){
  const iso=/^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  const local=/^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/.exec(input);
  if(!iso&&!local)return {error:'DATE'};
  let [y,m,d]=iso?iso.slice(1).map(Number):[+local[4],+local[1],+local[3]];
  if(!iso&&m>0&&d>0){
    if(m<=12&&d<=12&&m!==d&&!['US','EU'].includes(order))return {error:'AMBIGUOUS'};
    if(m>12||(order==='EU'&&d<=12))[m,d]=[d,m];
  }
  if(y<1000||m<1||m>12||d<1||d>new Date(Date.UTC(y,m,0)).getUTCDate())return {error:'DATE'};
  return {iso:[y,String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-')};
}

// Both minutes and hundredths of an hour are exact in 1/300-hour units.
function clock(s,allowEnd){
  if(allowEnd&&s==='24:00')return 1440;
  if(!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(s))return null;
  const [hh,mm]=s.split(':').map(Number);
  return hh*60+mm;
}
function units(s){
  if(typeof s!=='string'||!/^\d{1,4}(?:[.,]\d{1,2})?$/.test(s))return null;
  return Math.round(Number(s.replace(',','.'))*100)*3;
}
// One unit is 1/300 hour. Logs can round to the nearest hundredth or
// truncate for credit. Comparison must never replace a timed duration.
function matchesTime(reported,exact){
  return reported===Math.floor(exact/3)*3 || reported===Math.round(exact/3)*3;
}
function hours(n){return String(Math.round(n/3)/100);}
function durationLabel(n){
  if(n%3===0)return hours(n)+' h';
  const h=Math.floor(n/300),m=Math.floor(n%300/5),s=n%5*12;
  return [h&&h+' h',m&&m+' min',s&&s+' s'].filter(Boolean).join(' ');
}
function compute(input,index){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('TYPE');
  const r=Object.fromEntries(fields.map((k,i)=>[k,checkCell(input[k],i)]));
  const date=resolveDate(r.date,input.order);
  const issues=[];
  if(date.error)issues.push(date.error);
  if(!methods.includes(r.method))issues.push('METHOD');
  if(!r.activity)issues.push('ACTIVITY');
  if(!statuses.includes(r.status))issues.push('STATUS');
  const start=clock(r.start,false),end=clock(r.end,true);
  const timed=start!==null&&end!==null&&end>start;
  const duration=units(r.duration);
  if(r.start||r.end){
    if(!timed)issues.push('TIME');
  }else if(!r.duration)issues.push('DURATION');
  if(r.duration&&(duration===null||duration<=0||duration>7200))issues.push('DURATION');
  else if(timed&&duration!==null&&!matchesTime(duration,(end-start)*5))issues.push('MISMATCH');
  const amount=timed?(end-start)*5:duration>0&&duration<=7200?duration:null;
  return {...r,index,iso:date.iso,excluded:input.excluded===true,issues,amount,
    from:timed?start:null,to:timed?end:null,peers:[]};
}
function conflict(a,b){
  if(!a.iso||a.iso!==b.iso||a.excluded||b.excluded)return;
  const alike=a.method===b.method&&a.from===b.from&&a.to===b.to&&a.amount===b.amount;
  const code=alike?'DUPLICATE':a.from===null||b.from===null?'NO_TIMES':
    a.from<b.to&&b.from<a.to?'OVERLAP':null;
  if(!code)return;
  for(const [r,other] of [[a,b],[b,a]]){
    if(!r.issues.includes(code))r.issues.push(code);
    r.peers.push(other.index+1);
  }
}
function review(entries,declared={}){
  if(!Array.isArray(entries)||entries.length>limits.rows)fail('ROWS');
  const rows=entries.map(compute),groups=Object.create(null);
  for(let i=0;i<rows.length;i++)for(let j=0;j<i;j++)conflict(rows[i],rows[j]);
  for(const row of rows){
    row.state=row.excluded?'excluded':row.issues.length?'review':row.status;
    if(!methods.includes(row.method))continue;
    const g=groups[row.method]??={confirmed:0,pending:0,review:0,excluded:0,recorded:0,blocked:false};
    if(row.state==='review')g.blocked=true;
    g[row.state]+=row.amount||0;
    if(!row.excluded)g.recorded+=row.amount||0;
  }
  for(const [method,g] of Object.entries(groups)){
    const expected=declared[method];
    g.mismatch=!!expected&&!matchesTime(units(expected),g.recorded);
    if(g.mismatch)g.blocked=true;
  }
  // An undated or unassigned row may conflict with any method.
  if(rows.some(r=>!r.excluded&&(!r.iso||!methods.includes(r.method))))
    for(const g of Object.values(groups))g.blocked=true;
  return {rows,groups};
}
function confirmedHours(result,method){
  if(!methods.includes(method))return null;
  const g=result.groups[method];
  if(!g||g.blocked||!g.confirmed)return null;
  // Do not increase credit by rounding up a fractional hundredth.
  return {method,hundredths:Math.floor(g.confirmed/3)};
}

const api = Object.freeze({limits, methods, statuses, fields, header, example, blank, parseRows, resolveDate, hours, durationLabel, review, confirmedHours});
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else globalThis.OjtLedger = api;
})();
