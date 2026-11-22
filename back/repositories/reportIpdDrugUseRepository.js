// Shared lazy report pool: 120s queries, max 3 connections; never uses the
// interactive patient/login pool or a MySQL connection.
const query=require('./requisitionMssqlSource');
const {createIpdDrugUseReader}=require('../services/reportIpdDrugUse');
module.exports=createIpdDrugUseReader(query);
