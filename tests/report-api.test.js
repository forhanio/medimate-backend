'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { reportQuery } = require('../src/validators/report.validator');
const { buildSummary } = require('../src/controllers/report.controller');
const { createReportRouter } = require('../src/routes/report.routes');
const express = require('express');
const http = require('node:http');
const PATIENT = '11111111-1111-4111-8111-111111111111';

async function runRequest({query = '', auth = true, owner = true, rows = []} = {}) {
  const app = express();
  app.use('/api/reports', createReportRouter({
    authMiddleware: (req,res,next) => auth ? (req.auth = {uid: 'test-firebase-uid'},next()) : res.status(401).json({success:false}),
    findUser: async () => ({ id:'22222222-2222-4222-8222-222222222222' }),
    repository: {
      findOwnedPatient: async () => owner ? ({ id:PATIENT, display_name:'Member' }) : null,
      recordedOutcomes: async () => rows,
    },
  }));
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/reports/outcomes?${query}`);
    return {status:response.status, body:await response.json(), cache:response.headers.get('cache-control')};
  } finally { await new Promise(resolve=>server.close(resolve)); }
}
const query = `patient_id=${PATIENT}&from=2026-11-01&to=2026-11-30`;
test('report validator accepts valid range', () => assert.equal(reportQuery.safeParse({patient_id:PATIENT,from:'2026-11-01',to:'2026-11-30'}).success,true));
test('invalid date rejected', () => assert.equal(reportQuery.safeParse({patient_id:PATIENT,from:'2026-02-30',to:'2026-03-01'}).success,false));
test('reversed dates rejected', () => assert.equal(reportQuery.safeParse({patient_id:PATIENT,from:'2026-12-01',to:'2026-11-01'}).success,false));
test('ownership field rejected', () => assert.equal(reportQuery.safeParse({patient_id:PATIENT,from:'2026-11-01',to:'2026-11-30',user_id:'hacker'}).success,false));
test('empty summary is not adherence percentage', () => { const result=buildSummary([],'2026-11-01','2026-11-30',PATIENT); assert.equal(result.total_recorded,0); assert.equal(Object.hasOwn(result,'adherence_percentage'),false); });
test('summary counts statuses and daily outcomes', () => { const r=buildSummary([{day:'2026-11-02',status:'TAKEN',count:2},{day:'2026-11-02',status:'SKIPPED',count:1},{day:'2026-11-03',status:'MISSED',count:1}], '2026-11-01','2026-11-30',PATIENT); assert.equal(r.taken,2); assert.equal(r.missed,1); assert.equal(r.skipped,1); assert.equal(r.total_recorded,4); assert.equal(r.daily.length,2); });
test('unauthenticated request is 401',async()=>assert.equal((await runRequest({query,auth:false})).status,401));
test('unowned patient is hidden',async()=>assert.equal((await runRequest({query,owner:false})).status,404));
test('valid request returns recorded-only summary with no-store',async()=>{const r=await runRequest({query}); assert.equal(r.status,200);assert.equal(r.body.data.basis,'RECORDED_OUTCOMES_ONLY');assert.equal(r.cache,'no-store');});
test('invalid report query is 400',async()=>assert.equal((await runRequest({query:'from=bad'})).status,400));
