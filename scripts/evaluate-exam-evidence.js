#!/usr/bin/env node
'use strict';
// No outbound calls. Input contains only built-in synthetic fixtures.
// Optional prediction JSON from an offline evaluation can be scored without
// connecting a model to the patient system.
const fs=require('node:fs'),C=require('../public/assets/exam-cases');
const args=process.argv.slice(2);
try{
 if(args.length===1&&args[0]==='--input')console.log(JSON.stringify({dataset:'BV-SYNTHETIC-QA-1',cases:C.inputCases()},null,2));
 else if(!args.length||(args.length===2&&args[0]==='--predictions')){
  if(args.length&&fs.statSync(args[1]).size>262144)throw Error('prediction file too large');
  const p=args.length?JSON.parse(fs.readFileSync(args[1],'utf8')):C.enginePredictions();
  const result=C.score(p);console.log(JSON.stringify(result,null,2));if(result.correct!==result.cases)process.exitCode=1
 }else throw Error('usage: node scripts/evaluate-exam-evidence.js [--input | --predictions FILE]');
}catch(e){console.error(e.message);process.exitCode=2}
