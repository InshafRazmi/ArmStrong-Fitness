import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../components/ui/Icon";
import { Modal, PageHeader } from "../components/ui/Modal";
import { useGym } from "../context/GymContext";
import type { Member } from "../types/domain";
import { desktopMembers } from '../desktop/adapter';
import { MemberRemovalDialog } from '../desktop/MemberRemovalDialog';
import { MembershipDatesModal } from '../desktop/MembershipDatesModal';
import { DesktopPaymentsPage } from "../desktop/DesktopPaymentsPage";
import { ExistingMemberDialog } from '../desktop/ExistingMemberDialog';
import { MemberTable } from '../components/MemberTable';
import { MemberColumnsDialog } from '../components/MemberColumnsDialog';
import { MemberQuickLook } from '../components/MemberQuickLook';
import { defaultMemberColumns, validMemberColumns, type MemberColumnKey } from '../utils/memberTable';
import { displayDate, money } from "../utils/format";
import { colomboToday, membershipEndDate } from '../utils/membership';
import { filterMembers, type SortDirection } from '../utils/reception';
import { useNfcReader } from '../desktop/useNfcReader';
import { administratorAccess } from '../utils/accountAccess';
import { minorUnits } from '../desktop/api';

const blank = {
       name: "",
       gender: "" as "" | "Male" | "Female",
       phone: "",
       email: "",
       plan: "No membership",
       expiry: "",
       planId: "",
       planVersion: null as number | null,
       durationMonths: 0,
       startsOn: "",
       nfcId: "",
       admissionFeeLkr: "",
       admissionDefaultMinor: 0,
       trainerId: "",
       trainerVersion: null as number | null,
};

