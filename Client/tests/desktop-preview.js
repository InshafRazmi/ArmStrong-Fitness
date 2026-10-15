// Interactive development preview. Compiled only into the ui-smoke native build.
// Every fixture is saved through the normal authenticated/local-test native API.
(async()=>{
  if(window.__ARMSTRONG_PREVIEW_STARTED__)return;
  window.__ARMSTRONG_PREVIEW_STARTED__=true;
  document.title='ArmStrong Fitness — Feature test UI (sample records)';
  const invoke=window.__TAURI__.core.invoke;
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const snapshot=()=>invoke('foundation_snapshot');
  const operation=()=>crypto.randomUUID();
  const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
  async function until(check,label){for(let i=0;i<300;i++){if(check())return;await sleep(100)}throw new Error('Preview timed out: '+label)}
  const addDays=(day,offset)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};
  try {
    const auth=await invoke('desktop_auth_status');
    if(auth.configured || auth.requiresLogin || auth.authenticated)throw new Error('The feature preview requires its own unconfigured sample profile');
    let data=await snapshot();
    if(data.members.length===0) {
      if(data.plans.length || data.payments.length || data.periods.length || data.expenses.length)throw new Error('Preview seeding requires an empty sample database');
      await invoke('save_gym_profile',{input:{version:data.profile.version,name:'ArmStrong Fitness — Test UI',location:'Matale · sample records',phone:'0660000000',email:'preview@example.test',admissionMinor:150000,admissionVersion:data.profile.admissionVersion ?? null}});
      for(const [name,durationMonths,priceMinor] of [['Monthly',1,600000],['Quarterly',3,1500000],['Student',1,400000]])await invoke('save_plan',{input:{name,durationMonths,priceMinor,active:true}});
      await invoke('save_trainer',{input:{requestId:operation(),name:'Sample Trainer',phone:'0770000090',nic:'900000090V',salaryMinor:3000000,trainingFeeMinor:180000,active:true,nfcId:'TEST-STAFF-01'}});
      data=await snapshot();
      const trainer=data.trainers[0];
      const names=['Amal Perera','Nimali Silva','Kasun Fernando','Dinushi Senanayake','Ruwan Jayasinghe','Sachini Dias','Lahiru Wijesinghe','Tharushi Bandara','Nuwan Kumara','Sanduni Herath','Isuru Rajapaksha','Kavindi Rathnayake','Chamath Ekanayake','Piumi Samarasinghe','Dilan Abeysinghe','Shashini Karunaratne','Pradeep Gunasekara','Hansani Wickramasinghe','Sahan De Silva','Anjali Nanayakkara','Roshan Senaratne','Dulani Weerasinghe','Chathura Amarasinghe','Madushi Pathirana'];
      for(let i=0;i<names.length;i++) {
        const plan=data.plans.find(p=>p.name===(i%6===0?'Quarterly':i%4===0?'Student':'Monthly'));
        const member=await invoke('register_member_with_trainer',{input:{member:{requestId:operation(),expectedAdmissionMinor:150000,name:names[i]+' (Sample)',phone:'077000'+String(i+1).padStart(4,'0'),email:`member${i+1}@example.test`,nfcId:'TEST-'+String(i+1).padStart(4,'0'),planId:null,planVersion:null,startsOn:null},gender:i%2===0?'Male':'Female',trainerId:i<3?trainer.id:null,trainerVersion:i<3?trainer.version:null}});
        if(i<22) {
          const remaining=i<12?i%7:i<17?-(i-10):i<21?20+(i-17)*4:45;
          const endsOn=addDays(data.today,remaining);
          const startsOn=i===21?addDays(data.today,16):addDays(endsOn,-29-(plan.durationMonths-1)*30);
          const now=await snapshot();
          const admission=now.invoices.filter(invoice=>invoice.memberId===member.id && invoice.outstandingMinor>0).map(invoice=>invoice.id);
          const amount=i%4===0?plan.priceMinor+150000:i%4===1?200000:null;
          await invoke('renew_membership_checkout',{input:{renewal:{requestId:operation(),memberId:member.id,planId:plan.id,planVersion:plan.version,expectedLastPeriodId:null,startsOn,endsOn},payment:amount===null?null:{amountMinor:amount,method:['Cash','Card','Transfer'][i%3],invoiceIds:admission}}});
        }
        if(i<6)await invoke('record_attendance',{input:{requestId:operation(),memberOrCard:member.id,source:'Manual'}});
      }
      data=await snapshot();
      // Renewal already invoices the assigned trainer; do not duplicate that charge.
      await invoke('record_staff_attendance',{input:{requestId:operation(),staffOrCard:trainer.id,source:'Manual'}});
      for(const [name,sku,priceMinor,costMinor,openingStock] of [['Protein shake','SAMPLE-SHAKE',120000,80000,12],['Water bottle','SAMPLE-WATER',25000,15000,3],['Gym towel','SAMPLE-TOWEL',80000,40000,8]])await invoke('save_product',{input:{requestId:operation(),name,sku,priceMinor,costMinor,reorderLevel:3,openingStock}});
      data=await snapshot();
      await invoke('complete_sale',{input:{requestId:operation(),productId:data.products[0].id,quantity:2,method:'Cash'}});
      await invoke('record_expense',{input:{requestId:operation(),title:'Sample electricity bill',category:'Utilities',amountMinor:1250000,method:'Bank'}});
      await invoke('record_expense',{input:{requestId:operation(),title:'Sample cleaning supplies',category:'Maintenance',amountMinor:275050,method:'Cash'}});
    }
    const currentCount=(await snapshot()).members.filter(member=>member.active).length;
    await until(()=>button('Refresh')&&!button('Refresh').disabled,'refresh available');
    button('Refresh').click();
    await until(()=>document.querySelector('.kpi-grid .kpi:first-child strong')?.textContent===String(currentCount),'sample records shown');
    button('Members').click();
    await until(()=>document.querySelector('.members-table .member-actions') && button('Columns') && !button('Columns').disabled,'member tools ready');
    await invoke('smoke_progress',{stage:'interactive feature preview ready — 24 sample members, real SQLite, seven PDFs, TEST-0001 card entry'});
    window.__ARMSTRONG_PREVIEW_READY__=true;
  } catch(error) {
    console.error(error);
    await invoke('smoke_progress',{stage:'INTERACTIVE PREVIEW ERROR: '+String(error)}).catch(()=>{});
    const notice=document.createElement('div');notice.textContent='Test UI could not prepare sample records: '+String(error);notice.setAttribute('role','alert');notice.style.cssText='position:fixed;bottom:12px;left:12px;right:12px;z-index:10000;background:#401d1a;color:white;padding:20px;';document.body.append(notice);
  }
})();
