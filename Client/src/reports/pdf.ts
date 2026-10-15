import { jsPDF } from 'jspdf'
import { autoTable, type RowInput } from 'jspdf-autotable'
import { desktopMembers } from '../desktop/adapter'
import type { ReportDocument } from '../desktop/api'
import regularFontUrl from '../assets/reports/DejaVuSans.ttf?url'
import boldFontUrl from '../assets/reports/DejaVuSans-Bold.ttf?url'
import logoUrl from '../img/ArmLogo.png'

export interface ReportAssets { regular: string; bold: string; logo?: Uint8Array }
export function bytesBase64(bytes: Uint8Array): string {
  let text = ''
  for (let i=0; i<bytes.length; i+=8192) text += String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(text)
}
let assetsPromise: Promise<ReportAssets> | null = null
export function loadReportAssets(): Promise<ReportAssets> {
  if (!assetsPromise) assetsPromise = Promise.all([regularFontUrl,boldFontUrl,logoUrl].map(async url => {
    const response = await fetch(url)
    if (!response.ok) throw new Error('Could not load the report design. Reopen Reports and try again.')
    return new Uint8Array(await response.arrayBuffer())
  })).then(([regular,bold,logo])=>({regular:bytesBase64(regular),bold:bytesBase64(bold),logo})).catch(error=>{assetsPromise=null;throw error})
  return assetsPromise
}
const amount = (minor: number | bigint) => {
  if (typeof minor === 'number' && !Number.isSafeInteger(minor)) throw new Error('The report amount exceeds the supported exact range.')
  const value = BigInt(minor), absolute = value < 0n ? -value : value
  return `${value < 0n ? '-' : ''}${new Intl.NumberFormat('en-LK').format(absolute / 100n)}.${String(absolute % 100n).padStart(2,'0')}`
}
const day = (value: string | null) => value ? new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z')) : 'All dates'
const instant = (value: string) => value ? new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Colombo',hour12:false}).format(new Date(value)) : '—'
const pretty = (value: string | null | undefined) => {
  if (!value) return '—'
  try { return JSON.stringify(JSON.parse(value),null,2) } catch { return value }
}
export function reportFilename(report: ReportDocument) {
  const kind = report.kind.replace(/ report$/,'').replace(/[^a-zA-Z0-9-]/g,'-')
  if (report.kind === 'Total membership details report') return `ArmStrong-Total-membership-details-${report.snapshot.today}.pdf`
  const dates = report.fromOn || report.toOn ? `${report.fromOn ?? 'start'}-to-${report.toOn ?? 'latest'}` : 'All-dates'
  return `ArmStrong-${kind}-${dates}.pdf`
}
function reportContent(report: ReportDocument) {
  const s = report.snapshot
  const member = (id: string) => `${s.members.find(m=>m.id===id)?.name ?? 'Removed member'}\n${id}`
  let headers: string[]
  let rows: RowInput[]
  let metrics: [string,string][]
  let note: string
  let moneyColumns: number[] = []
  let statusSummary: { headings: string[]; values: string[] } | undefined
  let planSummary: string[][] | undefined
  switch (report.kind) {
    case 'Attendance report':
      headers=['Business date','Member','Time (Colombo)','Type','Source','Record status']
      rows=s.attendance.map(a=>[day(a.businessOn),`${a.name}\n${a.memberId}`,instant(a.occurredAt),a.type,a.source,a.voidsId ? `Voids ${a.voidsId}` : 'Saved'])
      metrics=[['Saved records',String(s.attendance.length)],['Members',String(new Set(s.attendance.map(a=>a.memberId)).size)],['Date basis','Asia/Colombo']]
      note='All saved attendance records in the selected business dates, including correction entries. Times use Asia/Colombo.'
      break
    case 'Membership report':
      headers=['Member','Membership plan','Start date','Last valid day','Period fee (LKR)','Status today']
      rows=s.periods.map(p=>[member(p.memberId),p.planName,day(p.startsOn),day(p.endsOn),amount(p.priceMinor),p.status])
      moneyColumns=[4]
      metrics=[['Membership periods',String(s.periods.length)],['Members',String(new Set(s.periods.map(p=>p.memberId)).size)],['Period fees (LKR)',amount(s.periods.reduce((sum,p)=>sum+BigInt(p.priceMinor),0n))]]
      note='Includes periods overlapping the selected dates. Last valid day is inclusive; status is as of today. Period fees are agreed fees, not cash collected.'
      break
    case 'Total membership details report': {
      const members = desktopMembers(s,true).sort((a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:'base',numeric:true}) || a.id.localeCompare(b.id))
      const accounts = new Map(s.financialAccounts.map(account=>[account.memberId,account]))
      const current = members.filter(m=>m.active !== false)
      const count = (status: string) => current.filter(m=>m.status===status).length
      const sumBalance = (field: 'outstandingMinor' | 'creditMinor') => members.reduce((total,m)=>total+BigInt(accounts.get(m.id)?.[field] ?? 0),0n)
      headers=['Member / ID','Contact','Joined','Membership plan','Valid from / until','Status','Period fee (LKR)','Account due (LKR)','Credit (LKR)']
      rows=members.map(m=>{
        const period=s.periods.find(p=>p.memberId===m.id && p.startsOn===m.membershipStartsOn && p.endsOn===m.expiry)
        const account=accounts.get(m.id)
        return [`${m.name}\n${m.id}`,[m.phone,m.email].filter(Boolean).join('\n') || '—',day(m.joinedAt),m.plan,period ? `${day(period.startsOn)}\n${day(period.endsOn)}` : '—',m.status,period ? amount(period.priceMinor) : '—',amount(account?.outstandingMinor ?? 0),amount(account?.creditMinor ?? 0)]
      })
      moneyColumns=[6,7,8]
      metrics=[['Members on file',String(members.length)],['Active memberships',String(count('Active')+count('Expiring'))],['Total account dues (LKR)',amount(sumBalance('outstandingMinor'))]]
      statusSummary={headings:['Expiring soon','Expired','Scheduled','No membership','Archived','Account credit (LKR)'],values:[String(count('Expiring')),String(count('Expired')),String(count('Scheduled')),String(count('No membership')),String(members.filter(m=>m.active===false).length),amount(sumBalance('creditMinor'))]}
      const plans=new Map<string, {total:number;active:number;expired:number;scheduled:number}>()
      for(const m of current) {
        const row=plans.get(m.plan) ?? {total:0,active:0,expired:0,scheduled:0}
        row.total++;if(m.status==='Active'||m.status==='Expiring')row.active++;if(m.status==='Expired')row.expired++;if(m.status==='Scheduled')row.scheduled++
        plans.set(m.plan,row)
      }
      planSummary=[...plans].sort(([a],[b])=>a.localeCompare(b)).map(([name,row])=>[name,String(row.total),String(row.active),String(row.expired),String(row.scheduled)])
      note='All members on file, including archived profiles, as of today; date filters do not restrict this register. Active includes expiring memberships. Dues and credit are current account totals for listed members, including other invoices. Agreed period fees are not cash collected.'
      break
    }
    case 'Income report':
      headers=['Business date','Source','Member / reference','Method','Status','Received (LKR)']
      rows=[...s.payments.map(p=>[day(p.businessOn),'Member payment',`${p.memberName}\n${p.receiptNumber}`,p.method,p.status,amount(p.netAmountMinor)]),...s.sales.map(sale=>[day(sale.businessOn),'Retail sale',`${sale.items.map(i=>`${i.name} × ${i.quantity}`).join(', ')}\n${sale.id}`,sale.method,'Saved',amount(sale.totalMinor)])]
      moneyColumns=[5]
      metrics=[['Total received (LKR)',amount(report.summary.incomeMinor)],['Payment records',String(s.payments.length)],['Retail sales',String(s.sales.length)]]
      note='Received payments less reversals posted within the selected business dates, plus retail sales. Invoices, renewals and allocations do not add cash.'
      break
    case 'Inventory report':
      headers=['Product / SKU','Stock','Unit cost (LKR)','Unit price (LKR)','Stock value (LKR)','Reorder level']
      rows=s.products.map(p=>[`${p.name}\n${p.sku}`,String(p.stock),amount(p.costMinor),amount(p.priceMinor),amount(BigInt(p.costMinor)*BigInt(p.stock)),`${p.reorderLevel}${p.stock<=p.reorderLevel ? ' · LOW STOCK' : ''}`])
      moneyColumns=[2,3,4]
      metrics=[['Inventory value (LKR)',amount(report.summary.inventoryValueMinor)],['Products',String(s.products.length)],['Low-stock products',String(report.summary.lowStockCount)]]
      note='Current stock at the time of export, regardless of the selected date range. Stock value uses saved unit cost.'
      break
    case 'Expense report':
      headers=['Business date','Description / history','Category','Method','Original (LKR)','Effective (LKR)','Status']
      rows=s.expenses.map(e=>[day(e.businessOn),[e.title,`Recorded by: ${e.actor}`,e.voidReason ? `Void: ${e.voidReason}\n${e.voidedBy ?? ''} ${e.voidedAt ? instant(e.voidedAt) : ''}` : '',e.reversesId ? `Reverses: ${e.reversesId}` : ''].filter(Boolean).join('\n'),e.category,e.method,amount(e.amountMinor),amount(e.effectiveAmountMinor),e.status])
      moneyColumns=[4,5]
      metrics=[['Effective expenses (LKR)',amount(report.summary.expenseMinor)],['Saved records',String(s.expenses.length)],['Voided records',String(s.expenses.filter(e=>e.status==='Voided').length)]]
      note='Totals use effective expenses and exclude voided records. Original amounts, void reasons and reversal references remain visible for review.'
      break
    case 'Audit report':
      headers=['Time (Colombo)','Action','Entity / reference','Recorded by','Before','After']
      rows=s.audit.map(a=>[instant(a.timestamp),a.action,`${a.entity}\n${a.entityId}\nAudit: ${a.id}`,a.user,pretty(a.beforeJson),pretty(a.afterJson)])
      metrics=[['Recorded changes',String(s.audit.length)],['Recorded by',String(new Set(s.audit.map(a=>a.user)).size)],['Date basis','Asia/Colombo']]
      note='Immutable saved audit history within the selected Colombo dates. Before and after values are reproduced from the saved records.'
      break
    default: throw new Error('Select one of the seven supported reports.')
  }
  return {headers,rows,metrics,note,moneyColumns,statusSummary,planSummary}
}
export function createReportPdf(report: ReportDocument, assets: ReportAssets): Uint8Array {
  const content = reportContent(report)
  const landscape = report.kind !== 'Inventory report'
  const doc = new jsPDF({orientation:landscape?'landscape':'portrait',unit:'pt',format:'a4',compress:true,putOnlyUsedFonts:true})
  doc.addFileToVFS('Report-Regular.ttf',assets.regular)
  doc.addFont('Report-Regular.ttf','Report','normal')
  doc.addFileToVFS('Report-Bold.ttf',assets.bold)
  doc.addFont('Report-Bold.ttf','Report','bold')
  doc.setFont('Report','normal')
  doc.setProperties({title:`${report.snapshot.profile.name} — ${report.kind}`,subject:report.kind === 'Total membership details report' ? `All members as of ${day(report.snapshot.today)}` : `${day(report.fromOn)} to ${day(report.toOn)}`,author:report.snapshot.profile.name,creator:'ArmStrong Fitness'})
  const width=doc.internal.pageSize.getWidth(), height=doc.internal.pageSize.getHeight()
  const margin=32, available=width-margin*2
  const period = report.kind === 'Total membership details report' ? day(report.snapshot.today) : report.fromOn || report.toOn ? `${report.fromOn ? day(report.fromOn) : 'Beginning'} — ${report.toOn ? day(report.toOn) : 'Latest'}` : 'All recorded dates'
  const header = () => {
    doc.setFillColor(19,22,25);doc.rect(0,0,width,88,'F')
    doc.setFillColor(232,165,35);doc.rect(0,88,width,3,'F')
    doc.setFont('Report','bold');doc.setFontSize(9);doc.setTextColor(235,181,72);doc.text('ARMSTRONG FITNESS  /  BUSINESS REPORT',margin,23)
    doc.setFontSize(21);doc.setTextColor(255,255,255);doc.text(report.kind.replace(' report','').toUpperCase(),margin,51)
    doc.setFont('Report','normal');doc.setFontSize(8);doc.setTextColor(204,208,211)
    const details=[report.snapshot.profile.name,report.snapshot.profile.location,report.snapshot.profile.phone,report.snapshot.profile.email].filter(Boolean).join('  ·  ')
    doc.text(doc.splitTextToSize(details,available-70).slice(0,2),margin,69)
    if(assets.logo) doc.addImage(assets.logo,'PNG',width-87,12,58,58,undefined,'FAST')
    doc.setTextColor(75,83,91);doc.setFontSize(8);doc.text(`${report.kind === 'Total membership details report' ? 'As of' : 'Period'}: ${period}`,margin,108)
    doc.text(`Generated: ${instant(report.generatedAt)} (Colombo)`,width-margin,108,{align:'right'})
  }
  header()
  const boxWidth=(available-20)/3
  content.metrics.forEach(([label,value],i)=>{
    const left=margin+i*(boxWidth+10)
    doc.setFillColor(247,248,250);doc.roundedRect(left,124,boxWidth,53,5,5,'F')
    doc.setFillColor(232,165,35);doc.rect(left,135,2,28,'F')
    doc.setFont('Report','normal');doc.setTextColor(98,106,114);doc.setFontSize(8);doc.text(label,left+12,142)
    doc.setFont('Report','bold');doc.setTextColor(28,33,38);doc.setFontSize(value.length>20?11:15);doc.text(value,left+12,163)
  })
  doc.setFont('Report','normal');doc.setFontSize(8);doc.setTextColor(98,106,114)
  const noteLines=doc.splitTextToSize(content.note,available)
  doc.text(noteLines,margin,194)
  let tableStartY=207+noteLines.length*10
  const columnStyles = Object.fromEntries(content.moneyColumns.map(i=>[i,{halign:'right' as const,cellWidth:report.kind==='Inventory report'?77:90}]))
  if(content.statusSummary) {
    autoTable(doc,{
      head:[content.statusSummary.headings],body:[content.statusSummary.values],startY:tableStartY,
      margin:{left:margin,right:margin},tableWidth:available,
      styles:{font:'Report',fontSize:9,cellPadding:7,textColor:[44,50,56],halign:'center'},
      headStyles:{fillColor:[246,240,225],textColor:[91,70,29],fontStyle:'bold',fontSize:8},
      bodyStyles:{fillColor:[250,250,251]},theme:'plain',
    })
    tableStartY=(doc as jsPDF & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+20
    Object.assign(columnStyles,{0:{cellWidth:126},1:{cellWidth:100},2:{cellWidth:66},3:{cellWidth:90},4:{cellWidth:91},5:{cellWidth:68},6:{halign:'right',cellWidth:76},7:{halign:'right',cellWidth:81},8:{halign:'right',cellWidth:available-698}})
  }
  if(report.kind==='Audit report') {
    Object.assign(columnStyles,{0:{cellWidth:91},1:{cellWidth:85},2:{cellWidth:133},3:{cellWidth:85},4:{cellWidth:191},5:{cellWidth:available-585}})
  }
  autoTable(doc,{
    head:[content.headers],
    body:content.rows.length ? content.rows : [[{content:'No records in the selected range.',colSpan:content.headers.length,styles:{halign:'center',textColor:[100,108,116],cellPadding:18}}]],
    startY:tableStartY,
    margin:{top:123,right:margin,bottom:43,left:margin},
    tableWidth:available,
    styles:{font:'Report',fontStyle:'normal',fontSize:content.statusSummary?7.5:8,cellPadding:content.statusSummary?6:7,overflow:'linebreak',valign:'top',textColor:[44,50,56],lineColor:[227,230,233],lineWidth:{bottom:0.35}},
    headStyles:{fillColor:[32,37,43],textColor:[255,255,255],fontStyle:'bold',fontSize:8,cellPadding:8},
    alternateRowStyles:{fillColor:[248,249,251]},
    columnStyles,
    rowPageBreak:'avoid',
    showHead:'everyPage',
    willDrawPage: data => {if(data.pageNumber>1) header()},
  })
  if(content.planSummary?.length) {
    let top=(doc as jsPDF & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+30
    if(top+90>height-43){doc.addPage();header();top=137}
    doc.setFont('Report','bold');doc.setTextColor(44,50,56);doc.setFontSize(11);doc.text('Current members by plan',margin,top)
    autoTable(doc,{
      head:[['Membership plan','Current members','Active / expiring','Expired','Scheduled']],body:content.planSummary,startY:top+12,
      margin:{top:123,left:margin,right:margin,bottom:43},tableWidth:available,
      styles:{font:'Report',fontSize:8,cellPadding:7,overflow:'linebreak',textColor:[44,50,56]},
      headStyles:{fillColor:[32,37,43],textColor:[255,255,255],fontStyle:'bold'},alternateRowStyles:{fillColor:[248,249,251]},
      rowPageBreak:'avoid',showHead:'everyPage',willDrawPage:data=>{if(data.pageNumber>1)header()},
    })
  }
  const pages=doc.getNumberOfPages()
  for(let page=1;page<=pages;page++) {
    doc.setPage(page);doc.setDrawColor(225,228,231);doc.setLineWidth(.5);doc.line(margin,height-31,width-margin,height-31)
    doc.setFont('Report','normal');doc.setFontSize(7);doc.setTextColor(112,119,126)
    doc.text('ArmStrong Fitness · '+report.kind,margin,height-17)
    doc.text(`Page ${page} of ${pages}`,width-margin,height-17,{align:'right'})
  }
  return new Uint8Array(doc.output('arraybuffer'))
}
