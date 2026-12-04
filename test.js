import test from 'node:test';
import assert from 'node:assert/strict';
import {optimize} from './public/optimizer.js';
test('directed travel times, depot returns and fleet coverage',()=>{
 const m=[[0,8,2,1,4],[2,0,3,7,8],[6,4,0,1,2],[1,3,2,0,4],[7,3,9,1,0]];
 for(let v=1;v<5;v++){
 const {standard,best}=optimize(m,v);
 assert(best.score<=standard.score);assert.equal(best.routes.length,v);
 assert.deepEqual(best.routes.flatMap(r=>r.slice(1,-1)).sort(),[1,2,3,4]);
 best.routes.forEach(r=>{assert.equal(r[0],0);assert.equal(r.at(-1),0)});
 }
});
test('reject disconnected stops and excess vehicles',()=>{
 assert.throws(()=>optimize([[0,null],[2,0]],1));assert.throws(()=>optimize([[0,2],[2,0]],2));
});
