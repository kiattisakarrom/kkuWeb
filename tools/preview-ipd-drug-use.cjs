const path=require('node:path');
const express=require('../back/node_modules/express');
const {createApp}=require('../back/app');
const {drugUseFixture}=require('./ipd-drug-use-fixture.cjs');
const repository={
  getLoginOptions:async()=>({rooms:[{code:'001',name:'ห้องยา IPD — ข้อมูลจำลอง'}]}),
  findUser:async id=>id==='1'?{id:'1',password:'1',name:'ทดสอบข้อมูลจำลอง',positionName:'QA'}:null,
  getWards:async()=>[],getPatients:async()=>[],
  getIpdDrugUseReport:async(filters,now)=>drugUseFixture(filters,now),
};
const app=createApp({repository,jwtSecret:'ipd-drug-use-local-qa'}),dist=path.resolve(__dirname,'../front/dist');
app.use(express.static(dist));app.get('*',(_req,res)=>res.sendFile(path.join(dist,'index.html')));
app.listen(3111,'127.0.0.1',()=>console.log('Synthetic IPD drug-use QA: http://127.0.0.1:3111/ipd/reports/ipd-drug-use'));
