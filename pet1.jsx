// Pet profile — header + Overview + Records (registers into window.PetTabs)
(function () {
  const { useState } = React;
  const I = window.Icon;
  window.PetTabs = window.PetTabs || {};

  function KeyVal({ k, v }) {
    return (
      <div style={{ padding: '11px 0', borderTop: '1px solid var(--line2)', display: 'flex', justifyContent: 'space-between', gap: 14 }}>
        <span style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>{k}</span>
        <span style={{ fontSize: 13.5, fontWeight: 700, textAlign: 'right' }}>{v}</span>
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
            <p style={{ fontSize: 14.5, color: 'var(--ink2)', fontWeight: 500, lineHeight: 1.6 }}>{pet.bio || 'No profile notes yet.'}</p>
            <div style={{ marginTop: 8 }}>
              <KeyVal k="Sex" v={`${pet.sex} · ${pet.altered}`} />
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
              <span style={{ fontFamily: 'var(--disp)', fontSize: 30, fontWeight: 700 }}>{pet.weight}<span style={{ fontSize: 15, color: 'var(--muted)' }}> {pet.weightUnit}</span></span>
              {Number.isFinite(pet.weight) && pet.weightRange?.length === 2 && pet.weightRange.every(Number.isFinite) && pet.weight >= pet.weightRange[0] && pet.weight <= pet.weightRange[1] && <span className="pill sage">Within range</span>}
            </div>
            {w.length ? <window.MiniSpark data={w} color={pet.accent} w={320} h={56} /> : <p className="muted" style={{ fontSize: 13.5 }}>No weight readings yet.</p>}
          </div>
        </div>

        <div className="grid">
          {nextVisit && (
            <div className="card pad" style={{ background: 'linear-gradient(135deg,#fff,#F3F8F4)' }}>
              <window.CardHead title="Next visit" />
              <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                <div className="itile sage" style={{ width: 52, height: 52 }}><I name="calendar" size={24} /></div>
                <div>
                  <b style={{ fontSize: 15.5 }}>{nextVisit.title}</b>
                  <div style={{ fontSize: 13, color: 'var(--ink2)', fontWeight: 600 }}>{U.fmtDate(nextVisit.date, { year: false })} · {nextVisit.time}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{nextVisit.with}</div>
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
                  <div><b style={{ fontSize: 14.5 }}>{vet.name}</b><div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{vet.contact}</div></div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <a className="btn ghost sm" href={'tel:' + vet.phone} style={{ flex: 1, justifyContent: 'center' }}><I name="phone" size={15} /> Call</a>
                  <a className="btn ghost sm" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(vet.address || vet.name)} target="_blank" rel="noreferrer" style={{ flex: 1, justifyContent: 'center' }}><I name="pin" size={15} /> Map</a>
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <div className="itile gray" style={{ width: 46, height: 46 }}><I name="vet" size={22} /></div>
                <div><b style={{ fontSize: 14.5 }}>No primary vet assigned</b><div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Add or choose a clinic from Vet Contacts.</div></div>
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
              {meds.length === 0 && <p className="muted" style={{ fontSize: 13.5, padding: '6px 0' }}>No active medications.</p>}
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
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const recordDocs = r => {
      const title = norm(r.title), type = norm(r.type);
      return docs
        .filter(d => d.filePath && d.date === r.date)
        .map(d => {
          const name = norm(d.name), tag = norm(d.tag);
          let score = 0;
          if (name && (title.includes(name) || name.includes(title))) score += 8;
          if (tag && tag === type) score += 5;
          if (title.split(' ').some(part => part.length > 4 && name.includes(part))) score += 2;
          if ((type === 'wellness' || type === 'medication') && ['record', 'invoice', 'medication'].includes(tag)) score += 1;
          return { ...d, score };
        })
        .filter(d => d.score > 0)
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    };
    const types = ['All', ...Array.from(new Set(recs.map(r => r.type)))];
    const [f, setF] = useState('All');
    const shown = recs.filter(r => f === 'All' || r.type === f);
    return (
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18, flexWrap: 'wrap' }}>
          <div className="tabs" style={{ flex: 1 }}>
            {types.map(t => <button key={t} className={'tab' + (f === t ? ' on' : '')} onClick={() => setF(t)}>{t}</button>)}
          </div>
          <button className="btn primary" onClick={() => openModal('record')}><I name="plus" size={16} /> Add record</button>
        </div>
        <div className="card pad">
          <div className="timeline">
            {shown.map((r, i) => {
              const k = U.kindOf(r.type);
              const attachments = recordDocs(r);
              const primaryAttachment = attachments[0];
              return (
                <div className="tlrow" key={i}>
                  <div className="tlnode">
                    <div className={'itile ' + k.tone} style={{ width: 40, height: 40 }}><I name={k.icon} size={19} /></div>
                  </div>
                  <div className="tlbody">
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                      <b style={{ fontSize: 15.5, fontFamily: 'var(--disp)', fontWeight: 700, flex: 1, minWidth: 0, lineHeight: 1.2 }}>{r.title}</b>
                      <span style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 700, flex: 'none', whiteSpace: 'nowrap', paddingTop: 2 }}>{U.fmtDate(r.date)}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 600, margin: '3px 0 7px' }}>{r.by} · {r.place}</div>
                    <p style={{ fontSize: 13.5, color: 'var(--ink2)', fontWeight: 500, lineHeight: 1.55 }}>{r.note}</p>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                      <span className={'pill ' + k.tone}>{r.type}</span>
                      {r.totalCost && <span className="pill sage">Total {r.totalCost}</span>}
                      {r.files > 0 && primaryAttachment
                        ? <a className="pill gray" href={`/api/documents/${primaryAttachment.id}/file`} target="_blank" rel="noreferrer" title={`Open ${primaryAttachment.name}`}><I name="doc" size={13} /> {r.files} file{r.files > 1 ? 's' : ''}</a>
                        : r.files > 0 && <span className="pill gray"><I name="doc" size={13} /> {r.files} file{r.files > 1 ? 's' : ''}</span>}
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
