const {createHash}=require('node:crypto');
const {nativeInteger}=require('./reportRequisitionIpd');
const years=[{value:'current',label:'2567'},...['2566','2565','2564','2563'].map(value=>({value,label:value}))];
const text=value=>value==null?'':String(value).trim();
function drugUseSql(year){
  if(!years.some(item=>item.value===year))throw Error('Invalid IPD drug-use year');
  const archive=year!=='current',suffix=archive?`_${Number(year)-543}`:'';
  const detail=archive?`[BACKUP].dbo.prescriptiondetail${suffix}`:'dbo.prescriptiondetail';
  const header=archive?`[BACKUP].dbo.prescriptionheader${suffix}`:'dbo.prescriptionheader';
  const master=archive?'Unitdose.dbo':'dbo';
  // Keep every native join/group, including ward and saved name. Filtering the
  // AN directly permits an index seek and includes the full multi-month stay.
  return `SELECT pd.hn,pd.an,pt.patientnameTH,pt.patientdob,rt.rightnameTH,
    ('['+wd.wardcode+'] '+wd.warddesc) AS wardname,
    pd.orderitemcode,pd.orderitemname,SUM(ISNULL(pd.orderqty,0)) AS orderqty,
    pd.orderunitcode,pd.instructioncode,pd.frequencycode,
    SUM(ISNULL(pd.totalprice,0)) AS totalprice,
    ISNULL(mdr.medicalsupplies,'N') AS medicalsupplies,mdr.edned
  FROM ${detail} AS pd
  LEFT JOIN ${master}.ms_patient AS pt ON pd.hn=pt.hn
  LEFT JOIN ${master}.ms_right AS rt ON pt.rightid=rt.rightid
  LEFT JOIN ${master}.ms_drug AS mdr ON pd.orderitemcode=mdr.orderitemcode
  LEFT JOIN ${header} AS ph ON pd.prescriptionno=ph.prescriptionno
  LEFT JOIN ${master}.ms_ward AS wd ON ph.wardcode=wd.wardcode
  WHERE pd.an=@an
  GROUP BY pd.hn,pd.an,pt.patientnameTH,pt.patientdob,rt.rightnameTH,
    ('['+wd.wardcode+'] '+wd.warddesc),pd.orderitemcode,pd.orderitemname,
    pd.orderunitcode,pd.instructioncode,pd.frequencycode,
    ISNULL(mdr.medicalsupplies,'N'),mdr.edned
  OPTION (RECOMPILE);`;
}
// Match md.genAGE, including its original birth-month day borrowing rule.
function nativeDrugUseAge(value,now=new Date()){
  const date=value instanceof Date?value.toISOString().slice(0,10):text(value).slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return '-';
  const [year,month,day]=date.split('-').map(Number);
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(part=>[part.type,part.value]));
  let months=12*(Number(parts.year)-year)+Number(parts.month)-month;
  const days=Number(parts.day)<day
    ?(months--,new Date(Date.UTC(year,month,0)).getUTCDate()-day+Number(parts.day))
    :Number(parts.day)-day;
  const ageYears=Math.floor(months/12);months-=ageYears*12;
  return `${ageYears?`${Math.abs(ageYears)} ปี `:''}${months?`${months} เดือน `:''}${days?`${days} วัน`:''}`;
}
function assembleDrugUse(rawRows,filters,now=new Date()){
  const ages=new Map();
  const rows=rawRows.map(raw=>{
    const amount=Number(raw.totalprice??0);
    if(!Number.isFinite(amount))throw Error('Invalid saved IPD drug-use total');
    const supplies=text(raw.medicalsupplies)==='Y',ned=!supplies&&text(raw.edned)==='1';
    const birth=raw.patientdob instanceof Date?raw.patientdob.toISOString():text(raw.patientdob);
    if(!ages.has(birth))ages.set(birth,nativeDrugUseAge(raw.patientdob,now));
    return Object.fromEntries([
      ...['hn','an','patientnameTH','rightnameTH','wardname','orderitemcode','orderitemname','instructioncode','frequencycode'].map(key=>[key,text(raw[key])]),
      ['patientdob',ages.get(birth)],
      ['orderqty',`${nativeInteger(raw.orderqty)} ${text(raw.orderunitcode)}`.trimEnd()],
      ['ed',supplies||ned?0:amount],['ned',ned?amount:0],['etc',supplies?amount:0],
      ['medicalsupplies',supplies?'เวชภัณฑ์ไม่ใช่ยา':'ยา'],
    ]);
  });
  const first=rows[0],patient=first?Object.fromEntries(['hn','an','patientnameTH','patientdob','rightnameTH','wardname'].map(key=>[key,first[key]])):null;
  const totals=rows.reduce((total,row)=>({ed:total.ed+row.ed,ned:total.ned+row.ned,etc:total.etc+row.etc}),{ed:0,ned:0,etc:0});
  totals.total=totals.ed+totals.ned+totals.etc;
  const snapshot=createHash('sha256').update(JSON.stringify({filters,patient,rows:rows.map(row=>JSON.stringify(row)).sort()})).digest('base64url');
  return {filters,patient,rows,totals,snapshot};
}
function createIpdDrugUseReader(query){
  return {async getIpdDrugUseReport(filters,now=new Date()){
    return assembleDrugUse((await query(drugUseSql(filters.year),{an:filters.an})).recordset,filters,now);
  }};
}
module.exports={years,drugUseSql,nativeDrugUseAge,assembleDrugUse,createIpdDrugUseReader};
