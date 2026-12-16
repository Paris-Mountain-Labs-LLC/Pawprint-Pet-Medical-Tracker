// Global screens: Schedule (calendar), Vets, All Documents
(function () {
  const { useState } = React;
  const I = window.Icon;

  // ---------- SCHEDULE ----------
  function Schedule({ go, openModal, removeItem }) {
    const D = window.DATA, U = window.U;
    const petById = id => D.pets.find(p => p.id === id);
    const [view, setView] = useState('upcoming');
    const todayDate = new Date(D.today+'T00:00:00');
    const year = todayDate.getFullYear(), month = todayDate.getMonth();
    const first = new Date(year, month, 1).getDay();
    const dim = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < first; i++) cells.push(null);
    for (let d = 1; d <= dim; d++) cells.push(d);
    // events keyed by day
    const ev = {};
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    D.visits.filter(v => v.date.startsWith(monthKey)).forEach(v => {
      const d = +v.date.slice(8); (ev[d] = ev[d] || []).push({ tone: U.kindOf(v.kind).tone, label: v.title });
    });
    D.care.filter(r => !r.snooze && !r.key.startsWith("visit-") && r.due.startsWith(monthKey)).forEach(r => {
      const d = +r.due.slice(8); (ev[d] = ev[d] || []).push({ tone: U.kindOf(r.kind).tone, label: r.title });
    });
    const today = todayDate.getDate();
    const list = view === 'upcoming' ? D.visits.filter(v => v.upcoming) : D.visits.filter(v => !v.upcoming);
    list.sort((a, b) => view === 'upcoming' ? (a.date < b.date ? -1 : 1) : (a.date > b.date ? -1 : 1));

    return (
      <div className="content rise">
        <div className="grid sched-2col" style={{ gridTemplateColumns: '1.15fr 1fr', alignItems: 'start' }}>
          <div className="card pad">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ fontSize: 18 }}>{todayDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="iconbtn" type="button" style={{ width: 34, height: 34 }} aria-label="Previous month" disabled><I name="chevron" size={16} style={{ transform: 'rotate(180deg)' }} /></button>
                <button className="iconbtn" type="button" style={{ width: 34, height: 34 }} aria-label="Next month" disabled><I name="chevron" size={16} /></button>
              </div>
            </div>
            <div className="cal">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <div key={i} className="cal-dow">{d}</div>)}
              {cells.map((d, i) => (
                <div key={i} className={'cal-cell' + (d === today ? ' today' : '') + (d ? '' : ' empty')}>
                  {d && <span className="cal-num">{d}</span>}
                  {d && ev[d] && <div className="cal-dots">{ev[d].slice(0, 3).map((e, j) => <span key={j} style={{ background: 'var(--' + (e.tone === 'gray' ? 'muted' : e.tone) + ')' }}></span>)}</div>}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 16, marginTop: 16, flexWrap: 'wrap', fontSize: 12, color: 'var(--muted)', fontWeight: 700 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i style={{ width: 8, height: 8, borderRadius: 99, background: 'var(--sage)' }}></i> Visit</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i style={{ width: 8, height: 8, borderRadius: 99, background: 'var(--coral)' }}></i> Medication</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i style={{ width: 8, height: 8, borderRadius: 99, background: 'var(--amber)' }}></i> Vaccine</span>
            </div>
          </div>

          <div className="grid">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <div className="tabs" style={{ flex: 1 }}>
                <button className={'tab' + (view === 'upcoming' ? ' on' : '')} onClick={() => setView('upcoming')}>Upcoming</button>
                <button className={'tab' + (view === 'past' ? ' on' : '')} onClick={() => setView('past')}>History</button>
              </div>
              <button className="btn primary" onClick={() => openModal('visit')}><I name="plus" size={16} /> Book</button>
            </div>
            <div className="card pad">
              <div className="rowlist">
                {list.map((v, i) => {
                  const p = petById(v.petId), k = U.kindOf(v.kind);
                  const dd = new Date(v.date + 'T00:00:00');
                  return (
                    <div className="lrow" key={i} style={{ alignItems: 'flex-start' }}>
                      <div style={{ textAlign: 'center', width: 46, flex: 'none', background: 'var(--bg)', borderRadius: 12, padding: '7px 0' }}>
                        <div style={{ fontFamily: 'var(--disp)', fontSize: 20, fontWeight: 700, lineHeight: 1 }}>{dd.getDate()}</div>
                        <div style={{ fontSize: 10, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase' }}>{U.MON[dd.getMonth()]}</div>
                      </div>
                      <div className="meta">
                        <b>{v.title}</b>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                          <window.Avatar pet={p} size={16} /> {p.name} · {v.time}
                        </span>
                        <span style={{ display: 'block', marginTop: 2 }}>{v.with} · {v.place}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <span className={'pill ' + k.tone}>{v.kind}</span>
                        {v.totalCost && <span className="pill sage">{v.totalCost}</span>}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flex: 'none' }}>
                        <button className="iconbtn" type="button" title="Edit visit" onClick={() => openModal('visit', v)} style={{ width: 32, height: 32 }}><I name="edit" size={14} /></button>
                        <button className="iconbtn" type="button" title="Delete visit" onClick={() => removeItem(`/api/visits/${v.id}`, `Delete "${v.title}"?`)} style={{ width: 32, height: 32 }}><I name="x" size={14} /></button>
                      </div>
                    </div>
                  );
                })}
                {list.length === 0 && <p className="muted" style={{ fontSize: 14, padding: 8 }}>Nothing here yet.</p>}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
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
                {v.primary && <span className="pill sage" style={{ marginLeft: 'auto' }}>Primary</span>}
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
            <button className={'tab' + (pf === 'all' ? ' on' : '')} onClick={() => setPf('all')}>All pets</button>
            {D.pets.map(p => <button key={p.id} className={'tab' + (pf === p.id ? ' on' : '')} onClick={() => setPf(p.id)}>{p.name}</button>)}
          </div>
          <button className="btn primary" onClick={() => openModal('upload')}><I name="plus" size={16} /> Upload</button>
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
