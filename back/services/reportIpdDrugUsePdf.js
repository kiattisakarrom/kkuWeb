const path=require('node:path');
const PDFDocument=require('@foliojs-fork/pdfkit');
const layout=require('../assets/reports/ipd-drug-use/layout.json');
const section=kind=>layout.sections.find(item=>item.kind===kind);
const collator=new Intl.Collator('en',{sensitivity:'accent',numeric:false});
// Crystal on Windows sorts these two type labels in this order (verified in
// the native export); ICU's en/Thai collation on Linux orders them differently.
const nativeTypeOrder={'เวชภัณฑ์ไม่ใช่ยา':0,'ยา':1};
const money=value=>Number(value).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function drugUsePrintGroups(rows){
  const groups=[];
  // Crystal groups by type, then drug code (not by displayed drug name).
  const ordered=[...rows].sort((a,b)=>(nativeTypeOrder[a.medicalsupplies]-nativeTypeOrder[b.medicalsupplies])||collator.compare(a.orderitemcode,b.orderitemcode));
  for(const row of ordered){
    let group=groups[groups.length-1];
    if(!group||group.label!==row.medicalsupplies){group={label:row.medicalsupplies,drugs:[]};groups.push(group);}
    let drug=group.drugs[group.drugs.length-1];
    if(!drug||collator.compare(drug.code,row.orderitemcode)!==0){drug={code:row.orderitemcode,name:row.orderitemname,rows:[]};group.drugs.push(drug);}
    drug.rows.push(row);
  }
  return groups;
}
function createIpdDrugUsePdf({rows,patient,totals},now=new Date()){
  return new Promise((resolve,reject)=>{
    const doc=new PDFDocument({size:[595,842],margin:0,autoFirstPage:false,info:{Title:'IPD Drug Use Report'}});
    const chunks=[];doc.on('data',chunk=>chunks.push(chunk));doc.on('error',reject);
    doc.registerFont('Regular',path.join(__dirname,'../assets/fonts/Sarabun-Regular.ttf'));
    doc.registerFont('Bold',path.join(__dirname,'../assets/fonts/Sarabun-Bold.ttf'));
    const left=layout.margins.left/20,right=595-layout.margins.right/20;
    const footerY=842-layout.margins.bottom/20-section('PageFooter').height/20;
    const text=(value,x,y,width,{size=11.5,bold=false,align='left',height=18}={})=>{
      const content=String(value??'');doc.font(bold?'Bold':'Regular').fontSize(size);
      while(size>7.5&&doc.widthOfString(content)>width){size-=0.25;doc.fontSize(size);}
      doc.text(content,x,y,{width,height,lineBreak:false,align,ellipsis:true});
    };
    const headerObjects=section('PageHeader').objects;
    const substitutions={wardname:patient?.wardname||'',patientnameTH:patient?.patientnameTH||'',patientdob:patient?.patientdob||'',hn:patient?.hn||'',an:patient?.an||'',rightnameTH:patient?.rightnameTH||''};
    const pages=[];let page,y;
    const newPage=()=>{
      page={first:pages.length===0,items:[]};pages.push(page);
      y=page.first?left+section('ReportHeader').height/20:left;
      page.headerY=y;y+=section('PageHeader').height/20;
    };
    newPage();
    for(const group of drugUsePrintGroups(rows)){
      let needsGroup=true;
      for(let i=0;i<group.drugs.length;i++){
        const drug=group.drugs[i];
        const minimum=(needsGroup?20.4:0)+18.75+18.8;
        if(y+minimum>footerY){newPage();needsGroup=true;}
        if(needsGroup){page.items.push({kind:'group',label:group.label,y});y+=20.4;needsGroup=false;}
        page.items.push({kind:'drug',name:drug.name,no:i+1,y});y+=18.75;
        for(const row of drug.rows){
          if(y+18.8>footerY){newPage();page.items.push({kind:'group',label:group.label,y});y+=20.4;page.items.push({kind:'drug',name:drug.name,no:i+1,y});y+=18.75;}
          page.items.push({kind:'row',row,y});y+=18.8;
        }
      }
    }
    if(y+section('ReportFooter').height/20>footerY)newPage();
    page.items.push({kind:'total',y});
    const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'medium',hourCycle:'h23'}).format(now);
    for(let index=0;index<pages.length;index++){
      const sheet=pages[index];doc.addPage();
      if(sheet.first)doc.image(path.join(__dirname,'../assets/reports/ipd-drug-use/header.png'),0,0,{width:595,height:left+section('ReportHeader').height/20});
      const headerY=sheet.headerY;
      doc.lineWidth(0.8).rect(left+0.6,headerY,557.4,78).stroke();
      for(const object of headerObjects.filter(item=>item.kind==='TextObject')){
        const value=object.text.replace(/\{IPDDrugUse\.(\w+)\}/g,(_,key)=>substitutions[key]||'');
        text(value,left+object.left/20,headerY+object.top/20,object.width/20,{size:11.5,bold:true,align:object.align==='HorizontalCenterAlign'?'center':'left'});
      }
      for(const item of sheet.items){
        if(item.kind==='group')text(`ประเภท : ${item.label}`,left+6,item.y,321,{bold:true});
        else if(item.kind==='drug'){
          text(`${item.no}.`,left+9.6,item.y,21.6,{align:'center'});
          text(item.name,left+33.6,item.y,462.6,{bold:true});
        }else if(item.kind==='row'){
          const positions=[['instructioncode',246,57.6],['frequencycode',304.8,57.6],['orderqty',363.6,61.2],['ed',425.4,45],['ned',471.6,46.2],['etc',519,39]];
          for(const [key,x,width] of positions)text(['ed','ned','etc'].includes(key)?money(item.row[key]):item.row[key],left+x,item.y,width,{bold:['ed','ned','etc'].includes(key),align:'center'});
        }else{
          for(const [n,label,key] of [[1,'ED (บาท) :','ed'],[2,'NED (บาท) :','ned'],[3,'รวมทั้งสิ้น (บาท) :','total']]){
            text(label,left+378,item.y+n*18,102,{bold:true,align:'right'});
            text(money(totals[key]),left+486,item.y+n*18,72,{bold:true});
          }
        }
      }
      doc.lineWidth(0.8).moveTo(left+0.6,footerY+0.55).lineTo(right-1,footerY+0.55).stroke();
      text(`เวลาพิมพ์ : ${stamp}`,left+6,footerY+6,400,{size:9});
      text(`หน้า : ${index+1} / ${pages.length}`,left+480,footerY+6,72,{size:9,align:'center'});
    }
    doc.on('end',()=>resolve({buffer:Buffer.concat(chunks),pageCount:pages.length}));doc.end();
  });
}
module.exports={drugUsePrintGroups,createIpdDrugUsePdf};
