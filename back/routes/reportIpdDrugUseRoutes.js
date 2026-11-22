const express=require('express');
const {years}=require('../services/reportIpdDrugUse');
function drugUseFilters(input,exporting=false){
  if(!input||Object.keys(input).some(key=>!['an','year',...(exporting?['snapshot']:[])].includes(key))
    ||typeof input.an!=='string'||!/^[A-Za-z0-9-]{1,32}$/.test(input.an)
    ||!years.some(year=>year.value===input.year)
    ||(exporting&&(typeof input.snapshot!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(input.snapshot))))return null;
  return {an:input.an,year:input.year};
}
function reportIpdDrugUseRoutes(repository){
  const router=express.Router();
  router.get('/options',(req,res)=>{
    if(Object.keys(req.query).length)return res.status(400).json({message:'เงื่อนไขปีไม่ถูกต้อง'});
    res.json({years});
  });
  router.get('/rows',async(req,res,next)=>{
    const filters=drugUseFilters(req.query);
    if(!filters)return res.status(400).json({message:'กรุณากรอก AN และเลือกปีให้ถูกต้อง'});
    try{res.json(await repository.getIpdDrugUseReport(filters));}catch(error){next(error);}
  });
  router.post('/pdf',async(req,res,next)=>{
    const filters=drugUseFilters(req.body,true);
    if(!filters)return res.status(400).json({message:'กรุณาค้นหารายการผู้ป่วยก่อน Print'});
    try{
      const now=new Date(),data=await repository.getIpdDrugUseReport(filters,now);
      if(data.snapshot!==req.body.snapshot)return res.status(409).json({message:'ข้อมูลรายงานเปลี่ยนแปลง กรุณากด Search ใหม่ก่อน Print'});
      if(!data.rows.length)return res.status(404).json({message:'ไม่พบข้อมูลการใช้ยาของ AN นี้'});
      const {buffer,pageCount}=await require('../services/reportIpdDrugUsePdf').createIpdDrugUsePdf(data,now);
      res.type('pdf').set({'Content-Disposition':'attachment; filename="IPD-Drug-Use-Report.pdf"',
        'X-Report-Pages':String(pageCount),'X-Report-Rows':String(data.rows.length),
        'Access-Control-Expose-Headers':'X-Report-Pages, X-Report-Rows'}).send(buffer);
    }catch(error){next(error);}
  });
  router.use((error,_req,res,next)=>{
    if(error.code==='ETIMEOUT')return res.status(504).json({message:'การรวมประวัติการใช้ยาใช้เวลาเกินกำหนด กรุณาลองใหม่'});
    if(error.number===208||error.originalError?.info?.number===208)
      return res.status(503).json({message:'ไม่พบตารางข้อมูลของปีที่เลือก กรุณาตรวจสอบฐานข้อมูลสำรองบนเซิร์ฟเวอร์'});
    next(error);
  });
  return router;
}
module.exports={drugUseFilters,reportIpdDrugUseRoutes};
