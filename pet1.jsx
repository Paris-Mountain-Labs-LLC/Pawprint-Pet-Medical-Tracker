// Pet profile — header + Overview + Records (registers into window.PetTabs)
(function () {
  const { useState } = React;
  const I = window.Icon;
  window.PetTabs = window.PetTabs || {};

  function KeyVal({ k, v }) {
    return (
      <div style={{ padding: '11px 0', borderTop: '1px solid var(--line2)', display: 'flex', justifyContent: 'space-between', gap: 14 }}>
        <span style={{ fontSize: '0.8125rem', color: 'var(--muted)', fontWeight: 600 }}>{k}</span>
        <span style={{ fontSize: '0.84375rem', fontWeight: 700, textAlign: 'right' }}>{v || 'Not recorded'}</span>
      </div>
    );
  }

  // ---------- OVERVIEW ----------
  window.PetTabs.overview = function Overview({ pet, go, openModal }) {
    const D = window.DATA, U = window.U;
    const vet = D.vets.find(v => v.id === pet.vetId);
    const meds = D.meds[pet.id] || [];
    const nextVisit = D.visits.filter(v => v.upcoming && v.petId === pet.id).sort((a, b) => a.date < b.date ? -1 : 1)[0];
    const w = D.weight[pet.id] || [];
    return (
      <div className="grid pet-2col" style={{ gridTemplateColumns: '1.3fr 1fr', alignItems: 'start' }}>
        <div className="grid">
          <div className="card pad">
            <window.CardHead title="About" />
            <p style={{ fontSize: '0.90625rem', color: 'var(--ink2)', fontWeight: 500, lineHeight: 1.6 }}>{pet.bio || 'No profile notes yet.'}</p>
            <div style={{ marginTop: 8 }}>
              <KeyVal k="Sex" v={[pet.sex,pet.altered].filter(Boolean).join(' · ')} />
              <KeyVal k="Color" v={pet.color} />
              <KeyVal k="Date of birth" v={U.fmtDate(pet.dob, { long: true })} />
              <KeyVal k="Microchip" v={pet.microchip} />
              <KeyVal k="License" v={pet.license} />
              {pet.insurance && <KeyVal k="Insurance" v={pet.insurance.plan} />}
            </div>
          </div>

          <div className="card pad">
            <window.CardHead title="Weight" action="Full history" onAction={() => go('pet', pet.id, 'weight')} />
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 9, marginBottom: 4 }}>
              {Number.isFinite(pet.weight) ? <span style={{ fontFamily: 'var(--disp)', fontSize: '1.875rem', fontWeight: 700 }}>{pet.weight}<span style={{ fontSize: '0.9375rem', color: 'var(--muted)' }}> {pet.weightUnit}</span></span> : <p className="muted">Not recorded</p>}
              {Number.isFinite(pet.weight) && pet.weightRange?.length === 2 && pet.weightRange.every(Number.isFinite) && pet.weight >= pet.weightRange[0] && pet.weight <= pet.weightRange[1] && <span className="pill sage">Within range</span>}
            </div>
            {w.length ? <window.MiniSpark data={w} color={pet.accent} w={320} h={56} /> : Number.isFinite(pet.weight) && <p className="muted" style={{ fontSize: '0.84375rem' }}>No weight readings yet.</p>}
          </div>
        </div>

        <div className="grid">
          {nextVisit && (
            <div className="card pad" style={{ background: 'linear-gradient(135deg,var(--card),var(--pet-hero))' }}>
              <window.CardHead title="Next visit" />
              <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                <div className="itile sage" style={{ width: 52, height: 52 }}><I name="calendar" size={24} /></div>
                <div>
                  <b style={{ fontSize: '0.96875rem' }}>{nextVisit.title}</b>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--ink2)', fontWeight: 600 }}>{U.fmtDate(nextVisit.date, { year: false })} · {nextVisit.time}</div>
                  <div style={{ fontSize: '0.78125rem', color: 'var(--muted)' }}>{nextVisit.with}</div>
                </div>
              </div>
            </div>
          )}

          <div className="card pad">
            <window.CardHead title="Primary vet" action="All vets" onAction={() => go('vets')} />
            {vet ? (
              <>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
                  <div className="itile blue" style={{ width: 46, height: 46 }}><I name="vet" size={22} /></div>
                  <div><b style={{ fontSize: '0.90625rem' }}>{vet.name}</b><div style={{ fontSize: '0.78125rem', color: 'var(--muted)' }}>{vet.contact}</div></div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {vet.phone&&<a className="btn ghost sm" href={'tel:' + vet.phone} style={{ flex: 1, justifyContent: 'center' }}><I name="phone" size={15} /> Call</a>}
                  <a className="btn ghost sm" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(vet.address || vet.name)} target="_blank" rel="noreferrer" style={{ flex: 1, justifyContent: 'center' }}><I name="pin" size={15} /> Map</a>
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <div className="itile gray" style={{ width: 46, height: 46 }}><I name="vet" size={22} /></div>
                <div><b style={{ fontSize: '0.90625rem' }}>No primary vet assigned</b><div style={{ fontSize: '0.78125rem', color: 'var(--muted)' }}>Add or choose a clinic from Vet Contacts.</div></div>
              </div>
            )}
          </div>

          <div className="card pad">
            <window.CardHead title="Active medications" action="Manage" onAction={() => go('pet', pet.id, 'health')} />
            <div className="rowlist">
              {meds.map((m, i) => (
                <div className="lrow" key={i}>
                  <div className="itile coral" style={{ width: 38, height: 38 }}><I name="pill" size={18} /></div>
                  <div className="meta"><b>{m.name}</b><span>{m.dose} · {m.freq}</span></div>
                </div>
              ))}
              {meds.length === 0 && <p className="muted" style={{ fontSize: '0.84375rem', padding: '6px 0' }}>No active medications.</p>}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ---------- RECORDS ----------
  window.PetTabs.records = function Records({ pet, openModal, removeItem }) {
    const D = window.DATA, U = window.U;
    const recs = D.records[pet.id] || [];
    const docs = D.documents[pet.id] || [];
    const recordDocs = r => docs.filter(d=>d.filePath&&r.documentIds?.includes(d.id));
    const types = ['All', ...Array.from(new Set(recs.map(r => r.type)))];
    const [f, setF] = useState('All');
    const shown = recs.filter(r => f === 'All' || r.type === f);
    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18, flexWrap: 'wrap' }}>
          <div className="tabs" style={{ flex: 1 }}>
            {types.map(t => <button key={t} aria-pressed={f===t} className={'tab' + (f === t ? ' on' : '')} onClick={() => setF(t)}>{t}</button>)}
          </div>
          <button className="btn primary" onClick={() => openModal('record')}><I name="plus" size={16} /> Add record</button>
        </div>
        <div className="card pad">
          <div className="timeline">
            {shown.map((r, i) => {
              const k = U.kindOf(r.type);
              const attachments = recordDocs(r);

              return (
                <div className="tlrow" id={"record-"+r.id} tabIndex={-1} key={r.id}>
                  <div className="tlnode">
                    <div className={'itile ' + k.tone} style={{ width: 40, height: 40 }}><I name={k.icon} size={19} /></div>
                  </div>
                  <div className="tlbody">
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                      <b style={{ fontSize: '0.96875rem', fontFamily: 'var(--disp)', fontWeight: 700, flex: 1, minWidth: 0, lineHeight: 1.2 }}>{r.title}</b>
                      <span style={{ fontSize: '0.78125rem', color: 'var(--muted)', fontWeight: 700, flex: 'none', whiteSpace: 'nowrap', paddingTop: 2 }}>{U.fmtDate(r.date)}</span>
                    </div>
                    <div style={{ fontSize: '0.78125rem', color: 'var(--muted)', fontWeight: 600, margin: '3px 0 7px' }}>{r.by} · {r.place}</div>
                    <p style={{ fontSize: '0.84375rem', color: 'var(--ink2)', fontWeight: 500, lineHeight: 1.55 }}>{r.note}</p>
                    <div style={{ display: 'flex', gap: 8, flexWrap:'wrap', marginTop: 10 }}>
                      <span className={'pill ' + k.tone}>{r.type}</span>
                      {r.totalCost && <span className="pill sage">Total {r.totalCost}</span>}
                      {attachments.map(d=><a key={d.id} className="pill gray" href={'/api/documents/'+d.id+'/file?pet='+encodeURIComponent(pet.id)} target="_blank" rel="noreferrer"><I name="doc" size={13}/> {d.name}</a>)}
                      <button className="btn ghost sm" type="button" onClick={() => openModal('record', { ...r, petId: pet.id })}><I name="edit" size={13} /> Edit</button>
                      <button className="btn ghost sm" type="button" onClick={() => removeItem(`/api/records/${r.id}`, `Delete "${r.title}"?`)}><I name="x" size={13} /> Delete</button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };
})();
