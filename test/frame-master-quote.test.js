'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {orderInput,quoteInput,quoteLines,quoteSnapshot}=require('../frame-master');
const request={requestId:'01234567-1234-1234-1234-012345678901',consentId:1,visit:2,product:{code:'BV-SAMPLE',rev:1},lens:'단초점',pdR:32,pdL:31,hR:20,hL:20,reviewed:true};
const row={id:3,no:'Q-SAMPLE',status:'발행',items:JSON.stringify([{cat:'렌즈',sku:'L',qty:1},{cat:'테',sku:'CL-M',name:'Sample frame',qty:1},{cat:'테',sku:'CL-L',name:'Two frames',qty:2}])};
test('quote source is optional, structured and explicitly reviewed',()=>{
 assert.deepEqual(orderInput(request),request);
 const src={id:3,line:1,reviewed:true};assert.deepEqual(orderInput({...request,sourceQuote:src}).sourceQuote,src);
 for(const invalid of [{...src,reviewed:false},{...src,line:-1},{...src,line:20},{...src,id:'3'},{...src,sku:'CL-M'}])assert.throws(()=>quoteInput(invalid));
});
test('quote snapshot preserves commercial SKU separate from registered combination',()=>{
 assert.deepEqual(quoteLines(row),[{line:1,sku:'CL-M',name:'Sample frame'}]);
 const src={id:3,line:1,reviewed:true};const snapshot=quoteSnapshot(row,src,request.product);
 assert.deepEqual(snapshot,{id:3,no:'Q-SAMPLE',status:'발행',line:1,sku:'CL-M',name:'Sample frame',productCode:'BV-SAMPLE',productRev:1,matchedByCode:false,reviewed:true});
 assert.throws(()=>quoteSnapshot(null,src,request.product));
 assert.throws(()=>quoteSnapshot(row,{...src,line:0},request.product));
 assert.throws(()=>quoteSnapshot(row,{...src,line:2},request.product));
});
