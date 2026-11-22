const fs=require('node:fs/promises');
const path=require('node:path');
const {drugUseFixture}=require('./ipd-drug-use-fixture.cjs');
const {createIpdDrugUsePdf}=require('../back/services/reportIpdDrugUsePdf');
(async()=>{
  const now=new Date('2026-11-02T03:00:00Z'),data=drugUseFixture({an:'QA1001',year:'current'},now);
  const output=path.resolve(__dirname,'../output/pdf');await fs.mkdir(output,{recursive:true});
  const report=await createIpdDrugUsePdf(data,now);
  await fs.writeFile(path.join(output,'ipd-drug-use-sample.pdf'),report.buffer);
  console.log(JSON.stringify({rows:data.rows.length,totals:data.totals,pages:report.pageCount}));
})().catch(error=>{console.error(error);process.exitCode=1;});
