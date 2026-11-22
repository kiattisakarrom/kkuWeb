// Synthetic source only. Importing this file never loads a database driver.
const {assembleDrugUse}=require('../back/services/reportIpdDrugUse');
function drugUseFixture(filters,now=new Date()){
  const count=filters.an==='QA-EMPTY'?0:filters.an==='QA-LONG'?5000:24;
  return assembleDrugUse(Array.from({length:count},(_,i)=>({
    hn:'QA-HN1',an:filters.an,patientnameTH:'ผู้ป่วยจำลองสำหรับทดสอบ',patientdob:'2000-01-01',
    rightnameTH:'สิทธิ์ทดสอบ',wardname:'[W1] หอจำลอง',orderitemcode:`D${String(i).padStart(4,'0')}`,
    orderitemname:`${i>=count-4?'เวชภัณฑ์':'ยา'}ทดสอบ ${String(i).padStart(4,'0')}${filters.year==='current'?'':' (ปีสำรอง)'}`,
    orderqty:25.5,orderunitcode:'TAB',instructioncode:'PO',frequencycode:i%2?'BID':'TID',
    medicalsupplies:i>=count-4?'Y':'N',edned:i%2?'1':'0',totalprice:i>=count-4?30:i%2?20.25:10.5,
  })),filters,now);
}
module.exports={drugUseFixture};
