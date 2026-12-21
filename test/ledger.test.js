'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {parseRows,resolveDate,review,confirmedHours,blank,example,limits,hours} = require('../src/ledger.js');

const line='2026-04-15,UT,08:00,10:30,,Probe setup,confirmed';
const row=(extra={})=>({...parseRows(line)[0],...extra});
const issue=(result,code)=>result.rows.some(r=>r.issues.includes(code));
const rejected=(source,code)=>assert.throws(()=>parseRows(source),{message:code});

test('one import replaces the previous set and preserves literal punctuation',()=>{
  const header='Date,Method,Start,End,Hours,Activity,Status';
  const csv=header+'\r\n'+line.replace('Probe setup','"A, ""B"" & <C>"');
  assert.deepEqual(parseRows(csv),parseRows(csv));
  assert.equal(parseRows(csv)[0].activity,'A, "B" & <C>');
  assert.equal(parseRows(line.replaceAll(',','\t'))[0].method,'UT');
  assert.equal(parseRows('15.04.2026;pt;;;1,5;Practice;pending')[0].duration,'1,5');
  assert.equal(parseRows(line+'\n\n'+line).length,2);
  assert.equal(review([]).rows.length,0);
  assert.equal(confirmedHours(review([]),'UT'),null);
});
test('bounds are enforced before import and before applying edits, without logging cells',()=>{
  assert.equal(limits.rows,100);
  rejected(null,'TYPE'); rejected(' \n','EMPTY'); rejected('𝒳'.repeat(10000),'SIZE');
  rejected(Array(101).fill(line).join('\n'),'ROWS');
  assert.equal(parseRows(Array(100).fill(line).join('\n')).length,100);
  rejected('bad,line','COLUMNS'); rejected(line+',x','COLUMNS');
  rejected('2026,"UT,1,2,3,4,5','QUOTES');
  rejected(line.replace('Probe setup','aa\u0000bb'),'CHARACTERS');
  rejected(line.replace('Probe setup','a'.repeat(81)),'CELL');
  for(const s of ['=SUM(A1)','  +44','-1','@click','"=3"'])rejected(line.replace('Probe setup',s),'FORMULA');
  assert.throws(()=>review(Array(101).fill(row())),{message:'ROWS'});
  assert.throws(()=>review([row({duration:2})]),{message:'TYPE'});
  assert.throws(()=>review([row({activity:'=example'})]),{message:'FORMULA'});
});
test('unambiguous US and EU dates coexist, ambiguous dates need a row decision',()=>{
  for(const d of ['4/15/2026','15/4/2026','15-04-2026','2026-04-15','15.04.2026'])
    assert.equal(resolveDate(d).iso,'2026-04-15');
  assert.equal(resolveDate('04/05/2026').error,'AMBIGUOUS');
  assert.equal(resolveDate('04/05/2026','US').iso,'2026-04-05');
  assert.equal(resolveDate('04/05/2026','EU').iso,'2026-05-04');
  assert.equal(resolveDate('05/05/2026').iso,'2026-05-05');
  assert.equal(resolveDate('29/02/2024').iso,'2024-02-29');
  for(const d of ['','2/29/2025','04/31/2026','13/14/2026','2026-02-30','02/04-2026'])
    assert.equal(resolveDate(d).error,'DATE');
  assert.equal(confirmedHours(review([row({date:'4/5/2026'})]),'UT'),null);
});
test('retain every entry and separate confirmed, pending, conflict and excluded time',()=>{
  const a=row(),b=row({start:'10:30',end:'11:00'}),c=row({start:'11:00',end:'12:00',status:'pending'});
  const valid=review([a,b,c]);
  assert.equal(hours(valid.groups.UT.confirmed),'3');
  assert.equal(hours(valid.groups.UT.pending),'1');
  assert.deepEqual(confirmedHours(valid,'UT'),{method:'UT',hundredths:300});
  assert.equal(confirmedHours(valid,'UT').hundredths,300);
  const duplicate=review([a,b,a]);
  assert(issue(duplicate,'DUPLICATE')); assert.equal(duplicate.rows.length,3);
  assert.equal(hours(duplicate.groups.UT.review),'5');
  assert.equal(confirmedHours(duplicate,'UT'),null);
  const corrected=review([a,b,{...a,excluded:true}]);
  assert.equal(hours(corrected.groups.UT.excluded),'2.5');
  assert.equal(confirmedHours(corrected,'UT').hundredths,300);
  assert.equal(confirmedHours(corrected,'MT'),null);
  assert.equal(confirmedHours(review([row({method:'IR'})]),'IR').hundredths,250);
});
test('overlaps include other methods, partial evidence and conflicting durations',()=>{
  const a=row(),b=row({start:'09:45',end:'11:00',method:'MT'});
  const overlap=review([a,b]);
  assert(overlap.rows.every(r=>r.issues.includes('OVERLAP')));
  assert.equal(confirmedHours(overlap,'MT'),null);
  const independent=review([a,{...b,date:'04/16/2026'}]);
  assert.equal(confirmedHours(independent,'MT').hundredths,125);
  assert.equal(confirmedHours(independent,'UT').hundredths,250);
  const only=row({duration:'1,25',start:'',end:''});
  assert.equal(confirmedHours(review([only]),'UT').hundredths,125);
  assert(issue(review([a,only]),'NO_TIMES'));
  assert(issue(review([only,only]),'DUPLICATE'));
  assert(issue(review([row({duration:'3'})]),'MISMATCH'));
  for(const bad of [{start:'25:00'},{end:'06:00'},{start:''},{duration:'2e2'},
    {duration:'0'},{duration:'24.01'},{activity:''},{status:'signed'},{method:'foo'},blank()]){
    const result=review([row(bad)]);
    assert(result.rows[0].issues.length);assert.equal(confirmedHours(result,'UT'),null);
  }
  assert.equal(confirmedHours(review([row({status:'pending'})]),'UT'),null);
});
test('sum exact minutes before rounding and cross-check stated totals by method',()=>{
  const shifts=[1,2,3].map(d=>row({date:'2026-02-0'+d,end:'08:20'}));
  assert.equal(hours(review(shifts).groups.UT.confirmed),'1');
  assert.equal(confirmedHours(review(shifts, {UT:'1,00'}),'UT').hundredths,100);
  assert.equal(confirmedHours(review(shifts,{UT:'3'}),'UT'),null);
  assert.equal(confirmedHours(review(shifts,{UT:'n/a'}),'UT'),null);
  assert.equal(confirmedHours(review([row({end:'08:01'})]),'UT').hundredths,1);
  assert.equal(confirmedHours(review([row({start:'00:00',end:'24:00'})]),'UT').hundredths,2400);
  assert.equal(review(parseRows(example)).rows.length,4);
});

