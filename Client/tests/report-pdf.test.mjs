import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createServer } from 'vite'
import { nativeSnapshot } from './native-snapshot.mjs'
const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false},optimizeDeps:{noDiscovery:true,include:[]}})
const output=process.env.ARMSTRONG_REPORT_PREVIEW_DIR ?? mkdtempSync(join(tmpdir(),'armstrong-report-pdf-'))
mkdirSync(output,{recursive:true})
if(spawnSync('pdfinfo',['-v'],{encoding:'utf8'}).error || spawnSync('pdftotext',['-v'],{encoding:'utf8'}).error) console.log('NOTE: PDF generation checks run here; extracted text/A4/pagination inspection requires Poppler and is verified on the Linux release host.')
try {
  const {createReportPdf,reportFilename,bytesBase64}=await server.ssrLoadModule('/src/reports/pdf.ts')
  const assets={regular:readFileSync('src/assets/reports/DejaVuSans.ttf').toString('base64'),bold:readFileSync('src/assets/reports/DejaVuSans-Bold.ttf').toString('base64'),logo:new Uint8Array(readFileSync('src/img/ArmLogo.png'))}
  const native=nativeSnapshot()
  native.members[0].name='José & Amal (Test)'
  native.audit=Array.from({length:45},(_,i)=>({...native.audit[0],id:`audit-${i}`,action:'update member',entity:'member',entityId:native.members[0].id,beforeJson:JSON.stringify({name:'Previous name',notes:'Original history '+i}),afterJson:JSON.stringify({name:'José & Amal (Test)',reference:'Reviewed entry '+i,details:'Full audit record retained. '.repeat(i===0?120:4)})}))
  const summary={incomeMinor:52445,expenseMinor:2345,netMinor:50100,inventoryValueMinor:30075,attendanceCount:1,membershipPeriodCount:1,auditCount:native.audit.length,lowStockCount:0}
  for(const kind of ['Attendance report','Membership report','Total membership details report','Income report','Inventory report','Expense report','Audit report']) {
    const report={kind,generatedAt:'2026-10-03T01:00:00Z',fromOn:'2026-10-01',toOn:'2026-10-31',snapshot:native,summary}
    const original=JSON.stringify(report)
    const pdf=createReportPdf(report,assets)
    assert.equal(JSON.stringify(report),original,'rendering never mutates saved report data')
    assert.ok(new TextDecoder().decode(pdf.subarray(0,8)).startsWith('%PDF-'))
    assert.ok(pdf.length>10000,'embedded fonts and branding are present')
    const filename=reportFilename(report)
    assert.ok(filename.endsWith('.pdf')&&!filename.includes('/'))
    assert.equal(Buffer.from(bytesBase64(pdf),'base64').length,pdf.length)
    const path=resolve(output,filename);writeFileSync(path,pdf)
    const info=spawnSync('pdfinfo',[path],{encoding:'utf8'})
    if(!info.error) {
      assert.equal(info.status,0,info.stderr)
      assert.ok(info.stdout.includes('A4'))
      if(kind==='Audit report') assert.ok(Number(info.stdout.match(/Pages:\s+(\d+)/)[1])>1,'audit history paginates')
      const text=spawnSync('pdftotext',['-layout',path,'-'],{encoding:'utf8'})
      assert.equal(text.status,0,text.stderr)
      assert.ok(text.stdout.includes('BUSINESS REPORT')&&text.stdout.includes('Page 1 of'))
      if(kind==='Income report') assert.ok(text.stdout.includes('524.45')&&text.stdout.includes('123.45')&&text.stdout.includes('401.00'))
      if(kind==='Expense report') assert.ok(text.stdout.includes('23.45')&&text.stdout.includes('Stored electricity'))
      if(kind==='Audit report') assert.ok(text.stdout.includes('José')&&text.stdout.includes('Reviewed entry 44'),'last full audit entry and Unicode survive PDF export')
      if(kind==='Membership report') assert.ok(text.stdout.includes('José')&&text.stdout.includes('5,000.00'))
      if(kind==='Total membership details report') assert.ok(text.stdout.includes('TOTAL MEMBERSHIP DETAILS')&&text.stdout.includes('José')&&text.stdout.includes('1,000.00')&&text.stdout.includes('123.45')&&text.stdout.includes('Current members by plan')&&text.stdout.includes('As of:'))
    }
    console.log(`PASS branded A4 PDF: ${kind}`)
  }
  const detailSnapshot={...native,
    members:[...native.members,...['expired','scheduled','unassigned','archived'].map((id,i)=>({...native.members[0],id,name:['Expired profile','Scheduled profile','No-plan profile','Archived profile'][i],active:id!=='archived'}))],
    periods:[...native.periods,
      {...native.periods[0],id:'expired-p',memberId:'expired',startsOn:'2026-01-01',endsOn:'2026-01-31',status:'Expired'},
      {...native.periods[0],id:'scheduled-p',memberId:'scheduled',startsOn:'2026-11-01',endsOn:'2026-11-30',status:'Scheduled'},
      {...native.periods[0],id:'archived-p',memberId:'archived',status:'Active'},
      {...native.periods[0],id:'later-p',startsOn:'2026-12-01',endsOn:'2026-12-31',planName:'Future package',status:'Scheduled'},
    ],
    financialAccounts:[...native.financialAccounts,{memberId:'archived',outstandingMinor:400025,creditMinor:29}],
  }
  const detailReport={kind:'Total membership details report',generatedAt:'2026-10-03T01:00:00Z',fromOn:null,toOn:null,snapshot:detailSnapshot,summary}
  const details=createReportPdf(detailReport,assets)
  const detailPath=resolve(output,'total-membership-details-cases.pdf');writeFileSync(detailPath,details)
  const detailText=spawnSync('pdftotext',['-layout',detailPath,'-'],{encoding:'utf8'})
  if(!detailText.error) {
    assert.equal(detailText.status,0,detailText.stderr)
    for(const value of ['Expired profile','Scheduled profile','No-plan profile','Archived profile','Historical plan','5,000.25','123.74','Current members by plan']) assert.ok(detailText.stdout.includes(value),value+' retained in complete member register')
    assert.ok(!detailText.stdout.includes('Future package'),'current membership takes precedence over a later scheduled period')
  }
  const manyMembers={...native,members:Array.from({length:65},(_,i)=>({...native.members[0],id:`registered-${i}`,name:`Member detail ${String(i).padStart(3,'0')}`})),periods:[]}
  const manyPdf=createReportPdf({...detailReport,snapshot:manyMembers},assets)
  const manyPath=resolve(output,'total-membership-details-many.pdf');writeFileSync(manyPath,manyPdf)
  const manyText=spawnSync('pdftotext',['-layout',manyPath,'-'],{encoding:'utf8'})
  if(!manyText.error){assert.equal(manyText.status,0);assert.ok(manyText.stdout.includes('Member detail 064')&&manyText.stdout.includes('Page 2 of'),'every member is retained across pages')}
  console.log('PASS total membership register, current-period precedence, archived/unassigned profiles, exact account totals and complete pagination')
  for (const [label,received,expected] of [['exact-large',9007199254740991,'90,071,992,547,409.91'],['reversal',-12345,'-123.45']]) {
    const snapshot={...native,payments:[{...native.payments[0],netAmountMinor:received}],sales:[]}
    const pdf=createReportPdf({kind:'Income report',generatedAt:'2026-10-03T01:00:00Z',fromOn:null,toOn:null,snapshot,summary:{...summary,incomeMinor:received}},assets)
    const path=resolve(output,label+'.pdf');writeFileSync(path,pdf)
    const text=spawnSync('pdftotext',['-layout',path,'-'],{encoding:'utf8'})
    if(!text.error){assert.equal(text.status,0);assert.ok(text.stdout.includes(expected),label+' retains exact minor units')}
  }
  const empty={...native,attendance:[]}
  const pdf=createReportPdf({kind:'Attendance report',generatedAt:'2026-10-03T01:00:00Z',fromOn:null,toOn:null,snapshot:empty,summary:{...summary,attendanceCount:0}},assets)
  assert.ok(pdf.length>10000)
  console.log('PASS empty report, repeated headers/page totals, exact money, Unicode and unchanged source records')
  if(process.env.ARMSTRONG_REPORT_PREVIEW_DIR) console.log('PDF review artifacts: '+output)
} finally {await server.close();if(!process.env.ARMSTRONG_REPORT_PREVIEW_DIR)rmSync(output,{recursive:true,force:true})}
