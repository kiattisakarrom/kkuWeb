const {test}=require('node:test');
const assert=require('node:assert/strict');
const jwt=require('jsonwebtoken');
const {PDFDocument,PDFName}=require('pdf-lib');
const {createApp}=require('../app');
const {drugUseFilters}=require('../routes/reportIpdDrugUseRoutes');
const {years,drugUseSql,nativeDrugUseAge,assembleDrugUse,createIpdDrugUseReader}=require('../services/reportIpdDrugUse');
const {drugUsePrintGroups,createIpdDrugUsePdf}=require('../services/reportIpdDrugUsePdf');
const filters={an:'000123',year:'current'},now=new Date('2026-11-02T03:00:00Z');
const raw={hn:'000001',an:'000123',patientnameTH:'ผู้ป่วยจำลอง',patientdob:'2000-02-28',rightnameTH:'สิทธิ์จำลอง',wardname:'[W1] หอจำลอง',orderitemcode:'D001',orderitemname:'ยาจำลอง',orderqty:2.5,orderunitcode:'TAB',instructioncode:'PO',frequencycode:'BID',totalprice:10.25,medicalsupplies:'N',edned:'0'};
test('Only the exact native years and a bound AN are accepted; client data and identifiers cannot override SQL',()=>{
  assert.deepEqual(years.map(item=>item.label),['2567','2566','2565','2564','2563']);
  assert.deepEqual(drugUseFilters(filters),filters);
  for(const change of [{an:''},{an:"1' OR 1=1--"},{an:['1']},{year:'2023'},{year:'2566]; DROP TABLE x--'},{year:'constructor'},{rows:[]},{from:'2026-01-01'},{roomCode:'001'}])assert.equal(drugUseFilters({...filters,...change}),null);
  assert.equal(drugUseFilters({...filters,snapshot:'a'.repeat(43)},true).an,filters.an);
  assert.equal(drugUseFilters({...filters,snapshot:'a'.repeat(42)},true),null);
});
test('Current and archive queries preserve all native joins, ward/name grouping and sums over the full AN with no month truncation',()=>{
  const current=drugUseSql('current');
  assert.match(current,/FROM dbo\.prescriptiondetail AS pd/);
  assert.match(current,/WHERE pd.an=@an/);
  assert.match(current,/SUM\(ISNULL\(pd.orderqty,0\)\)/);
  assert.match(current,/SUM\(ISNULL\(pd.totalprice,0\)\)/);
  assert.match(current,/LEFT JOIN dbo\.prescriptionheader AS ph ON pd.prescriptionno=ph.prescriptionno/);
  assert.match(current,/GROUP BY pd.hn,pd.an,pt.patientnameTH,pt.patientdob,rt.rightnameTH/);
  assert.match(current,/OPTION \(RECOMPILE\)/);
  assert.doesNotMatch(current,/TOP |NOLOCK|ordercreatedate|offdate|voiddatetime|holddatetime|printstatus|sendmachine|departmentcode|mysql|INSERT|DELETE|UPDATE/i);
  for(const year of years.slice(1)){
    const query=drugUseSql(year.value),ad=Number(year.value)-543;
    assert.ok(query.includes(`[BACKUP].dbo.prescriptiondetail_${ad}`));assert.ok(query.includes(`[BACKUP].dbo.prescriptionheader_${ad}`));
    assert.match(query,/LEFT JOIN Unitdose.dbo.ms_patient/);
  }
  assert.throws(()=>drugUseSql('current;DELETE'));
});
test('ED/NED/medical-supply totals, duplicate groups and final VB CInt conversion match Windows, including negatives',()=>{
  const report=assembleDrugUse([raw,{...raw,orderqty:3.5,edned:'1',totalprice:20.5},{...raw,orderqty:-2.5,edned:'1',medicalsupplies:'Y',totalprice:30.75},{...raw,edned:null,medicalsupplies:null,totalprice:-1}],filters,now);
  assert.deepEqual(report.rows.map(row=>row.orderqty),['2 TAB','4 TAB','-2 TAB','2 TAB']);
  assert.deepEqual(report.rows.map(({ed,ned,etc})=>[ed,ned,etc]),[[10.25,0,0],[0,20.5,0],[0,0,30.75],[-1,0,0]]);
  assert.deepEqual(report.totals,{ed:9.25,ned:20.5,etc:30.75,total:60.5});
  assert.equal(report.rows.length,4);assert.equal(report.patient.hn,'000001');
  assert.equal(report.rows[2].medicalsupplies,'เวชภัณฑ์ไม่ใช่ยา');
  assert.deepEqual(assembleDrugUse([],filters,now).totals,{ed:0,ned:0,etc:0,total:0});
});
test('Age preserves native genAGE birth-month borrowing and omits zero components',()=>{
  assert.equal(nativeDrugUseAge('2000-02-28',now),'26 ปี 8 เดือน 3 วัน');
  assert.equal(nativeDrugUseAge('2026-11-02',now),'');assert.equal(nativeDrugUseAge(null,now),'-');
});
test('Report reads only once with a parameterized AN, never one SQL call per row/day and never MySQL',async()=>{
  const calls=[];
  const reader=createIpdDrugUseReader(async(sql,params)=>{calls.push({sql,params});return {recordset:[raw]};});
  const report=await reader.getIpdDrugUseReport({...filters,year:'2566'},now);
  assert.equal(calls.length,1);assert.deepEqual(calls[0].params,{an:'000123'});assert.match(calls[0].sql,/prescriptiondetail_2023/);assert.equal(report.rows.length,1);
});
test('Snapshot ignores SQL row order but detects changes to quantity, totals, patient, source year or duplicate multiplicity',()=>{
  const a=raw,b={...raw,orderitemcode:'D002'};
  const original=assembleDrugUse([a,b],filters,now).snapshot;
  assert.equal(original,assembleDrugUse([b,a],filters,now).snapshot);
  for(const data of [[a,{...b,orderqty:100}],[a,{...b,totalprice:999}],[{...a,patientnameTH:'คนละคน'},b],[a,b,b]])assert.notEqual(original,assembleDrugUse(data,filters,now).snapshot);
  assert.notEqual(original,assembleDrugUse([a,b],{...filters,year:'2566'},now).snapshot);
});
test('Crystal grouping has one drug heading per code/type but retains different doses/frequencies/wards as detail rows',()=>{
  const report=assembleDrugUse([raw,{...raw,frequencycode:'TID'},{...raw,medicalsupplies:'Y'},{...raw,orderitemcode:'D002'}],filters,now);
  const groups=drugUsePrintGroups(report.rows);
  assert.equal(groups.length,2);
  assert.deepEqual(groups.map(group=>group.label),['เวชภัณฑ์ไม่ใช่ยา','ยา']);
  const drug=groups.find(group=>group.label==='ยา');
  assert.deepEqual(drug.drugs.map(row=>row.code),['D001','D002']);assert.equal(drug.drugs[0].rows.length,2);
});
test('PDF retains native A4 header/logo, clinical values and multi-page grouping without truncating the report rows',async()=>{
  const rawRows=Array.from({length:70},(_,i)=>({...raw,orderitemcode:`D${String(i).padStart(3,'0')}`,orderitemname:`ยาจำลอง ${i}`,medicalsupplies:i>60?'Y':'N'}));
  const {buffer,pageCount}=await createIpdDrugUsePdf(assembleDrugUse(rawRows,filters,now),now);
  const pdf=await PDFDocument.load(buffer);
  assert.equal(pageCount,pdf.getPageCount());assert.ok(pageCount>=4);
  for(const page of pdf.getPages())assert.deepEqual([page.getWidth(),page.getHeight()],[595,842]);
  const xobjects=pdf.getPage(0).node.Resources().lookup(PDFName.of('XObject'));
  assert.ok(xobjects&&xobjects.keys().length>0,'native header image is embedded');
});
async function withServer(repository,callback){
  const app=createApp({repository,jwtSecret:'drug-use-qa'}),server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const root=`http://127.0.0.1:${server.address().port}`;
  const token=jwt.sign({user:{id:'qa'},context:{roomCode:'001',roomName:'ทดสอบ'},access:'ipd-readonly',version:2},'drug-use-qa');
  try{await callback(root,{Authorization:`Bearer ${token}`,'Content-Type':'application/json'});}finally{await new Promise(resolve=>server.close(resolve));}
}
test('Authenticated routes reject forged export rows and stale snapshots; PDF uses the same AN/year as the displayed result',async()=>{
  let calls=0;
  await withServer({getIpdDrugUseReport:async f=>{calls++;return assembleDrugUse([raw],f);}},async(root,headers)=>{
    assert.equal((await fetch(`${root}/api/reports/ipd-drug-use/options`)).status,401);
    assert.equal((await fetch(`${root}/api/reports/ipd-drug-use/options`,{headers})).status,200);assert.equal(calls,0);
    const read=await fetch(`${root}/api/reports/ipd-drug-use/rows?an=000123&year=current`,{headers});assert.equal(read.status,200);const data=await read.json();
    const post=body=>fetch(`${root}/api/reports/ipd-drug-use/pdf`,{method:'POST',headers,body:JSON.stringify(body)});
    assert.equal((await post({...filters,snapshot:data.snapshot,rows:[raw]})).status,400);
    assert.equal((await post({...filters,snapshot:'a'.repeat(43)})).status,409);
    const pdf=await post({...filters,snapshot:data.snapshot});assert.equal(pdf.status,200);assert.match(pdf.headers.get('content-type'),/application\/pdf/);assert.equal(pdf.headers.get('x-report-rows'),'1');
  });
});
test('Long-query timeout and missing annual backup table are explicit failures rather than misleading empty lists',async()=>{
  for(const [error,status,message] of [[{code:'ETIMEOUT'},504,'เกินกำหนด'],[{code:'EREQUEST',number:208},503,'ปีที่เลือก']]){
    await withServer({getIpdDrugUseReport:async()=>{throw error;}},async(root,headers)=>{
      const response=await fetch(`${root}/api/reports/ipd-drug-use/rows?an=000123&year=2566`,{headers});
      assert.equal(response.status,status);assert.ok((await response.json()).message.includes(message));
    });
  }
});