test('fractional minutes accept conservative and nearest hundredths without changing exact time',()=>{
  const first=row({end:'08:01'});
  for (const value of ['0.01','0.02','0,01']) {
    const checked=review([{...first,duration:value}],{UT:value});
    assert.equal(checked.groups.UT.mismatch,false,value);
    assert.equal(checked.groups.UT.confirmed,5);
    assert.equal(confirmedHours(checked,'UT').hundredths,1);
  }
  for(const [minutes,allowed,wrong] of [[1,['0.01','0.02'],['0','0.03','0.010']],
    [2,['0.03'],['0.02','0.04']],[3,['0.05'],['0.04','0.06']]]) {
    const shift=row({end:'08:0'+minutes});
    for(const s of allowed) assert.equal(review([shift],{UT:s}).groups.UT.mismatch,false);
    for(const s of wrong){
      assert.equal(review([shift],{UT:s}).groups.UT.mismatch,true,s);
      assert.equal(confirmedHours(review([shift],{UT:s}),'UT'),null);
    }
  }
  const total=review([first,row({start:'08:01',end:'08:03',status:'pending'})],{UT:'0.01'});
  assert.equal(total.groups.UT.mismatch,true);
  assert.equal(total.groups.UT.recorded,15);
});
test('derived fields ignore forged totals and dates, and repeated checks have no side effects',()=>{
  const entry=row({amount:1,iso:'2000-01-01',state:'excluded',issues:['FAKE'],status:'pending'});
  const first=review([entry]);
  assert.deepEqual(review([entry]),first);
  assert.equal(first.rows[0].state,'pending');
  assert.equal(first.rows[0].iso,'2026-04-15');
  assert.equal(first.groups.UT.pending,750);
  assert.equal(first.groups.UT.confirmed,0);
  assert.equal(confirmedHours(first,'MT'),null);
  assert.equal(confirmedHours(first,'__proto__'),null);
});
test('a malformed input produces a stable code with no cell values',()=>{
  assert.throws(()=>parseRows(line.replace('Probe setup','=PRIVATE')), {message:'FORMULA'});
  assert.throws(()=>review([row({activity:'PRIVATE'.repeat(30)})]), {message:'CELL'});
  assert.equal(review(parseRows(example)).groups.MT.blocked,true);
});
