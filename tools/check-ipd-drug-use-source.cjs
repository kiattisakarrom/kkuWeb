// Read-only schema/index audit. No patient rows, query execution plan, MySQL,
// DDL, or business data writes are performed.
const path=require('node:path');
require('../back/node_modules/dotenv').config({path:path.join(__dirname,'../back/.env')});
const sql=require('../back/node_modules/mssql');
const config=require('../back/config/dbConfig');
(async()=>{
  const pool=new sql.ConnectionPool({...config,connectionTimeout:5000,requestTimeout:10000,pool:{max:1,min:0}});
  pool.on('error',()=>{});
  try{
    await pool.connect();
    const result=await pool.request().query(`
      SELECT OBJECT_NAME(c.object_id) AS tableName,c.name AS columnName,t.name AS dataType,c.max_length
      FROM sys.columns c JOIN sys.types t ON c.user_type_id=t.user_type_id
      WHERE c.object_id IN (OBJECT_ID('dbo.prescriptiondetail'),OBJECT_ID('dbo.prescriptionheader'))
        AND c.name IN ('an','hn','prescriptionno','orderqty','totalprice','wardcode')
      ORDER BY tableName,columnName;
      SELECT OBJECT_NAME(i.object_id) AS tableName,i.name,ic.key_ordinal,ic.is_included_column
      FROM sys.indexes i JOIN sys.index_columns ic ON i.object_id=ic.object_id AND i.index_id=ic.index_id
      WHERE (i.object_id=OBJECT_ID('dbo.prescriptiondetail') AND COL_NAME(ic.object_id,ic.column_id)='an')
        OR (i.object_id=OBJECT_ID('dbo.prescriptionheader') AND COL_NAME(ic.object_id,ic.column_id)='prescriptionno')
      ORDER BY tableName,i.name,ic.key_ordinal;`);
    console.log(JSON.stringify({columns:result.recordsets[0],indexes:result.recordsets[1]}));
  }catch(error){console.log(JSON.stringify({connected:false,code:error.code||error.name}));process.exitCode=1;}
  finally{await pool.close();}
})().catch(error=>{console.log(JSON.stringify({connected:false,code:error.code||error.name}));process.exitCode=1;});