export function MembersPage() {
       const [receiveFor, setReceiveFor] = useState<string | null>(null);
       const [quickLookId, setQuickLookId] = useState<string | null>(null);
       const [showColumns, setShowColumns] = useState(false);
       const [columns, setColumns] = useState<MemberColumnKey[]>(defaultMemberColumns);
       const [columnsLoading, setColumnsLoading] = useState(false);
       const [columnsError, setColumnsError] = useState('');
       const [receiveNow, setReceiveNow] = useState(false);
       const [addingExisting, setAddingExisting] = useState(false);
       const { data, addMember, updateMember, notify, desktop, mode } = useGym();
       const readColumns = desktop?.memberTablePreferences;
       useEffect(() => {
              if (!readColumns) return;
              let active=true;
              setColumnsLoading(true);
              void readColumns().then(saved => {
                     if (!validMemberColumns(saved.columns)) throw new Error('Saved column preferences are invalid. Choose the columns again.');
                     if (active) { setColumns(saved.columns); setColumnsError(''); }
              }).catch(error => { if (active) setColumnsError(error instanceof Error ? error.message : String(error)); })
                .finally(() => { if (active) setColumnsLoading(false); });
              return () => { active=false; };
       }, [readColumns]);
       const [browserToday, setBrowserToday] = useState(colomboToday);
       const today = desktop?.snapshot?.today ?? browserToday;
       useEffect(() => {
              if (desktop) return;
              const timer = setInterval(() => setBrowserToday(colomboToday()), 60_000);
              return () => clearInterval(timer);
       }, [Boolean(desktop)]);
       const plans = data.plans.filter(plan => plan.status === 'Active');
       const requestId = useRef('');
       const [showHistory, setShowHistory] = useState(false);
       const [removal, setRemoval] = useState<Member | null>(null);
       const memberRows = desktop && showHistory ? desktopMembers(desktop.snapshot!, true).filter(member => !member.active) : data.members;
       const [periodMember, setPeriodMember] = useState<Member | null>(null);
       const [busy, setBusy] = useState(false);
       const [error, setError] = useState("");
       const [q, setQ] = useState("");
       const [statusFilter, setStatusFilter] = useState('');
       const [planFilter, setPlanFilter] = useState('');
       const [balanceFilter, setBalanceFilter] = useState('');
       const [sort, setSort] = useState('name');
       const [direction, setDirection] = useState<SortDirection>('asc');
       const [editing, setEditing] = useState<Member | null>(null);
       const [adding, setAdding] = useState(false);
       const [form, setForm] = useState(blank);
       const expiry = editing ? form.expiry : form.planId ? membershipEndDate(form.startsOn, form.durationMonths) : '';
       const openAdd = () => {
              const plan = plans[0];
              requestId.current = crypto.randomUUID();
              setError(''); setReceiveNow(false); setEditing(null); setScanning(false); setScanComplete(false);
              setForm({ ...blank, planId: plan?.id ?? '', planVersion: plan?.version ?? null,
                     plan: plan?.name ?? 'No membership', durationMonths: plan?.durationMonths ?? 0, startsOn: today,
                     admissionFeeLkr: String((desktop?.snapshot?.profile.admissionMinor ?? 0) / 100),
                     admissionDefaultMinor: desktop?.snapshot?.profile.admissionMinor ?? 0 });
              setAdding(true);
       };
       const [scanning, setScanning] = useState(false);
       const [scanComplete, setScanComplete] = useState(false);
       const nfcRef = useRef<HTMLInputElement>(null);
       const rows = useMemo(() => filterMembers(memberRows, desktop?.snapshot ?? undefined, {query:q,status:statusFilter,plan:planFilter,balance:balanceFilter,sort,direction}), [memberRows,desktop?.snapshot,q,statusFilter,planFilter,balanceFilter,sort,direction]);
       const close = () => {
              if (busy) return;
              setError("");
              setAdding(false);
              setEditing(null);
              setForm(blank);
              setScanning(false);
              setScanComplete(false);
       };
       const nfcIsDuplicate = (value: string) =>
              data.members.some(
                     (member) =>
                            member.nfcId &&
                            member.nfcId.toLowerCase() ===
                                   value.trim().toLowerCase() &&
                            member.id !== editing?.id,
              );
       const submit = async (event: React.FormEvent) => {
              event.preventDefault();
              if (busy) return;
              const card = form.nfcId.trim();
              if (card && nfcIsDuplicate(card)) {
                     setError("This NFC card is already assigned to another member");
                     nfcRef.current?.focus();
                     return;
              }
              if (!editing && form.planId && !expiry) {
                     setError('Choose a valid start date within the supported membership date range.');
                     return;
              }
              if (!form.gender) { setError('Choose Male or Female.'); return; }
              let admissionFeeMinor: number | undefined;
              if (!editing && desktop) {
                     if (!form.admissionFeeLkr.trim()) { setError('Enter an admission fee for this member.'); return; }
                     try { admissionFeeMinor = minorUnits(Number(form.admissionFeeLkr)); }
                     catch (error) { setError(error instanceof Error ? error.message : String(error)); return; }
              }
              const clean = { name: form.name, gender: form.gender, phone: form.phone, email: form.email, plan: form.plan, expiry, nfcId: card, trainerId: form.trainerId || null, trainerVersion: form.trainerId ? form.trainerVersion : null };
              setBusy(true); setError("");
              try {
                     if (editing) await updateMember({ ...editing, ...clean });
                     else { const memberId = await addMember({ ...clean, expectedAdmissionMinor: form.admissionDefaultMinor, admissionFeeMinor, requestId: requestId.current, planId: form.planId || null,
                            planVersion: form.planId ? form.planVersion : null, startsOn: form.planId ? form.startsOn : null });
                            if (desktop && receiveNow && memberId) setReceiveFor(memberId);
                     }
                     setAdding(false); setEditing(null); setForm(blank); setScanning(false); setScanComplete(false);
              } catch (error) { setError(error instanceof Error ? error.message : String(error)); }
              finally { setBusy(false); }
       };
       const openEdit = (member: Member) => {
              setError("");
              setEditing(member);
              setForm({
                     ...blank,
                     name: member.name,
                     gender: member.gender ?? '',
                     phone: member.phone,
                     email: member.email,
                     plan: member.plan,
                     expiry: member.expiry,
                     nfcId: member.nfcId,
                     trainerId: member.trainerId ?? '',
                     trainerVersion: member.trainerVersion ?? null,
              });
              setScanComplete(false);
       };
       const startScan = () => {
              setScanning(true);
              setScanComplete(false);
              setForm({ ...form, nfcId: "" });
              requestAnimationFrame(() => nfcRef.current?.focus());
       };
       const finishScan = () => {
              const card = form.nfcId.trim();
              if (!card) return;
              if (nfcIsDuplicate(card)) {
                     setError("This NFC card is already assigned to another member");
                     setForm({ ...form, nfcId: "" });
                     return;
              }
              setScanning(false);
              setScanComplete(true);
              notify(`NFC card ${card} captured`);
       };
       const reader = useNfcReader(Boolean(desktop && scanning && (adding || editing)), scan => {
              if (busy) return false;
              if (nfcIsDuplicate(scan.uid)) {
                     setError("This NFC card is already assigned to another member");
                     return true;
              }
              setForm(current => ({ ...current, nfcId: scan.uid }));
              setScanning(false); setScanComplete(true); setError('');
              return true;
       });

       return (
              <div className="members-page">
                     {desktop && receiveFor && <DesktopPaymentsPage receiveFor={receiveFor} onClose={() => setReceiveFor(null)}/>}
                     {quickLookId && <MemberQuickLook memberId={quickLookId} onClose={() => setQuickLookId(null)} onEdit={member => { setQuickLookId(null); openEdit(member); }} onReceive={id => { setQuickLookId(null); setReceiveFor(id); }} onHistory={member => { setQuickLookId(null); setPeriodMember(member); }}/>}
                     {showColumns && <MemberColumnsDialog columns={columns} desktop={!!desktop} onClose={() => setShowColumns(false)} onApply={async selected => {
                            if (desktop) await desktop.saveMemberTablePreferences({version:1,columns:selected});
                            setColumns(selected); setColumnsError('');
                     }}/>}
                     {mode!=='desktop' && <span className="workspace-eyebrow">YOUR COMMUNITY</span>}
                     <PageHeader
                            title="Members"
                            subtitle="Register, search and manage member records"
                            action="Add member"
                            onAction={openAdd}
                     />
                     {mode!=='desktop' && <dl className="member-overview">
                            <div><dt>Total members</dt><dd>{memberRows.length}<span>in your directory</span></dd></div>
                            <div><dt><span className="overview-dot active"/>Active</dt><dd>{memberRows.filter(member => member.status === 'Active').length}<span>active memberships</span></dd></div>
                            <div><dt><span className="overview-dot expiring"/>Expiring soon</dt><dd>{memberRows.filter(member => member.status === 'Expiring').length}<span>ready for renewal</span></dd></div>
                            <div><dt><span className="overview-dot expired"/>Expired</dt><dd>{memberRows.filter(member => member.status === 'Expired').length}<span>to follow up</span></dd></div>
                     </dl>}
                     {desktop && mode!=='web' && !desktop.snapshot!.removalAuthorization.allowed && <p className="form-note">{desktop.snapshot!.removalAuthorization.reason}</p>}
                     <section className="member-directory" aria-label="Member directory">
                     {mode!=='desktop' && <div className="member-directory-heading"><div><h3>Member directory</h3><p>Find a member, review their details or receive a payment.</p></div><span className="directory-view">{showHistory ? 'Past members' : 'Current members'}</span></div>}
                     <div className="toolbar">
                            <button className="secondary" disabled={columnsLoading} onClick={() => setShowColumns(true)}>Columns</button>
                            {desktop && mode!=='web' && administratorAccess(desktop.authStatus) && <button className="secondary" disabled={!desktop.snapshot!.removalAuthorization.allowed} onClick={() => setAddingExisting(true)}>Add existing member</button>}
                            {desktop && desktop.snapshot!.members.some(member => !member.active) && <button className="secondary" onClick={() => setShowHistory(!showHistory)}>{showHistory ? 'Show current members' : 'Show past members'}</button>}
                            <label className="search grow">
                                   <Icon name="search" size={17} />
                                   <input
                                          value={q}
                                          onChange={(e) => setQ(e.target.value)}
                                          placeholder="Search name, ID, phone or plan"
                                   />
                            </label>
                     </div>
                     {columnsError && <p className="form-note" role="status">{columnsError} The default columns remain available.</p>}
                     <div className="toolbar reception-filters" role="group" aria-label="Member filters and sorting">
                            <label><span>Membership status</span><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="">All statuses</option>{['Active','Expiring','Expired','Scheduled','Frozen','No membership',...(showHistory ? ['Archived'] : [])].map(status => <option key={status}>{status}</option>)}</select></label>
                            <label><span>Plan</span><select value={planFilter} onChange={e => setPlanFilter(e.target.value)}><option value="">All plans</option>{[...new Set(memberRows.map(m => m.plan))].sort().map(plan => <option key={plan}>{plan}</option>)}</select></label>
                            {desktop && <label><span>Payment balance</span><select value={balanceFilter} onChange={e => setBalanceFilter(e.target.value)}><option value="">All balances</option><option value="due">Has unpaid dues</option><option value="clear">No unpaid dues</option><option value="credit">Has credit</option></select></label>}
                            <label><span>Sort by</span><select value={sort} onChange={e => setSort(e.target.value)}><option value="name">Name</option>{desktop && <option value="createdAt">Created date</option>}<option value="expiry">Expiry date</option>{desktop && <option value="amount">Amount due</option>}</select></label>
                            <label><span>Order</span><select value={direction} onChange={e => setDirection(e.target.value as SortDirection)}><option value="asc">{sort === 'name' ? 'A–Z' : sort === 'amount' ? 'Lowest first' : 'Oldest first'}</option><option value="desc">{sort === 'name' ? 'Z–A' : sort === 'amount' ? 'Highest first' : 'Newest first'}</option></select></label>
                            <button className="secondary compact" onClick={() => {setQ('');setStatusFilter('');setPlanFilter('');setBalanceFilter('');setSort('name');setDirection('asc')}}>Reset filters</button>
                            <span className="filter-count" role="status">{rows.length} of {memberRows.length} members</span>
                     </div>
                     <MemberTable rows={rows} columns={columns} snapshot={desktop?.snapshot ?? undefined} today={today} allowRemoval={mode!=='web'&&administratorAccess(desktop?.authStatus)}
                            empty={q ? 'No matching members.' : showHistory ? 'No past members.' : 'No members recorded. Add your first member.'}
                            onReceive={setReceiveFor} onQuickLook={setQuickLookId} onEdit={openEdit} onHistory={setPeriodMember} onDelete={setRemoval}/>
                     </section>
                     {removal && <MemberRemovalDialog member={removal} onClose={() => setRemoval(null)}/>}
                     {(adding || editing) && (
                            <Modal
                                   title={
                                          editing
                                                 ? "Edit member"
                                                 : "Register new member"
                                   }
                                   onClose={close}
                            >
                                   <form
                                          className="modal-form"
                                          onSubmit={event => void submit(event)}
                                   ><fieldset className="foundation-fields" disabled={busy}>
                                          <label><span>Gender</span><select required value={form.gender} onChange={event => setForm({...form, gender: event.target.value as typeof form.gender})}><option value="" disabled>Select gender</option><option value="Male">Male</option><option value="Female">Female</option></select></label>
                                          <label>
                                                 <span>Full name</span>
                                                 <input
                                                        required
                                                        value={form.name}
                                                        onChange={(e) =>
                                                               setForm({
                                                                      ...form,
                                                                      name: e
                                                                             .target
                                                                             .value,
                                                               })
                                                        }
                                                 />
                                          </label>
                                          <label>
                                                 <span>Phone</span>
                                                 <input
                                                        required
                                                        value={form.phone}
                                                        onChange={(e) =>
                                                               setForm({
                                                                      ...form,
                                                                      phone: e
                                                                             .target
                                                                             .value,
                                                               })
                                                        }
                                                 />
                                          </label>
                                          <label>
                                                 <span>Email</span>
                                                 <input
                                                        type="email"
                                                        value={form.email}
                                                        onChange={(e) =>
                                                               setForm({
                                                                      ...form,
                                                                      email: e
                                                                             .target
                                                                             .value,
                                                               })
                                                        }
                                                 />
                                          </label>
                                          {desktop && <label><span>Personal trainer</span><select value={form.trainerId} onChange={event => {
                                                 const trainer = desktop.snapshot!.trainers.find(t => t.id === event.target.value);
                                                 setForm({ ...form, trainerId: trainer?.id ?? '', trainerVersion: trainer?.version ?? null });
                                          }}><option value="">None — no personal training</option>{desktop.snapshot!.trainers.filter(t => t.active || t.id === editing?.trainerId).map(t => <option key={t.id} value={t.id} disabled={!t.active}>{t.name} · {money(t.trainingFeeMinor / 100)} / month{!t.active ? ' (Inactive — select another staff or None)' : ''}</option>)}</select></label>}
                                          {adding && <>
                                                 <label className="membership-package-field">
                                                        <span>Membership package</span>
                                                        <select value={form.planId} onChange={event => {
                                                               const plan = plans.find(value => value.id === event.target.value);
                                                               setForm({ ...form, planId: plan?.id ?? '', planVersion: plan?.version ?? null,
                                                                      plan: plan?.name ?? 'No membership', durationMonths: plan?.durationMonths ?? 0 });
                                                        }}>
                                                               <option value="">No membership — details only</option>
                                                               {plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name} · {plan.durationMonths} month{plan.durationMonths === 1 ? '' : 's'} · {money(plan.price)}</option>)}
                                                        </select>
                                                 </label>
                                                 {form.planId ? <>
                                                        <label><span>Start date</span><input required type="date" min="1900-01-01" max="2200-12-31" value={form.startsOn} onChange={event => setForm({ ...form, startsOn: event.target.value })}/></label>
                                                        <label><span>Expiry (automatic)</span><input type="date" value={expiry} readOnly/></label>
                                                 </> : !plans.length && <p className="form-note">No active membership packages.</p>}
                                          </>}
                                          {editing && !desktop && <label><span>Expiry</span><input type="date" value={form.expiry} onChange={event => setForm({ ...form, expiry: event.target.value })}/></label>}
                                          <label className="nfc-form-field">
                                                 <span>
                                                        NFC card ID — scan or
                                                        enter manually
                                                 </span>
                                                 <div
                                                        className={`nfc-input-row ${scanning ? "scanning" : ""}`}
                                                 >
                                                        <input
                                                               ref={nfcRef}
                                                               value={
                                                                      form.nfcId
                                                               }
                                                               onChange={(
                                                                      e,
                                                               ) => {
                                                                      setForm({
                                                                             ...form,
                                                                             nfcId: e
                                                                                    .target
                                                                                    .value,
                                                                      });
                                                                      setScanComplete(
                                                                             false,
                                                                      );
                                                               }}
                                                               onKeyDown={(
                                                                      e,
                                                               ) => {
                                                                      if (
                                                                             e.key ===
                                                                                    "Enter" &&
                                                                             scanning
                                                                      ) {
                                                                             e.preventDefault();
                                                                             e.stopPropagation();
                                                                             finishScan();
                                                                      }
                                                               }}
                                                               placeholder={
                                                                      scanning
                                                                             ? "Waiting for NFC card scan…"
                                                                             : "Enter card ID manually"
                                                               }
                                                        />
                                                        <button
                                                               type="button"
                                                               className="secondary scan-button"
                                                               onClick={
                                                                      startScan
                                                               }
                                                        >
                                                               <Icon
                                                                      name="signal"
                                                                      size={16}
                                                               />
                                                               {scanning
                                                                      ? "Waiting…"
                                                                      : "Scan card"}
                                                        </button>
                                                 </div>
                                                 {(scanning || scanComplete) && <small
                                                        className={
                                                               scanComplete
                                                                      ? "scan-message success"
                                                                      : "scan-message"
                                                        }
                                                 >
                                                        {scanning
                                                               ? "Tap the card on the reader."
                                                               : "✓ Card captured"}
                                                 </small>}
                                                 {scanning && desktop && <small className="scan-message">{mode==='web'?'Use a keyboard reader or type the card ID, then confirm the capture.':reader?.message ?? 'Checking for smart-card readers…'}{mode!=='web'&&reader?.readers.find(device => device.error)?.error}</small>}
                                          </label>
                                          {editing && !desktop && <label><span>Plan</span><select value={form.plan} onChange={event => setForm({ ...form, plan: event.target.value })}>{plans.map(plan => <option key={plan.id}>{plan.name}</option>)}</select></label>}
                                          {desktop && !editing && <><label><span>Admission fee for this member (LKR)</span><input required type="number" min="0" max="1000000000" step="0.01" value={form.admissionFeeLkr} onChange={event => setForm({ ...form, admissionFeeLkr: event.target.value })}/></label><p className="form-note">Default admission fee: {money(form.admissionDefaultMinor / 100)} · Membership: {money((plans.find(p => p.id === form.planId)?.price ?? 0))}</p><label><span>Payment after registration</span><select value={receiveNow ? 'receive' : 'unpaid'} onChange={event => setReceiveNow(event.target.value === 'receive')}><option value="unpaid">Save as unpaid</option><option value="receive">Save and receive payment</option></select></label></>}
                                          {error && <div className="login-error" role="alert">{error}</div>}
                                          <button
                                                 className="primary"
                                                 type="submit"
                                          >
                                                 {busy ? "Saving…" : "Save member"}
                                          </button>
                                   </fieldset></form>
                            </Modal>
                     )}
                     {periodMember && desktop?.snapshot && <MembershipDatesModal member={periodMember} onClose={() => setPeriodMember(null)} />}
                     {addingExisting && desktop?.snapshot && <ExistingMemberDialog onClose={() => setAddingExisting(false)} />}
              </div>
       );
}
