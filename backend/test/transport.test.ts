import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiRequest, ApiError } from '../../frontend/shared/api/client';
test('encodes repeated query filters and returns the whole envelope',async()=>{
 const fetcher:typeof fetch=async(input,init)=>{assert.equal(String(input),'/api/v1/works?status=releasing&status=completed');assert.equal(init?.cache,'no-store');return Response.json({success:true,data:[],meta:{requestId:'test'}});};
 const result=await apiRequest('/works',{query:{status:['releasing','completed']},fetcher});assert.deepEqual(result.data,[]);
});
test('never converts upstream non-JSON failure to empty success',async()=>{
 await assert.rejects(apiRequest('/works',{fetcher:async()=>new Response('unavailable',{status:503})}),e=>e instanceof ApiError&&e.status===503);
});
