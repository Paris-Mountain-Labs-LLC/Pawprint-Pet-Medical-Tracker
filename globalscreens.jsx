// Global screens: Schedule (calendar), Vets, All Documents
(function () {
  const { useState } = React;
  const I = window.Icon;

  // ---------- SCHEDULE ----------
  function Schedule({ go, openModal, removeItem, act, initialView }) {
    const D = window.DATA, U = window.U;
    const [view, setView] = useState(initialView||'upcoming');
    const [selected, setSelected] = useState(D.today);
    const [year, month] = selected.split('-').map(Number);
    const first = new Date(year, month-1, 1).getDay();
    const days = new Date(year, month, 0).getDate();
    const key = selected.slice(0,7);
    const heading = new Date(year,month-1,1).toLocaleDateString(undefined,{month:'long',year:'numeric'});
    const choose = date => { setSelected(date); setView('day'); };
    function move(delta) {
      const d = new Date(year,month-1+delta,1);
      setSelected([String(d.getFullYear()).padStart(4,'0'),String(d.getMonth()+1).padStart(2,'0'),'01'].join('-'));
      setView('month');
    }
    const events = [];
    function add(date, pet, title, category, tone, history, detail, actions={}) {
      if (!date || !/^\d{4}-\d\d-\d\d$/.test(date)) return;
      events.push({date,pet,title,category,tone,history,detail,...actions});
    }
    for (const v of D.visits) {
      add(v.date,v.petId,v.title,'Visit','sage',!v.upcoming,
        [v.time,v.kind,v.with,v.place,v.totalCost].filter(Boolean).join(' · '),{visit:v,careKey:'visit-'+v.id});
    }
    for (const c of D.care) {
      if (c.key.startsWith('visit-')) continue;
      const reminder = D.reminders.find(r=>'r-'+r.id===c.key);
      const type = reminder?'Reminder':c.key.startsWith('v-')?'Vaccine due':'Medication';
      add(c.due,c.petId,c.title,type,type==='Medication'?'coral':'amber',false,
        [c.snooze?'Snoozed until '+U.fmtDate(c.snooze):c.status,reminder?.detail].filter(Boolean).join(' · '),
        reminder ? {reminder,careKey:c.key} : {tab:'health',careKey:c.key});
    }
    for (const entry of D.log) {
      const [date,time] = entry.happened.split('T');
      add(date,entry.pet_id,entry.title,entry.action==='complete'?'Completed':entry.action==='dose'?'Dose given':'Refilled',
        'sage',true,[time,entry.note,entry.cost].filter(Boolean).join(' · '));
    }
    for (const [pet,rows] of Object.entries(D.records)) {
      for (const r of rows) add(r.date,pet,r.title,'Record','sage',true,
        [r.type,r.place,r.totalCost].filter(Boolean).join(' · '),{tab:'records',note:r.note});
    }
    for (const [pet,rows] of Object.entries(D.vaccines)) {
      for (const v of rows) add(v.given,pet,v.name,'Vaccinated','sage',true,v.by,{tab:'health'});
    }
    const byDay = new Map();
    for (const e of events) {
      if (!byDay.has(e.date)) byDay.set(e.date,[]);
      byDay.get(e.date).push(e);
    }
    const dueKeys=new Set(D.care.filter(c=>!c.snooze&&c.days<=0).map(c=>c.key));
    const list = events.filter(e=>view==='due'?dueKeys.has(e.careKey):view==='day'?e.date===selected:view==='month'?e.date.startsWith(key):
      view==='history'?e.history:!e.history && e.date>=D.today)
      .sort((a,b)=>view==='history'?b.date.localeCompare(a.date):a.date.localeCompare(b.date));
    const tabs = {due:'Due now',day:'Day', month:'Month', upcoming:'Upcoming', history:'History'};
    const dateForNew = view==='day'?selected:undefined;
    return <div className="content rise">
      <div className="grid sched-2col" style={{gridTemplateColumns:'minmax(0,1fr) minmax(0,1.15fr)',alignItems:'start'}}>
        <section className="card pad">
          <div className="calendar-tools">
            <h3 aria-live="polite">{heading}</h3>
            <div className="care-actions">
              <button className="btn ghost sm" onClick={()=>choose(D.today)}>Today</button>
              <button className="iconbtn" aria-label="Previous month" onClick={()=>move(-1)}><I name="chevron" size={16} style={{transform:'rotate(180deg)'}}/></button>
              <button className="iconbtn" aria-label="Next month" onClick={()=>move(1)}><I name="chevron" size={16}/></button>
            </div>
          </div>
          <div className="cal">
            {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><div className="cal-dow" key={d}>{d}</div>)}
            {Array.from({length:first},(_,i)=><div aria-hidden="true" key={'pad'+i}/>)}
            {Array.from({length:days},(_,i)=>{
              const date=key+'-'+String(i+1).padStart(2,'0');
              const rows=byDay.get(date)||[];
              const tones=[...new Set(rows.map(e=>e.tone))];
              return <button key={date} className={'cal-cell'+(date===D.today?' today':'')}
                aria-pressed={view==='day' && selected===date} aria-current={date===D.today?'date':undefined}
                aria-label={U.fmtDate(date,{long:true})+', '+rows.length+' items'} onClick={()=>choose(date)}>
                <span className="cal-num">{i+1}</span>
                <span className="cal-dots">{tones.map(t=><span key={t} style={{background:'var(--'+t+')'}}/>)}</span>
              </button>;
            })}
          </div>
          <div className="calendar-key">
            <span>Visits & history</span><span>Reminders & vaccines due</span><span>Medication</span>
          </div>
          <label className="calendar-tools">Jump to date
            <input className="input" type="date" min="1000-01-01" max="9999-12-31" value={selected}
              onChange={e=>{if(e.target.value && e.target.validity.valid) choose(e.target.value);}}/>
          </label>
        </section>
        <section className="grid agenda">
          <div className="tabs">{Object.entries(tabs).map(([id,name])=>
            <button key={id} aria-pressed={id===view} className={'tab'+(id===view?' on':'')} onClick={()=>setView(id)}>{name}</button>)}</div>
          <div className="card pad" aria-live="polite">
            <h3>{view==='due'?'Due now ('+list.length+')':view==='day'?U.fmtDate(selected,{long:true}):view==='month'?heading:view==='history'?'All history':'Today and upcoming'}</h3>
            <div className="care-actions" style={{margin:'12px 0'}}>
              <button className="btn primary sm" onClick={()=>openModal('visit',null,dateForNew)}>Add appointment</button>
              <button className="btn ghost sm" onClick={()=>openModal('reminder',null,dateForNew)}>Add reminder</button>
              {view==='day' && <button className="btn ghost sm" onClick={()=>openModal('record',null,selected)}>Add record</button>}
            </div>
            {!list.length && <p className="muted">{view==='due'?'Nothing due right now.':view==='day'?'No entries for this date.':view==='month'?'No entries this month.':view==='history'?'No past visits or recorded care yet.':'No upcoming care.'}</p>}
            {list.map((e,i)=>{
              const p=D.pets.find(p=>p.id===e.pet);
              return <article key={e.date+'-'+i+'-'+e.title} className="agenda-row">
                <div className="calendar-tools">
                  {view!=='day' && <button className="agenda-date" onClick={()=>choose(e.date)}>{U.fmtDate(e.date)}</button>}
                  <span className={'pill '+e.tone}>{e.category}</span>
                </div>
                <b>{e.title}</b>
                <div className="muted">{[p?.name||'Household',e.detail].filter(Boolean).join(' · ')}</div>
                {e.note && <details><summary>Record notes</summary>{e.note}</details>}
                <div className="care-actions">
                  {e.visit && <>
                    <button className="btn ghost sm" onClick={()=>openModal('visit',e.visit)}>Edit visit</button>
                    <button className="btn ghost sm" onClick={()=>removeItem('/api/visits/'+e.visit.id,'Delete "'+e.title+'"?')}>Delete visit</button>
                  </>}
                  {e.reminder && !e.reminder.snooze && <>
                    <button className="btn ghost sm" onClick={()=>act({action:'complete',id:e.reminder.id,due:e.reminder.due})}>Complete</button>
                    <button className="btn ghost sm" onClick={()=>act({action:'snooze',id:e.reminder.id,due:e.reminder.due})}>Snooze 7 days</button>
                  </>}
                  {e.reminder && <button className="btn ghost sm" onClick={()=>openModal('reminder',e.reminder)}>Reschedule</button>}
                  {e.tab && p && <button className="btn ghost sm" onClick={()=>go('pet',p.id,e.tab)}>{e.tab==='health'?'Vaccines & meds':'Medical records'}</button>}
                </div>
              </article>;
            })}
          </div>
        </section>
      </div>
    </div>;
  }

  // ---------- VETS ----------
  function Vets({ openModal, removeItem }) {
    const D = window.DATA;
    return (
      <div className="content rise">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <p className="muted" style={{ fontSize: 14, fontWeight: 600 }}>Clinics, specialists & emergency contacts</p>
          <button className="btn primary" onClick={() => openModal('vet')}><I name="plus" size={16} /> Add contact</button>
        </div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))' }}>
          {D.vets.map(v => (
            <div className="card pad" key={v.id} style={{ borderColor: v.emergency ? 'var(--coral-soft)' : 'var(--line)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 13, marginBottom: 14 }}>
                <div className={'itile ' + (v.emergency ? 'coral' : v.primary ? 'sage' : 'blue')} style={{ width: 50, height: 50 }}>
                  <I name={v.emergency ? 'pulse' : v.role === 'Grooming' ? 'scissors' : v.role === 'Dog walker' ? 'paw' : 'vet'} size={24} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <b style={{ fontFamily: 'var(--disp)', fontSize: 17, fontWeight: 700, display: 'block', lineHeight: 1.2 }}>{v.name}</b>
                  <span style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 600, display: 'block', marginTop: 2 }}>{v.contact}</span>
                </div>
                {D.pets.some(p=>p.vetId===v.id) && <span className="pill sage" style={{ marginLeft: 'auto' }}>Primary · {D.pets.filter(p=>p.vetId===v.id).map(p=>p.name).join(', ')}</span>}
                {v.emergency && <span className="pill coral" style={{ marginLeft: 'auto' }}>24/7</span>}
              </div>
              <div className="rowlist" style={{ marginBottom: 14 }}>
                <div className="lrow" style={{ padding: '9px 0' }}><I name="phone" size={16} color="var(--muted)" /><div className="meta"><b style={{ fontSize: 13.5 }}>{v.phone}</b></div></div>
                <div className="lrow" style={{ padding: '9px 0' }}><I name="pin" size={16} color="var(--muted)" /><div className="meta"><span style={{ fontSize: 13 }}>{v.address}</span></div></div>
                <div className="lrow" style={{ padding: '9px 0' }}><I name="clock" size={16} color="var(--muted)" /><div className="meta"><span style={{ fontSize: 13 }}>{v.hours}</span></div></div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <a className="btn primary sm" href={'tel:' + v.phone} style={{ flex: 1, justifyContent: 'center' }}><I name="phone" size={15} /> Call</a>
                <a className="btn ghost sm" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(v.address || v.name)} target="_blank" rel="noreferrer" style={{ flex: 1, justifyContent: 'center' }}><I name="pin" size={15} /> Directions</a>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button className="btn ghost sm" type="button" onClick={() => openModal('vet', v)} style={{ flex: 1, justifyContent: 'center' }}><I name="edit" size={15} /> Edit</button>
                <button className="btn ghost sm" type="button" onClick={() => removeItem(`/api/vets/${v.id}`, `Delete "${v.name}"? Pets using this clinic will have their primary vet cleared.`)} style={{ flex: 1, justifyContent: 'center' }}><I name="x" size={15} /> Delete</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ---------- ALL DOCUMENTS ----------
  function AllDocs({ go, openModal, removeItem }) {
    const D = window.DATA;
    const [pf, setPf] = useState('all');
    const all = [];
    D.pets.forEach(p => (D.documents[p.id] || []).forEach(d => all.push({ ...d, pet: p })));
    const shown = all.filter(d => pf === 'all' || d.pet.id === pf).sort((a, b) => a.date < b.date ? 1 : -1);
    const icon = k => k === 'Image' ? 'image' : 'doc';
    return (
      <div className="content rise">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, gap: 12, flexWrap: 'wrap' }}>
          <div className="tabs">
            <button aria-pressed={pf==='all'} className={'tab' + (pf === 'all' ? ' on' : '')} onClick={() => setPf('all')}>All pets</button>
            {D.pets.map(p => <button key={p.id} aria-pressed={pf===p.id} className={'tab' + (pf === p.id ? ' on' : '')} onClick={() => setPf(p.id)}>{p.name}</button>)}
          </div>
          <button className="btn primary" onClick={() => openModal('upload',null,undefined,pf==='all'?'':pf)}><I name="plus" size={16} /> Upload document</button>
        </div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))' }}>
          {shown.map((d, i) => {
            const fileUrl = d.filePath ? `/api/documents/${d.id}/file` : '';
            return (
              <div key={i} className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div className="itile blue" style={{ width: 44, height: 44 }}><I name={icon(d.kind)} size={21} /></div>
                  <span className="pill gray">{d.tag}</span>
                </div>
                <div>
                  <b style={{ fontSize: 14.5, fontWeight: 700, display: 'block' }}>{d.name}</b>
                  <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
                    <window.Avatar pet={d.pet} size={14} /> {d.pet.name} · {window.U.fmtDate(d.date, { year: false })}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  {fileUrl
                    ? <a className="btn ghost sm" href={fileUrl} target="_blank" rel="noreferrer" style={{ flex: 1, justifyContent: 'center' }}><I name="doc" size={14} /> View</a>
                    : <button className="btn ghost sm" type="button" style={{ flex: 1, justifyContent: 'center' }} onClick={() => go('pet', d.pet.id, 'documents')}><I name="doc" size={14} /> Details</button>}
                  {fileUrl
                    ? <a className="iconbtn" href={`${fileUrl}?download=1`} title="Download file" style={{ width: 34, height: 34 }}><I name="download" size={16} /></a>
                    : <button className="iconbtn" type="button" disabled title="Stored metadata only" style={{ width: 34, height: 34 }}><I name="download" size={16} /></button>}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {d.reviewedAt&&<span className="pill sage" title="Document details reviewed">Reviewed</span>}
                  {d.filePath && <button className="btn ghost sm" type="button" data-document-review={d.id} aria-label={'Review details: '+d.name} onClick={()=>openModal('documentReview',{...d,petId:d.pet.id})}>Review details</button>}
                  <button className="btn ghost sm" type="button" onClick={() => openModal('upload', { ...d, petId: d.pet.id })} style={{ flex: 1, justifyContent: 'center' }}><I name="edit" size={14} /> Edit</button>
                  <button className="btn ghost sm" type="button" onClick={() => removeItem(`/api/documents/${d.id}`, `Delete "${d.name}"?`)} style={{ flex: 1, justifyContent: 'center' }}><I name="x" size={14} /> Delete</button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  window.Schedule = Schedule;
  window.Vets = Vets;
  window.AllDocs = AllDocs;
})();
