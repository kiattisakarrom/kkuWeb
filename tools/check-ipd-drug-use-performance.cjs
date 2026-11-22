// Read-only MSSQL parity/performance check. Choose one recent AN whose saved
// detail history includes an earlier month. Never print patient identifiers.
const path=require('node:path');
const {createHash}=require('node:crypto');
const {performance}=require('node:perf_hooks');
require('../back/node_modules/dotenv').config({path:path.join(__dirname,'../back/.env')});
const sql=require('../back/node_modules/mssql');
const config=require('../back/config/dbConfig');
const {drugUseSql}=require('../back/services/reportIpdDrugUse');
const digest=rows=>createHash('sha256').update(JSON.stringify(rows.map(row=>JSON.stringify(row)).sort())).digest('hex');
(async()=>{
  const pool=new sql.ConnectionPool({...config,connectionTimeout:5000,requestTimeout:120000,pool:{max:1,min:0}});
  pool.on('error',()=>{});
  try{
    await pool.connect();
    const selected=await pool.request().query(`SELECT TOP 1 pd.an FROM dbo.prescriptiondetail pd
      WHERE pd.ordercreatedate >= '20261001' AND pd.ordercreatedate < '20261103'
        AND pd.an IS NOT NULL AND pd.an<>'' AND EXISTS (
          SELECT 1 FROM dbo.prescriptiondetail old WHERE old.an=pd.an AND old.ordercreatedate<'20260901')
      ORDER BY pd.ordercreatedate DESC;`);
    const an=selected.recordset[0]?.an;
    if(!an){console.log(JSON.stringify({foundMultiMonthAn:false}));return;}
    const span=await pool.request().input('an',sql.VarChar(32),an).query(`SELECT DATEDIFF(day,MIN(ordercreatedate),MAX(ordercreatedate)) AS days,COUNT_BIG(*) AS details FROM dbo.prescriptiondetail WHERE an=@an;`);
    const timings=[];
    for(const [name,text] of [['native',drugUseSql('current').replace(/\s*OPTION \(RECOMPILE\);$/,';')],['current',drugUseSql('current')]]){
      const start=performance.now(),result=await pool.request().input('an',sql.VarChar(32),an).query(text);
      timings.push({name,ms:Math.round(performance.now()-start),rows:result.recordset.length,digest:digest(result.recordset)});
    }
    console.log(JSON.stringify({foundMultiMonthAn:true,historyDays:span.recordset[0].days,sourceDetails:span.recordset[0].details,timings,sameRows:timings[0].digest===timings[1].digest}));
  }catch(error){console.log(JSON.stringify({success:false,code:error.code||error.name}));process.exitCode=1;}
  finally{await pool.close();}
})().catch(error=>{console.log(JSON.stringify({success:false,code:error.code||error.name}));process.exitCode=1;});
