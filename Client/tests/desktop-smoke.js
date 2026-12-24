// Runs through the shared React interface, native IPC and an isolated real SQLite database.
(async () => {
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(check, label) {
    for (let i = 0; i < 100; i++) { if (check()) return; await sleep(100); }
    throw new Error(`Timed out: ${label}. Page: ${document.body.innerText.slice(-2400)}`);
  }
  const button = text => [...document.querySelectorAll('button')].find(button => (button.textContent.trim() === text || button.getAttribute('aria-label') === text));
  async function click(text) { await until(() => button(text) && !button(text).disabled, text); button(text).click(); await sleep(80); }
  async function field(label, value) {
    const element = [...document.querySelectorAll('.modal-form label, .form-card label')].find(labelElement => labelElement.textContent.includes(label))?.querySelector('input,select');
    if (!element) throw new Error(`Missing field: ${label}`);
    const prototype = element.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
    element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await sleep(40);
  }
  const state = () => window.__TAURI__.core.invoke('foundation_snapshot');
  const assert = (condition, label) => { if (!condition) throw new Error(label); };
  const closed = () => !document.querySelector('.modal-form');
  const closeModal = async () => { [...document.querySelectorAll('.modal-close')].at(-1).click(); await sleep(80); };
  const memberAction = async text => {
    const trigger = document.querySelector('.members-table .member-more-button');
    assert(trigger, 'member action trigger present');
    // Exercise a visible row, as a pointer user would, before positioning its menu.
    trigger.scrollIntoView({ block: 'center', inline: 'nearest' });
    await sleep(80);
    trigger.click();
    await until(() => document.querySelector('.member-more-menu'), 'member actions menu');
    await click(text);
  };
  const checkoutMode = async text => { const control=[...document.querySelectorAll('.checkout-tabs button')].find(button=>button.textContent===text); assert(control && !control.disabled,'checkout mode '+text); control.click(); await sleep(80); };
  const errors = [];
  addEventListener('error', event => errors.push(String(event.error || event.message)));
  addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
  // Any demo storage access during navigation or saves is an acceptance failure.
  const originalGet = Storage.prototype.getItem;
  const originalSet = Storage.prototype.setItem;
  Storage.prototype.getItem = function () { throw new Error('Desktop attempted browser storage read'); };
  Storage.prototype.setItem = function () { throw new Error('Desktop attempted browser storage write'); };
  try {
    await until(() => document.body.textContent.includes('Desktop SQLite') && document.querySelector('.kpi-grid') && button('Refresh'), 'shared desktop interface loaded');
    await window.__TAURI__.core.invoke('smoke_progress', {stage:'interface loaded'});
    const pages = [
      ['Dashboard', '.kpi-grid'], ['Members', '.toolbar'], ['Staff', '.table-card'], ['NFC Attendance', '.scanner'],
      ['Memberships', '.table-card'], ['Payments', '.table-card'], ['Sales & Inventory', '.table-card'],
      ['Expenses', '.table-card'], ['Reports', '.report-grid'], ['Settings', '.settings-grid'],
    ];
    assert(document.querySelectorAll('.sidebar nav button').length === 10, 'all ten navigation items present');
    for (const [page, selector] of pages) {
      await click(page);
      assert(document.querySelector('.topbar h1')?.textContent === page, `${page} title`);
      assert(document.querySelector(`.content ${selector}`), `${page} correct screen`);
      assert(document.querySelector('.sidebar nav button.active')?.textContent.trim() === page, `${page} active navigation`);
      if (page !== 'Dashboard') assert(document.querySelector('.page-header h2')?.textContent === page, `${page} page heading`);
      assert(!document.querySelector('.login-page'), 'desktop never uses demo login');
      assert(!document.body.textContent.includes('Browser prototype'), 'desktop never shows demo banner');
      if (page === 'Expenses') assert(!document.querySelector('.page-header button').disabled, 'expense form available');
      if (page === 'Reports') await until(() => [...document.querySelectorAll('.report-card')].every(button => !button.disabled), 'native report totals loaded and exports enabled');
    }
    assert(getComputedStyle(document.documentElement).getPropertyValue('--amber').trim() === '#f5a800', 'original amber theme loaded');
    assert(getComputedStyle(document.querySelector('.app')).display === 'grid', 'original shell layout loaded');
    for (const tab of ['Gym profile', 'Users & roles', 'NFC reader', 'Receipt printing', 'Backup & restore', 'Server synchronization', 'Application updates']) {
      await click(tab);
      assert(document.querySelector('.settings-grid .form-card h2')?.textContent === tab, `${tab} settings panel`);
      assert(Boolean(document.querySelector('input[type="file"]')) === (tab === 'Backup & restore'), 'only native backup restore accepts files');
      if (tab === 'NFC reader') {
        const reader = await window.__TAURI__.core.invoke('nfc_reader_snapshot');
        assert(['checking','connected','no_readers','unavailable'].includes(reader.state) && Array.isArray(reader.readers) && typeof reader.message === 'string','NFC settings receive actual native discovery status');
        assert(document.querySelector('input[aria-label="Reader test card ID"]') && button('Test reader'),'read-only NFC test is available');
      }
    }
    await click('Backup & restore');
    assert(!button('Export backup').disabled && !button('Restore backup').disabled, 'native backups available');
    console.log('ARMSTRONG_UI_SMOKE: all ten navigation destinations and settings tabs verified');
    await window.__TAURI__.core.invoke('smoke_progress', {stage:'navigation and settings verified'});
    let data = await state();
    const restarted = data.members.length > 0;
    if (data.members.length) {
      assert(data.members.length === 1 && data.members[0].name === 'Desktop persistence test', 'member persisted across process restart');
      assert(data.members[0].phone === '0779999999', 'concurrent edit persisted');
      assert(data.periods.length === 3 && data.periods.some(period => period.planName === 'Monthly test'), 'historical membership persisted');
      assert(data.plans[0].name === 'Updated monthly test' && data.plans[0].priceMinor === 650075, 'plan edit persisted');
      assert(data.pending === 32 && data.auditCount === 32, 'staff, attendance and gym audit/pending operations persisted');
      assert(data.profile.name === 'Persisted desktop gym' && data.profile.phone === '0661234567' && data.profile.email === 'native@example.lk', 'all settings survive restart');
      assert(data.attendance.length === 1 && data.payments.some(payment => payment.amountMinor === 600050 && payment.status === 'Reversed') && data.payments.length === 5 && data.expenses.some(e=>e.amountMinor===125075) && data.expenses.some(e=>e.category==='Salary' && e.amountMinor===3500025), 'attendance and finance survive restart');
      assert(data.products[0].stock === 4 && data.sales[0].totalMinor === 40100, 'sale and stock survive restart');
      assert(data.invoices.length === 5 && data.allocations.length === 5 && data.allocations.filter(a => a.reversedBy).length === 1, 'finance links survive restart');
      assert(data.financialAccounts[0].outstandingMinor === 1680175 && data.financialAccounts[0].creditMinor === 100000 && data.financialAccounts[0].netBalanceMinor === 1580175, 'derived partial balance and overpayment persist');
      await click('Payments'); await click('Receipt');
      await until(() => document.querySelector('.finance-receipt'), 'saved receipt preview after restart');
      assert(document.querySelector('.finance-receipt').textContent.includes(data.payments[0].receiptNumber), 'stable receipt number shown after restart');
      assert(button('Print / system preview'), 'real print action available; printer acceptance is manual');
      await closeModal();
      await click('Members');
      const savedColumns=await window.__TAURI__.core.invoke('member_table_preferences');
      assert(savedColumns.columns.includes('nfc') && savedColumns.columns.includes('createdAt'),'column choices survive a separate process restart');
      await until(()=>document.querySelector('.members-table thead')?.textContent.includes('NFC card'),'saved columns rendered after restart');
      assert(document.querySelector('tbody').textContent.includes('Desktop persistence test'), 'restarted member shown in shared table');
      assert(parseInt(document.querySelector('tbody .membership-days b')?.textContent ?? '0',10)>0, 'remaining days shown after restart');
      await memberAction('Membership dates/history');
      assert(document.querySelector('.desktop-history').textContent.includes('Monthly test'), 'membership history visible after restart');
      await closeModal();
      assert(data.trainers.length===1 && data.trainers[0].nic==='900000001V' && data.trainers[0].salaryMinor===3000000 && data.trainers[0].unpaidTrainingMinor===0,'staff profile and earnings survive restart');
      assert(data.members[0].gender==='Female' && data.trainers[0].nfcId==='STAFF-TEST-CARD' && data.staffAttendance.length===2,'member gender, staff card and separate staff attendance survive restart');
      assert(data.memberTrainers[0].trainerId===data.trainers[0].id && data.trainingCharges[0].feeMinor===500025 && data.staffPayouts[0].amountMinor===3500025,'trainer assignment, monthly charge and payout survive restart');
      console.log('ARMSTRONG_UI_SMOKE: restart verified');
      await window.__TAURI__.core.invoke('smoke_progress', {stage:'restart verified'});
    } else {
      assert(data.plans.length === 0 && data.periods.length === 0 && data.pending === 0, 'fresh SQLite is empty');
      await click('Memberships'); await click('Add plan');
      await field('Package name', 'Monthly test'); await field('Price', '6000.50'); await click('Save package changes');
      await until(closed, 'plan committed');
      await click('Members'); await click('Add member');
      const packageSelect = document.querySelector('.membership-package-field select');
      assert(packageSelect?.value === (await state()).plans[0].id, 'active package selected for registration');
      assert(getComputedStyle(packageSelect).colorScheme === 'dark', 'native dropdown uses the dark theme');
      const optionStyle = getComputedStyle(packageSelect.querySelector('option[value=""]'));
      assert(optionStyle.backgroundColor === 'rgb(20, 22, 23)' && optionStyle.color === 'rgb(244, 244, 242)', 'dropdown options have readable themed colors');
      await field('Start date', '2026-01-31');
      const expiryField = [...document.querySelectorAll('.modal-form label')].find(label => label.textContent.includes('Expiry (automatic)'))?.querySelector('input');
      assert(expiryField?.value === '2026-02-28' && expiryField.readOnly, 'package calculates inclusive month-end expiry');
      await field('Membership package', '');
      assert(![...document.querySelectorAll('.modal-form label')].some(label => label.textContent.includes('Expiry (automatic)')), 'details-only selection removes membership dates');
      await field('Membership package', (await state()).plans[0].id);
      assert([...document.querySelectorAll('.modal-form label')].find(label => label.textContent.includes('Expiry (automatic)'))?.querySelector('input')?.value === '2026-02-28', 'selecting package recalculates expiry');
      await field('Full name', 'Desktop persistence test'); await field('Gender', 'Female'); await field('Phone', '0771234567'); await field('NFC', ' test-card '); await click('Save member');
      await until(closed, 'member committed');
      data = await state();
      assert(data.periods.length === 1 && data.periods[0].startsOn === '2026-01-31' && data.periods[0].endsOn === '2026-02-28', 'registration atomically saves package dates');
      await until(() => document.querySelector('.members-table thead')?.textContent.includes('Expiry / remaining days') && document.querySelector('.members-table tbody .membership-days b')?.textContent === '0 days', 'expired member shows zero remaining days');
      await click('Add member'); await field('Full name', 'Duplicate must fail'); await field('Gender', 'Male'); await field('Phone', '0777654321'); await field('NFC', 'TEST-CARD'); await click('Save member');
      await until(() => document.querySelector('.modal-form [role="alert"]')?.textContent.includes('already assigned'), 'duplicate card rejected without closing form');
      await closeModal();
      await memberAction('Membership dates/history'); await field('Start date', '2026-02-01'); await field('Last valid day', '2026-03-01'); await click('Save membership dates');
      await until(() => document.querySelector('.modal-form [role="alert"]'), 'native overlap rejection shown without closing form');
      await closeModal();
      data = await state();
      assert(data.members.length === 1 && data.periods.length === 1, 'failed forms add no records');
      assert(data.plans[0].priceMinor === 600050 && data.pending === 5 && data.auditCount === 5, 'exact minor units and atomic audit/outbox writes');
      await click('Memberships'); await click('Edit'); await field('Package name', 'Updated monthly test'); await field('Price', '6500.75'); await click('Save package changes');
      await until(closed, 'plan edit committed');
      await click('Members'); await memberAction('Edit member'); await field('Phone', '0772222222'); await click('Save member');
      await until(closed, 'member edit committed');
      // A background refresh must not replace the expected version captured by the open editor.
      await memberAction('Edit member'); await field('Phone', '0773333333');
      data = await state();
      const member = data.members[0];
      await window.__TAURI__.core.invoke('save_member', { input: { id: member.id, version: member.version, name: member.name, phone: '0779999999', email: member.email, nfcId: member.nfcId } });
      await click('Refresh'); await click('Save member');
      await until(() => document.querySelector('.modal-form [role="alert"]'), 'stale native edit rejection stays visible');
      assert((await state()).members[0].phone === '0779999999', 'stale UI cannot overwrite committed data');
      await closeModal();
      data = await state();
      assert(data.periods[0].planName === 'Monthly test' && data.periods[0].priceMinor === 600050, 'history retains original name and price');
      assert(data.pending === 8 && data.auditCount === 8, 'failed operations do not append audit/outbox');
      assert(data.invoices.length === 1 && data.financialAccounts[0].outstandingMinor === 600050, 'registration posts the unpaid joining membership');
      await click('Members'); await click('Receive payment');
      assert(document.querySelector('.modal-form select').value === data.members[0].id, 'member shortcut opens the selected member');
      // This scenario deliberately retains credit for the allocation checks below.
      for (const checkbox of document.querySelectorAll('.invoice-payment-choice input')) if (checkbox.checked) checkbox.click();
      await field('Amount', '6000.50'); await click('Save payment'); await until(closed, 'payment committed');
      await click('Expenses'); await click('Add expense'); await field('Description', 'Native electricity'); await field('Category', 'Utilities'); await field('Amount', '1250.75'); await field('Method', 'Bank'); await click('Save expense'); await until(closed, 'expense committed');
      await click('Sales & Inventory'); await click('Add product'); await field('Product name', 'Native water'); await field('SKU', 'WATER-1'); await field('Cost', '100.25'); await field('Selling price', '200.50'); await field('Reorder', '2'); await field('Opening stock', '5'); await click('Save product'); await until(closed, 'product committed');
      await click('New sale'); await field('Quantity', '6'); await click('Complete sale'); await until(()=>document.querySelector('.modal-form [role="alert"]'), 'oversell rejected'); await field('Quantity','2'); await click('Complete sale'); await until(closed, 'sale and stock committed');
      await click('+1'); await until(()=>!button('+1').disabled, 'stock adjustment committed');
      await click('NFC Attendance');
      const select = document.querySelector('.scanner select');
      assert(document.querySelector('.reader-device').getBoundingClientRect().width>=230 && document.querySelector('.scanner').getBoundingClientRect().height>=540,'NFC card and container are generously sized');
      assert(document.querySelector('.scan-form input').getBoundingClientRect().height>=48 && document.querySelector('.scan-form button').getBoundingClientRect().height>=48,'NFC input and scan action are easy to use');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(select,data.members[0].id);
      select.dispatchEvent(new Event('change',{bubbles:true}));
      await until(()=>document.querySelector('.activity-panel').textContent.includes('1 events'), 'manual attendance committed');
      await click('Settings'); await click('Gym profile'); await field('Gym name','Persisted desktop gym'); await field('Location','Matale local test'); await field('Phone','0661234567'); await field('Email','native@example.lk'); await click('Save changes');
      await until(()=>!button('Saving…')&&button('Save changes'), 'profile committed');
      data = await state();
      assert(data.pending === 16 && data.auditCount === 16, 'operations and gender commit with audit/outbox');
      assert(data.products[0].stock === 4 && data.sales[0].totalMinor === 40100, 'stock and money use native transaction');
      await click('Payments'); await click('New invoice'); await field('Description','Staff-entered finance test'); await field('Amount','10000.00'); await click('Save invoice'); await until(closed,'invoice committed');
      data = await state();
      const invoiceId = data.invoices[0].id;
      const originalPayment = data.payments[0];
      const savedOriginal = await window.__TAURI__.core.invoke('payment_receipt',{paymentId:originalPayment.id});
      await click('Allocate'); await field('Invoice',invoiceId); await field('Amount','3000.25'); await click('Save allocation'); await until(closed,'partial allocation committed');
      data = await state();
      assert(data.invoices[0].paidMinor === 300025 && data.invoices[0].outstandingMinor === 699975 && data.financialAccounts[0].creditMinor === 300025,'partial balance and credit calculated');
      await click('Receipt'); await until(() => document.querySelector('.finance-receipt'),'real saved-data receipt preview');
      assert(document.querySelector('.finance-receipt').textContent.includes(originalPayment.receiptNumber) && button('Print / system preview'),'saved number and real print action shown');
      await closeModal();
      const reprintedOriginal = await window.__TAURI__.core.invoke('payment_receipt',{paymentId:originalPayment.id});
      assert(reprintedOriginal.number === savedOriginal.number && JSON.stringify(reprintedOriginal.snapshot) === JSON.stringify(savedOriginal.snapshot),'reprint does not rewrite receipt after allocation');
      assert(reprintedOriginal.currentStatus === 'Partly allocated','reprint shows current allocation status separately');
      await click('Reverse'); await field('Reversal reason','Incorrect received amount'); await click('Confirm full reversal'); await until(closed,'full reversal committed');
      data = await state();
      assert(data.payments.find(p=>p.id===originalPayment.id).status === 'Reversed' && data.allocations[0].reversedBy && data.financialAccounts[0].outstandingMinor === 1600050 && data.financialAccounts[0].creditMinor === 0,'original retained and allocations released atomically');
      assert(!button('Reverse'),'duplicate reversal action unavailable');
      await click('Renew membership'); await field('Start date','2026-03-01'); await field('Last valid day','2026-03-31'); await click('Renew only — pay later'); await until(closed,'explicit renewal and invoice committed');
      data = await state();
      const renewal = data.periods.find(p=>p.startsOn==='2026-03-01');
      const renewalInvoice = data.invoices.find(i=>i.membershipPeriodId===renewal.id);
      assert(renewal.priceMinor === 650075 && renewalInvoice.amountMinor === 650075,'renewal snapshots plan and linked invoice');
      await click('Receive payment');
      for (const label of document.querySelectorAll('.invoice-payment-choice')) {
        const checkbox=label.querySelector('input'); const selected=label.textContent.includes('Staff-entered finance test');
        if (checkbox.checked!==selected) checkbox.click();
      }
      await field('Amount','12000.00'); await click('Save payment'); await until(closed,'overpayment committed');
      data = await state();
      const overpayment = data.payments.find(p=>p.amountMinor===1200000);
      assert(overpayment.unallocatedMinor === 200000 && data.invoices.find(i=>i.id===invoiceId).outstandingMinor === 0,'overpayment remains credit without negative invoice');
      const originalReceipt = await window.__TAURI__.core.invoke('payment_receipt',{paymentId:overpayment.id});
      await click('Allocate'); await field('Invoice',renewalInvoice.id); await field('Amount','1000.00'); await click('Save allocation'); await until(closed,'credit topup committed');
      data = await state();
      assert(data.financialAccounts[0].outstandingMinor === 1150125 && data.financialAccounts[0].creditMinor === 100000 && data.financialAccounts[0].netBalanceMinor === 1050125,'partial renewal and residual credit reconciled');
      const reprintedOverpayment = await window.__TAURI__.core.invoke('payment_receipt',{paymentId:overpayment.id});
      assert(reprintedOverpayment.number === originalReceipt.number && JSON.stringify(reprintedOverpayment.snapshot) === JSON.stringify(originalReceipt.snapshot),'later allocation does not overwrite issue snapshot');
      assert(data.pending === 22 && data.auditCount === 22,'finance workflows each commit one audit/outbox operation');
      console.log('ARMSTRONG_UI_SMOKE: finance forms, balances, renewal, reversal and saved receipt preview verified');
      await click('Staff'); await click('Add staff');
      await field('Full name','Desktop trainer'); await field('Mobile number','0771234567'); await field('NIC number','900000001V');
      await field('NFC attendance card','STAFF-TEST-CARD');
      await field('Fixed monthly salary','30000.00'); await field('Personal training per member','5000.25'); await click('Save staff'); await until(closed,'staff profile committed');
      data=await state();assert(data.trainers[0].nic==='900000001V' && data.trainers[0].salaryMinor===3000000,'staff NIC and salary saved in native storage');
      await click('Members'); await memberAction('Edit member'); await field('Personal trainer',data.trainers[0].id); await click('Save member'); await until(closed,'trainer assignment committed');
      await click('Payments'); await click('Training invoice'); await field('Training month start','2026-10-01'); await click('Save training invoice'); await until(closed,'monthly training invoice committed');
      data=await state();assert(data.trainingCharges[0].feeMinor===500025 && data.trainingCharges[0].endsOn==='2026-10-31','monthly training fee and calendar saved');
      await click('Receive payment');
      for (const label of document.querySelectorAll('.invoice-payment-choice')) {
        const checkbox=label.querySelector('input');const selected=label.textContent.includes('Personal training:');if(checkbox.checked!==selected)checkbox.click();
      }
      await field('Amount','5000.25');await click('Save payment');await until(closed,'training payment collected');
      data=await state();assert(data.trainers[0].unpaidTrainingMinor===500025,'only collected training fees become staff earnings');
      await click('Staff');await click('Pay salary');assert(document.querySelector('.staff-payment-total').textContent.includes('35,000.25'),'salary plus training total reviewed');
      await click('Record staff payment');await until(closed,'staff payout committed');
      data=await state();assert(data.staffPayouts[0].salaryMinor===3000000 && data.staffPayouts[0].trainingMinor===500025 && data.trainers[0].unpaidTrainingMinor===0,'staff payment commits salary and training exactly once');
      assert(data.pending===28 && data.auditCount===28,'staff workflows preserve atomic audit and outbox');
      await click('NFC Attendance');
      const scanner=document.querySelector('input[aria-label="NFC card"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(scanner,'STAFF-TEST-CARD');scanner.dispatchEvent(new Event('input',{bubbles:true}));await sleep(80);await click('Record scan');
      await until(()=>document.querySelector('.activity-panel').textContent.includes('Today’s staff activity') && document.querySelector('.activity-panel').textContent.includes('1 events'),'NFC staff auto-detection');
      await until(()=>!document.querySelector('.scanner select').disabled,'staff scan finished'); assert(document.querySelector('.nfc-success-notice')?.textContent.includes('Check-in recorded'),'NFC saved scan displays separate confirmation');
      const staffManual=document.querySelector('.scanner select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(staffManual,data.trainers[0].id);staffManual.dispatchEvent(new Event('change',{bubbles:true}));
      await until(()=>document.querySelector('.activity-panel').textContent.includes('2 events'),'staff manual check-out');
      data=await state();assert(data.staffAttendance.length===2 && data.attendance.length===1 && data.staffAttendance[0].type==='Check-out','staff history is separate from member attendance');
      console.log('ARMSTRONG_UI_SMOKE: staff NIC, assignment, monthly training invoice, collection and salary payout verified');
      console.log('ARMSTRONG_UI_SMOKE: all local forms, error handling and SQLite verified');
      await window.__TAURI__.core.invoke('smoke_progress', {stage:'business forms verified'});
    }
    // Verify the shared renewal window through real React events and native SQLite.
    await click('Payments'); await click('Renew membership');
    const renewalMemberId=[...document.querySelectorAll('.modal-form label')].find(l=>l.querySelector('span')?.textContent==='Member').querySelector('select').value;
    const beforeCheckout=await state();
    await field('Amount received','1200.25'); await click('Renew & receive');
    await until(()=>document.querySelector('.finance-receipt'),'renewal opens its saved receipt automatically');
    const afterCheckout=await state();
    const paid=afterCheckout.payments.find(p=>!beforeCheckout.payments.some(old=>old.id===p.id));
    assert(paid && paid.amountMinor===120025 && paid.memberId===renewalMemberId,'partial renewal payment saved for the selected member');
    assert(afterCheckout.periods.length===beforeCheckout.periods.length+1 && document.querySelector('.finance-receipt').textContent.includes(paid.receiptNumber),'one period, one payment and its saved receipt');
    await closeModal();
    await click('Members');
    const renewedMember=afterCheckout.members.find(m=>m.id===renewalMemberId);
    await click('Receive payment'); await checkoutMode('Renew membership');
    assert([...document.querySelectorAll('.modal-form label')].find(l=>l.querySelector('span')?.textContent==='Member').querySelector('select').value===renewalMemberId,'Receive contains the same preselected renewal checkout');
    await closeModal();
    const setFilter=async(label,value)=>{
      const control=[...document.querySelectorAll('.reception-filters label')].find(l=>l.querySelector('span')?.textContent===label)?.querySelector('input,select');
      assert(control,'filter exists: '+label);
      Object.getOwnPropertyDescriptor(control.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(control,value);
      control.dispatchEvent(new Event(control.tagName==='SELECT'?'change':'input',{bubbles:true}));await sleep(60);
    };
    await setFilter('Order','desc');
    const displayedNames=[...document.querySelectorAll('.members-table .member-name-button')].map(el=>el.textContent);
    assert(displayedNames.every((name,i)=>i===0||displayedNames[i-1].localeCompare(name,undefined,{numeric:true,sensitivity:'base'})>=0),'member names sort Z–A');
    await setFilter('Payment balance','due');
    assert([...document.querySelectorAll('.members-table .person small')].every(el=>afterCheckout.financialAccounts.find(a=>a.memberId===(el.title || el.textContent))?.outstandingMinor>0),'unpaid-dues filter uses saved balances');
    await click('Reset filters');
    const beforeReadOnly=await state();
    const beforeColumns=await window.__TAURI__.core.invoke('member_table_preferences');
    const columnChoice=label=>[...document.querySelectorAll('.member-column-options label')].find(element=>element.textContent.startsWith(label))?.querySelector('input');
    await click('Columns');
    assert(document.querySelector('[role="dialog"]')?.textContent.includes('Choose member columns'),'columns open in an accessible checkbox dialog');
    assert(columnChoice('Member').disabled && columnChoice('Actions').disabled,'required identity and actions cannot be hidden');
    columnChoice('NFC card').click(); await click('Cancel');
    assert(JSON.stringify(await window.__TAURI__.core.invoke('member_table_preferences'))===JSON.stringify(beforeColumns),'Cancel leaves saved column choices unchanged');
    await click('Columns');
    for(const label of ['Created date','NFC card'])if(!columnChoice(label).checked)columnChoice(label).click();
    await click('Apply columns');
    await until(()=>!document.querySelector('.member-column-options'),'column selection saved');
    assert(document.querySelector('.members-table thead').textContent.includes('Created date') && document.querySelector('.members-table thead').textContent.includes('NFC card'),'selected columns appear in the table');
    await click('Dashboard'); await click('Members');
    await until(()=>document.querySelector('.members-table thead')?.textContent.includes('NFC card'),'saved column selection retained on navigation');
    const rowActions=document.querySelector('.members-table .member-actions');
    assert(rowActions.querySelectorAll('button').length===3 && !rowActions.textContent.includes('Renew'),'exactly Receive, Quick look and More remain in each row');
    await click('Receive payment');
    await field('Amount','42.25'); await checkoutMode('Renew membership'); await field('Amount received','43.25');
    await checkoutMode('Receive payment');
    assert([...document.querySelectorAll('.modal-form label')].find(label=>label.querySelector('span')?.textContent==='Amount (Rs.)')?.querySelector('input').value==='42.25','receive draft survives switching modes');
    await checkoutMode('Renew membership');
    assert([...document.querySelectorAll('.modal-form label')].find(label=>label.querySelector('span')?.textContent==='Amount received (Rs.)')?.querySelector('input').value==='43.25','renewal draft survives switching modes');
    await checkoutMode('Receive payment');
    if(button('Use saved credit toward an invoice')) {
      await click('Use saved credit toward an invoice');
      assert(button('Save allocation') && document.querySelector('.checkout-tabs'),'credit allocation remains reachable inside Receive');
    }
    await closeModal();
    const lookButton=document.querySelector('.members-table .member-actions button:nth-child(2)');lookButton.click();
    await until(()=>document.querySelector('.member-drawer'),'member quick look opens');
    const detailTab=async text=>{const item=[...document.querySelectorAll('.member-detail-tabs button')].find(button=>button.textContent===text);assert(item,'member detail tab '+text);item.click();await sleep(80)};
    assert(document.querySelector('.member-detail-panel').textContent.includes('0779999999'),'quick look reads the latest saved member details');
    await detailTab('Memberships'); assert(document.querySelector('.member-detail-panel').textContent.includes('Monthly test'),'quick look retains historical membership names');
    await detailTab('Payments');
    assert(document.querySelector('.member-detail-panel').textContent.includes('Invoices') && document.querySelector('.member-detail-panel').textContent.includes(paid.receiptNumber),'quick look includes saved invoices and receipts');
    [...document.querySelectorAll('.member-drawer button')].find(button=>button.textContent==='View receipt').click();
    await until(()=>document.querySelector('.finance-receipt'),'saved member receipt preview opens'); await closeModal();
    assert(document.querySelector('.member-drawer'),'closing a receipt keeps quick look open');
    await detailTab('Attendance'); assert(document.querySelector('.member-detail-panel').textContent.includes('Check-in'),'quick look includes recorded attendance history');
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    await until(()=>!document.querySelector('.member-drawer'),'Escape closes the member drawer');
    document.querySelector('.member-name-button').click(); await until(()=>document.querySelector('.member-drawer'),'member name also opens quick look'); await closeModal();
    assert(JSON.stringify(await state())===JSON.stringify(beforeReadOnly),'columns, quick look, receipts and unsaved mode changes do not alter business records or sync');
    await window.__TAURI__.core.invoke('smoke_progress',{stage:'three member actions, checkbox columns/cancellation/persistence, Receive modes and quick-look histories verified'});
    await click('Payments'); await setFilter('Sort by','amount'); await setFilter('Order','asc');
    const paymentTable=document.querySelectorAll('.table-card')[2];
    const sortedReceipts=[...paymentTable.querySelectorAll('tbody tr')].map(tr=>tr.querySelector('td').textContent);
    const expectedReceipts=[...afterCheckout.payments].sort((a,b)=>a.netAmountMinor-b.netAmountMinor||a.id.localeCompare(b.id)).map(p=>p.receiptNumber);
    assert(JSON.stringify(sortedReceipts)===JSON.stringify(expectedReceipts),'payments sort exact signed received amounts');
    await click('Reset filters');
    await window.__TAURI__.core.invoke('smoke_progress',{stage:'partial renewal receipt, shared member shortcut and reception sorting verified'});
    const removalBefore = await state();
    assert(removalBefore.removalAuthorization.allowed === false, 'local operator never receives removal privilege');
    const protectedMember = removalBefore.members[0];
    await click('Members');
    assert(button('Add existing member')?.disabled, 'paper entry is locked for the unauthenticated local operator');
    const paperDenied = await window.__TAURI__.core.invoke('register_existing_member', {input:{
      requestId:crypto.randomUUID(),name:'Unauthorized paper record',gender:'Male',phone:'0770000000',email:'',nfcId:'',
      joinedOn:'2024-01-15',planId:null,planVersion:null,startsOn:null,endsOn:null,
      membershipFeeMinor:0,membershipPaidMinor:0,admissionFeeMinor:150000,admissionPaidMinor:0,reference:'Synthetic denial',
    }}).then(()=>false,error=>String(error).includes('active Administrator'));
    assert(paperDenied, 'native paper entry cannot bypass Administrator authorization');
    await click('Members'); assert(!button('Archive / Deactivate') && !button('Show archived members'),'member archive controls removed'); await memberAction('Delete permanently');
    assert(button('Confirm permanent deletion').disabled && document.querySelector('input[type="checkbox"][required]'), 'archive confirmation present and unauthorized save locked');
    const confirmBox=document.querySelector('.confirmation-choice input').getBoundingClientRect();
    const confirmText=document.querySelector('.confirmation-choice span').getBoundingClientRect();
    assert(confirmBox.width===18 && confirmText.left>confirmBox.right && Math.abs(confirmBox.top-confirmText.top)<5,'confirmation checkbox sits beside readable text');
    document.querySelector('.confirmation-choice input').click();
    assert(button('Confirm permanent deletion').disabled,'checked confirmation cannot bypass Administrator authorization');
    const archiveDenied = await window.__TAURI__.core.invoke('archive_member',{input:{requestId:crypto.randomUUID(),memberId:protectedMember.id,version:protectedMember.version}}).then(()=>false,error=>String(error).includes('authenticated Administrator'));
    assert(archiveDenied,'native archive cannot bypass unauthenticated lock'); await closeModal();
    const deleteDenied = await window.__TAURI__.core.invoke('delete_member',{input:{requestId:crypto.randomUUID(),memberId:protectedMember.id,version:protectedMember.version}}).then(()=>false,error=>String(error).includes('authenticated Administrator'));
    assert(deleteDenied,'native deletion cannot bypass unauthenticated lock');
    await memberAction('Delete permanently');
    assert(button('Confirm permanent deletion').disabled,'linked member permanent deletion requires Administrator authorization');await closeModal();
    assert(!button('Show archived members'),'archive option stays removed');
    await click('Expenses'); await click('Void / Reverse');
    assert(button('Confirm expense void').disabled && document.querySelector('input[type="checkbox"][required]'),'expense confirmation present and unauthorized save locked');
    const reasonField=[...document.querySelectorAll('.modal-form label')].find(label=>label.textContent.includes('Required void reason'))?.querySelector('input');
    assert(reasonField?.required,'void reason required');
    const voidDenied = await window.__TAURI__.core.invoke('void_expense',{input:{requestId:crypto.randomUUID(),expenseId:removalBefore.expenses[0].id,reason:'Unauthorized must fail'}}).then(()=>false,error=>String(error).includes('authenticated Administrator'));
    assert(voidDenied,'native expense void cannot bypass unauthenticated lock'); await closeModal();
    await click('Staff');await click('Delete permanently');
    assert(button('Confirm permanent deletion').disabled && document.querySelector('.confirmation-choice input'),'staff deletion confirmation is visible and unauthorized action locked');
    const staffDeleteDenied=await window.__TAURI__.core.invoke('delete_staff',{input:{requestId:crypto.randomUUID(),staffId:removalBefore.trainers[0].id,version:removalBefore.trainers[0].version}}).then(()=>false,error=>String(error).includes('authenticated Administrator'));
    assert(staffDeleteDenied,'native staff deletion cannot bypass Administrator authorization');await closeModal();
    await click('Show inactive staff');assert(document.body.textContent.includes('No inactive staff.'),'inactive staff view is available');await click('Show active staff');
    const removalAfter = await state();
    assert(JSON.stringify(removalAfter)===JSON.stringify(removalBefore),'denied removal adds no records, audit or pending writes');
    console.log('ARMSTRONG_UI_SMOKE: permanent removal confirmations and native unauthorized denial verified');
    const before = await state();
    await click('Dashboard');
    assert(parseFloat(getComputedStyle(document.querySelector('.quick-card')).padding)>=12 && document.querySelector('.quick-grid button').getBoundingClientRect().height>=66,'compact quick actions retain usable targets');
    assert(document.querySelector('.staff-attendance-card').textContent.includes('1 staff today') && document.querySelector('.attendance-card .attendance-counts').textContent.includes('Female 1'),'dashboard separates staff and gender attendance counts');
    assert(document.querySelector('.kpi-attendance-counts').textContent.includes('Female 1') && parseFloat(getComputedStyle(document.querySelector('.kpi-attendance-counts b')).fontSize)>=16,'gender counts are prominent at the top of the dashboard');
    document.querySelector('.sync').click(); await sleep(100);
    const after = await state();
    assert(after.pending === before.pending, 'sync control never acknowledges pending operations without a server');
    assert(document.querySelector('.sync').textContent.includes('NO SERVER'), 'no false synced status');
    assert([...document.querySelectorAll('.bar-chart i')].filter(bar => parseFloat(bar.style.height) > 0).length === 1, 'trend uses the single real attendance day');
    await click('Reports');
    await until(() => [...document.querySelectorAll('.report-card')].every(button => !button.disabled), 'native report totals loaded');
    await click('Today');
    await until(() => [...document.querySelectorAll('.report-card')].every(button => !button.disabled), 'today report totals loaded');
    assert([...document.querySelectorAll('.content input[type="date"]')].every(input => input.value === after.today), 'report date controls use the native Colombo business date');
    const report = await window.__TAURI__.core.invoke('report_summary', { range: {fromOn:after.today,toOn:after.today} });
    const incomeMinor = after.payments.filter(row=>row.businessOn===after.today).reduce((sum,row)=>sum+row.netAmountMinor,0) + after.sales.filter(row=>row.businessOn===after.today).reduce((sum,row)=>sum+row.totalMinor,0);
    assert(report.incomeMinor === incomeMinor, 'native report received amounts reconcile to saved payment/sale history');
    assert([...document.querySelectorAll('.report-card i')].every(el=>el.textContent.includes('PDF')), 'all seven report buttons export PDFs');
    for (const kind of ['Attendance report','Membership report','Total membership details report','Income report','Inventory report','Expense report','Audit report']) {
      const document = await window.__TAURI__.core.invoke('report_document', {kind,range:{fromOn:after.today,toOn:after.today}});
      assert(document.kind===kind && document.summary.incomeMinor===incomeMinor, 'PDF document uses native filtered totals: '+kind);
    }
    await window.__TAURI__.core.invoke('smoke_progress', {stage:'all seven native PDF report documents verified; native Save As acceptance is separate'});
    await click('Settings'); await click('Backup & restore'); await click('Export backup'); await until(()=>document.querySelector('.storage-file-result'), 'validated native backup saved');
    await window.__TAURI__.core.invoke('smoke_progress', {stage:'native backup export verified'});
    if (restarted) {
      // Simulate only the read-only hardware snapshot. Every attendance write
      // below still goes through the real native command and isolated SQLite.
      const originalTauri = window.__TAURI__;
      const nativeInvoke = (command, args) => originalTauri.core.invoke(command, args);
      const originalAuth = await nativeInvoke('desktop_auth_status');
      let reader = {state:'connected',message:'Connected test reader',readers:[{name:'Isolated PC/SC fixture',uid:null,presentationId:null,cardPresent:false,error:null}],scanCursor:10000,recentScans:[]};
      let authOverride = null, recordGate = null, readerPolls = 0;
      const recorded = [];
      const outcomes = new Map();
      window.__TAURI__ = {...originalTauri,core:{...originalTauri.core,invoke:async (command,args) => {
        if (command === 'nfc_reader_snapshot') { readerPolls++; return reader; }
        if (command === 'desktop_auth_status' && authOverride) return authOverride;
        if (command === 'record_nfc_attendance') {
          recorded.push(args.input);
          const gate = recordGate; recordGate = null;
          if (gate) await gate;
          const result = await nativeInvoke(command,args);
          outcomes.set(args.input.requestId,result);
          return result;
        }
        return nativeInvoke(command,args);
      }}};
      const tap = uid => {
        const sequence = ++reader.scanCursor, presentationId = crypto.randomUUID();
        reader = {...reader,readers:[{name:'Isolated PC/SC fixture',uid,presentationId,cardPresent:true,error:null}],
          recentScans:[...reader.recentScans,{reader:'Isolated PC/SC fixture',uid,presentationId,sequence}]};
        return presentationId;
      };
      try {
        await click('Dashboard');
        await until(()=>readerPolls > 0,'shared reader polling starts');
        const beforeNfc = await state();
        let savedCount = beforeNfc.attendance.length + beforeNfc.staffAttendance.length;
        const initialSavedCount = savedCount;
        let ignoredCount = 0;
        for (const [index,[page]] of pages.entries()) {
          await click(page);
          if (page === 'Dashboard') {
            const search = document.querySelector('.global-search input');
            search.focus();
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,'Desktop');
            search.dispatchEvent(new Event('input',{bubbles:true}));
            await sleep(80);
          }
          const presentationId = tap(index % 2 ? 'STAFF-TEST-CARD' : 'TEST-CARD');
          await until(()=>outcomes.has(presentationId),'native NFC result on '+page);
          const result = outcomes.get(presentationId);
          if (result.duplicate) {
            ignoredCount++;
            await until(()=>document.body.innerText.includes('NFC already tapped'),'repeat-tap message on '+page);
            assert(!document.querySelector('.global-nfc-feedback .nfc-success-notice'),'ignored tap has no saved-event confirmation on '+page);
          } else {
            savedCount++;
            await until(()=>document.querySelector('.global-nfc-feedback .nfc-success-notice'),'saved NFC confirmation on '+page);
          }
          let saved;
          for (let attempt=0;attempt<40;attempt++) {
            saved=await state();
            if (saved.attendance.length+saved.staffAttendance.length===savedCount) break;
            await sleep(50);
          }
          assert(saved.attendance.length+saved.staffAttendance.length===savedCount,'only accepted taps save a native event on '+page);
          assert(recorded.at(-1).requestId===presentationId,'native presentation identity retained on '+page);
          assert(document.querySelector('.topbar h1').textContent===page,'scan leaves current page open');
          if (page === 'Dashboard') assert(document.activeElement===document.querySelector('.global-search input') && document.activeElement.value==='Desktop','PC/SC attendance preserves focused search and its text');
          await sleep(1150);
          assert(!document.querySelector('.global-nfc-feedback .nfc-success-notice'),'confirmation clears between taps');
        }
        const attended = await state();
        const acceptedCount = savedCount-initialSavedCount;
        assert(ignoredCount>=6,'quick repeat taps are suppressed across page navigation');
        assert(attended.pending===beforeNfc.pending+acceptedCount && attended.auditCount===beforeNfc.auditCount+acceptedCount,'only accepted page taps commit attendance/audit/outbox operations');
        const beforeCapture = recorded.length;
        await click('Members'); await memberAction('Edit member'); await click('Scan card');
        tap('00ABCDEF');
        await until(()=>document.querySelector('.nfc-input-row input')?.value==='00ABCDEF','member form owns its tap');
        await closeModal(); await click('Dashboard'); await sleep(650);
        assert(recorded.length===beforeCapture,'member capture and held-card navigation create no attendance');
        await click('Staff'); await click('Edit'); await click('Scan card'); tap('00BCDEFA');
        await until(()=>document.querySelector('.nfc-input-row input')?.value==='00BCDEFA','staff form owns its tap');
        await closeModal();
        await click('Settings'); await click('NFC reader'); await click('Test reader'); tap('00CDEFAB');
        await until(()=>document.querySelector('input[aria-label="Reader test card ID"]').value==='00CDEFAB','reader test owns its tap');
        await click('Dashboard'); await sleep(650);
        assert(recorded.length===beforeCapture,'staff capture and reader test never become attendance after navigation');
        const beforeUnknown = await state(); tap('UNKNOWN-GLOBAL-CARD');
        await until(()=>document.querySelector('.global-nfc-feedback [role="alert"]'),'unknown card shows an error on Dashboard');
        await sleep(600);
        assert(JSON.stringify(await state())===JSON.stringify(beforeUnknown),'unknown card changes no attendance, audit, finance or outbox');
        assert(recorded.length===beforeCapture+1,'unknown held card is reported once');
        await click('NFC Attendance');
        const unknownInput = document.querySelector('input[aria-label="NFC card"]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(unknownInput,'UNKNOWN-TYPED-CARD');
        unknownInput.dispatchEvent(new Event('input',{bubbles:true})); await sleep(80);
        const beforeTyped = recorded.length;
        await click('Record scan');
        await until(()=>recorded.length===beforeTyped+1 && button('Record scan')?.disabled===false,'typed card refusal finishes');
        assert(unknownInput.value==='UNKNOWN-TYPED-CARD','failed typed scan retains the card field');
        await click('Record scan');
        await until(()=>recorded.length===beforeTyped+2 && button('Record scan')?.disabled===false,'typed card can retry');
        assert(recorded.at(-1).requestId===recorded.at(-2).requestId,'typed scan retry retains its original native request ID');
        assert(JSON.stringify(await state())===JSON.stringify(beforeUnknown),'typed failures and retry add no native records');
        let releaseRecord;
        recordGate = new Promise(resolve => { releaseRecord=resolve; });
        const beforeBusy = recorded.length;
        const busyMemberId = tap('TEST-CARD');
        await until(()=>recorded.length===beforeBusy+1,'first scan awaits its native save');
        await click('Payments'); const busyStaffId = tap('STAFF-TEST-CARD'); releaseRecord();
        await until(()=>recorded.length===beforeBusy+2,'second scan retained while first save and navigation finish');
        await until(()=>outcomes.has(busyMemberId) && outcomes.has(busyStaffId),'both queued native scans finish');
        const busyAccepted = Number(!outcomes.get(busyMemberId).duplicate)+Number(!outcomes.get(busyStaffId).duplicate);
        let afterBusy;
        for (let attempt=0;attempt<40;attempt++) {
          afterBusy=await state();
          if (afterBusy.attendance.length+afterBusy.staffAttendance.length===savedCount+busyAccepted) break;
          await sleep(50);
        }
        assert(afterBusy.attendance.length+afterBusy.staffAttendance.length===savedCount+busyAccepted,'busy member and staff scans retain the two-minute guard');
        authOverride = {...originalAuth,requiresLogin:true,configured:true,authenticated:true,canWrite:false,role:'Administrator'};
        await click('Refresh'); await until(()=>document.querySelector('.profile small')?.textContent==='Administrator · Sign out','updated account status rendered');
        const beforeLocked = recorded.length;
        tap('TEST-CARD'); await sleep(650);
        assert(recorded.length===beforeLocked,'read-only session cannot submit NFC attendance');
        authOverride = {...authOverride,authenticated:false};
        await click('Refresh'); await until(()=>document.querySelector('.login-page'),'session lock returns to sign-in');
        tap('STAFF-TEST-CARD'); await sleep(650);
        assert(recorded.length===beforeLocked,'signed-out UI cannot submit NFC attendance');
        console.log('ARMSTRONG_UI_SMOKE: real SQLite NFC attendance and repeat-tap messages on all ten pages, focus, capture/test priority, unknown cards, busy navigation and access cleanup verified; hardware snapshots are simulated');
      } finally { window.__TAURI__ = originalTauri; }
    }
    if (restarted) {
      await window.__TAURI__.core.invoke('smoke_standard_account',{enabled:true});
      await until(()=>document.querySelector('.profile small')?.textContent==='Standard user · Sign out','real native Standard account rendered');
      await click('Dashboard');
      assert(!document.querySelector('.income-card') && !document.body.innerText.includes('Today’s Income') && !document.body.innerText.includes('Rs.'),'Standard Dashboard has no currency or money analytics');
      const restrictedNav=[...document.querySelectorAll('.sidebar nav button')].map(node=>node.textContent.trim());
      assert(JSON.stringify(restrictedNav)===JSON.stringify(['Dashboard','Members','NFC Attendance','Payments','Settings']),'native Standard account has operational navigation');
      const standardBefore=await state();
      assert(!standardBefore.expenses.length && !standardBefore.products.length && !standardBefore.sales.length && !standardBefore.staffPayouts.length,'native IPC excludes private financial snapshots');
      const deniedCalls = [
        ['export_backup',{}],['report_summary',{range:{}}],['report_document',{kind:'Income report',range:{}}],
        ['save_gym_profile',{input:{...standardBefore.profile}}],
        ['save_plan',{input:{id:standardBefore.plans[0].id,version:standardBefore.plans[0].version,name:'Forbidden edit',durationMonths:1,priceMinor:1,active:true}}],
        ['reverse_payment',{input:{requestId:crypto.randomUUID(),paymentId:standardBefore.payments[0].id,reason:'Forbidden reversal'}}],
        ['record_expense',{input:{requestId:crypto.randomUUID(),title:'Forbidden cost',category:'Operations',amountMinor:100,method:'Cash'}}],
        ['pay_staff',{input:{requestId:crypto.randomUUID(),trainerId:standardBefore.trainers[0].id,trainerVersion:standardBefore.trainers[0].version,salaryMonth:'2026-10',includeSalary:false,expectedSalaryMinor:0,expectedTrainingMinor:0,allocationIds:[],method:'Cash'}}],
      ];
      for(const [command,args] of deniedCalls) {
        const denied=await window.__TAURI__.core.invoke(command,args).then(()=>false,error=>String(error).includes('Administrator'));
        assert(denied,'Standard valid direct IPC denied by authorization: '+command);
      }
      assert(JSON.stringify(await state())===JSON.stringify(standardBefore),'denied IPC preserves all exposed records');
      await click('Members');await click('Add member');
      await field('Full name','Standard registration acceptance');await field('Gender','Male');await field('Phone','0771112222');await field('NFC','STANDARD-UI-CARD');await click('Save member');
      await until(closed,'Standard member registered');
      let standardSaved=await state();
      const member=standardSaved.members.find(row=>row.name==='Standard registration acceptance');
      assert(member && standardSaved.members.length===standardBefore.members.length+1,'Standard adds one member in SQLite');
      await click('Payments');
      assert(!button('New invoice') && !button('Training invoice') && !button('Reverse'),'Standard payment screen excludes administrative actions');
      await click('Receive payment');await field('Member',member.id);await field('Amount','100.25');await click('Save payment');await until(closed,'Standard payment saved');
      standardSaved=await state();
      const payment=standardSaved.payments.find(row=>row.memberId===member.id);
      assert(payment?.amountMinor===10025,'Standard collection preserves exact minor units');
      const receipt=await window.__TAURI__.core.invoke('payment_receipt',{paymentId:payment.id});
      assert(receipt.snapshot.payment.actor.includes('Standard acceptance'),'Standard receipt retains authenticated actor');
      if (document.querySelector('.finance-receipt')) await closeModal();
      await click('Renew membership');await field('Member',member.id);
      const end=[...document.querySelectorAll('.modal-form label')].find(label=>label.textContent.includes('Last valid day'))?.querySelector('input');
      assert(end?.readOnly,'Standard renewal retains the plan duration');
      await click('Renew only — pay later');await until(closed,'Standard renewal saved');
      const renewed=await state();
      assert(renewed.periods.filter(row=>row.memberId===member.id).length===2,'Standard renewal adds one period');
      await window.__TAURI__.core.invoke('record_nfc_attendance',{input:{requestId:crypto.randomUUID(),memberOrCard:'STANDARD-UI-CARD',source:'NFC'}});
      assert((await state()).attendance.some(row=>row.memberId===member.id),'Standard NFC command saves real attendance');
      await click('Settings');
      assert(!button('Gym profile') && !button('Users & roles') && !button('Backup & restore'),'Standard settings restrict administration');
      console.log('ARMSTRONG_UI_SMOKE: real native Standard role, hidden money/private snapshots, member registration, payment actor/receipt, renewal, NFC and direct IPC denials verified; Auth grant is an isolated test fixture');
      await window.__TAURI__.core.invoke('smoke_standard_account',{enabled:false});
    }
    assert(errors.length === 0, `no uncaught render/storage errors: ${errors.join('; ')}`);
    Storage.prototype.getItem = originalGet; Storage.prototype.setItem = originalSet;
    await window.__TAURI__.core.invoke('smoke_finished', { error: null });
  } catch (error) {
    Storage.prototype.getItem = originalGet; Storage.prototype.setItem = originalSet;
    await window.__TAURI__.core.invoke('smoke_finished', { error: String(error) });
  }
})();
