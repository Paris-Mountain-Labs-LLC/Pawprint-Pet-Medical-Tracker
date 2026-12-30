// Pet profile — Health (vaccines+meds), Weight, Food, Documents
(function () {
  const I = window.Icon;
  window.PetTabs = window.PetTabs || {};

  const statusPill = s => s==='due'?['coral','Due today']:s==='history'?['gray','History']:s==='unknown'?['gray','No due date']:s === 'current' ? ['sage', 'Up to date'] : s === 'due-soon' ? ['amber', 'Due soon'] : ['coral', 'Overdue'];

  // ---------- HEALTH: vaccines + medications ----------
  window.PetTabs.health = function Health({ act, pet, openModal, removeItem }) {
    const D = window.DATA, U = window.U;
    const vax = D.vaccines[pet.id] || [];
    const meds = D.meds[pet.id] || [];
    return (
      <div className="grid" style={{ gridTemplateColumns: '1fr', gap: 18 }}>
        <div className="card pad">
          <window.CardHead title="Vaccinations" action="Add vaccine" onAction={() => openModal('vaccine')} />
          <div className="vtable">
            <div className="vhead" aria-hidden="true">
              <span>Vaccine</span><span>Last given</span><span>Next due</span><span>Status</span>
            </div>
            {vax.map((v, i) => {
              const [tone, label] = statusPill(v.status);
              return (
                <div className="vrow" key={i}>
                  <span className="vrow-name" style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                    <span className="itile amber" style={{ width: 34, height: 34 }}><I name="syringe" size={16} /></span>
                    <span><b style={{ fontWeight: 700, fontSize: '0.875rem' }}>{v.name}</b><br /><small style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>{v.type} · {v.by}</small></span>
                  </span>
                  <span className="vrow-date muted tnum" style={{ fontSize: '0.8125rem', fontWeight: 600 }}><span className="vrow-date-label">Last given: </span>{U.fmtDate(v.given)}</span>
                  <span className="vrow-date tnum" style={{ fontSize: '0.8125rem', fontWeight: 700 }}><span className="vrow-date-label">Next due: </span>{U.fmtDate(v.due)}</span>
                  <span className="vrow-status" style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className={'pill ' + tone}>{label}</span>
                    <button className="iconbtn" type="button" title="Edit vaccine" onClick={() => openModal('vaccine', { ...v, petId: pet.id })} style={{ width: 30, height: 30 }}><I name="edit" size={13} /></button>
                    <button className="iconbtn" type="button" title="Delete vaccine" onClick={() => removeItem(`/api/vaccines/${v.id}`, `Delete "${v.name}"?`)} style={{ width: 30, height: 30 }}><I name="x" size={13} /></button>
                  </span>
                </div>
              );
            })}
            {!vax.length && <p className="muted" style={{ fontSize: '0.875rem', marginTop: 12 }}>No vaccinations recorded.</p>}
          </div>
        </div>

        <div className="card pad">
          <window.CardHead title="Medications & preventatives" action="Add medication" onAction={() => openModal('medication')} />
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))' }}>
            {meds.map((m, i) => (
              <div key={m.id} style={{ border: '1px solid var(--line)', borderRadius: 16, padding: 15, background: 'var(--bg)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 11 }}>
                  <span className="itile" style={{ width: 38, height: 38, background: m.color + '22', color: m.color }}><I name="pill" size={18} /></span>
                  <b style={{ fontFamily: 'var(--disp)', fontSize: '1rem', fontWeight: 700 }}>{m.name}</b>
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ink2)', fontWeight: 600, marginBottom: 10 }}>{m.purpose}</div>
                <div style={{ fontSize: '0.78125rem', display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <span className="muted">Dose · <b style={{ color: 'var(--ink)' }}>{m.dose}</b></span>
                  <span className="muted">Frequency · <b style={{ color: 'var(--ink)' }}>{m.freq}</b></span>
                  <span className="muted">Expected cost · <b style={{ color: 'var(--ink)' }}>{m.cost || 'Not recorded'}</b></span>
                  <span>Refill · {window.U.fmtDate(m.refill)}</span>
                  <span className="muted">Next · <b style={{ color: m.next && m.next.includes('-') ? 'var(--coral-d)' : 'var(--ink)' }}>{m.next && m.next.includes('-') ? U.relDue(m.next) : (m.next || 'Not set')}</b></span>
                </div>
                <window.MedLog m={m} act={act}/>
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <button className="btn ghost sm" type="button" onClick={() => openModal('medication', { ...m, petId: pet.id })} style={{ flex: 1, justifyContent: 'center' }}><I name="edit" size={14} /> Edit</button>
                  <button className="btn ghost sm" type="button" onClick={() => removeItem(`/api/medications/${m.id}`, `Delete "${m.name}"?`)} style={{ flex: 1, justifyContent: 'center' }}><I name="x" size={14} /> Delete</button>
                </div>
              </div>
            ))}
            {D.retired[pet.id]?.map(m=><div key={m.id} className="care-row">Retired · {m.name} · {m.dose} {m.freq} <button className="btn ghost sm" onClick={()=>act({action:'resume',id:m.id})}>Resume</button></div>)}
            {meds.length === 0 && <p className="muted" style={{ fontSize: '0.875rem' }}>No active medications.</p>}
          </div>
        </div>
      </div>
    );
  };

  // ---------- WEIGHT ----------
  window.PetTabs.weight = function Weight({ pet, openModal, removeItem }) {
    const D = window.DATA, U = window.U;
    const w = D.weight[pet.id] || [];
    if (!w.length) {
      return (
        <div className="card pad">
          <window.CardHead title="Weight log" action="Add reading" onAction={() => openModal('weight')} />
          <p className="muted" style={{ fontSize: '0.875rem' }}>No weight readings yet.</p>
        </div>
      );
    }
    const range = pet.weightRange?.length === 2 && pet.weightRange.every(Number.isFinite) ? pet.weightRange : null;
    const last = w[w.length - 1].v, first = w[0].v, delta = (last - first);
    const firstDate = new Date(w[0].date), lastDate = new Date(w[w.length - 1].date);
    const spanMonths = Math.max(1, Math.round((lastDate - firstDate) / (1000 * 60 * 60 * 24 * 30.44)));
    const min = Math.min(...w.map(d => d.v)), max = Math.max(...w.map(d => d.v));
    const log = [...w].reverse();
    return (
      <div className="grid pet-2col" style={{ gridTemplateColumns: '1.5fr 1fr', alignItems: 'start' }}>
        <div className="card pad">
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 4 }}>
            <div style={{ flex: 'none' }}>
              <div style={{ fontSize: '0.78125rem', color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', whiteSpace: 'nowrap' }}>Current weight</div>
              <div style={{ fontFamily: 'var(--disp)', fontSize: '2.25rem', fontWeight: 700, lineHeight: 1.15, marginTop: 2 }}>{last}<span style={{ fontSize: '1.0625rem', color: 'var(--muted)' }}> {pet.weightUnit}</span></div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <span className={'pill ' + (delta >= 0 ? 'sage' : 'coral')}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(1)} {pet.weightUnit} / {spanMonths}mo</span>
            </div>
          </div>
          {range && <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.78125rem', color: 'var(--muted)', fontWeight: 600, marginBottom: 14 }}>
            <span style={{ width: 18, height: 0, borderTop: '2px dashed #5E9C7C', display: 'inline-block', opacity: .6 }}></span>
            Healthy range {pet.weightRange[0]}–{pet.weightRange[1]} {pet.weightUnit}
          </div>}
          <p className="weight-summary">Latest reading on {U.fmtDate(w[w.length-1].date)} · {delta===0?'No change':(delta>0?'Up ':'Down ')+Math.abs(delta).toFixed(2)+' '+pet.weightUnit} since {U.fmtDate(w[0].date)}</p>
          <window.WeightChart data={w} range={range} color={pet.accent} unit={pet.weightUnit} />
        </div>

        <div className="grid">
          <div className="card pad" style={{ display: 'flex', gap: 10 }}>
            <div style={{ flex: 1, background: 'var(--bg)', borderRadius: 14, padding: '12px 14px' }}>
              <div style={{ fontFamily: 'var(--disp)', fontSize: '1.375rem', fontWeight: 700 }}>{min}</div>
              <div style={{ fontSize: '0.71875rem', color: 'var(--muted)', fontWeight: 700 }}>LOWEST</div>
            </div>
            <div style={{ flex: 1, background: 'var(--bg)', borderRadius: 14, padding: '12px 14px' }}>
              <div style={{ fontFamily: 'var(--disp)', fontSize: '1.375rem', fontWeight: 700 }}>{max}</div>
              <div style={{ fontSize: '0.71875rem', color: 'var(--muted)', fontWeight: 700 }}>HIGHEST</div>
            </div>
            <div style={{ flex: 1, background: 'var(--bg)', borderRadius: 14, padding: '12px 14px' }}>
              <div style={{ fontFamily: 'var(--disp)', fontSize: '1.375rem', fontWeight: 700 }}>{(w.reduce((a, d) => a + d.v, 0) / w.length).toFixed(1)}</div>
              <div style={{ fontSize: '0.71875rem', color: 'var(--muted)', fontWeight: 700 }}>AVERAGE</div>
            </div>
          </div>
          <div className="card pad">
            <window.CardHead title="Weight log" action="Add reading" onAction={() => openModal('weight')} />
            <div className="rowlist">
              {log.map((d, i) => (
                <div className="lrow" key={i} style={{ padding: '10px 0' }}>
                  <div className="meta">
                    <b>{d.v} {pet.weightUnit}</b>
                    <span>{U.fmtDate(d.date)}{d.note ? ` · ${d.note}` : ''}</span>
                  </div>
                  {i < log.length - 1 && (
                    <span className={'pill ' + (d.v >= log[i + 1].v ? 'sage' : 'coral')} style={{ fontSize: '0.6875rem' }}>
                      {d.v >= log[i + 1].v ? '+' : ''}{(d.v - log[i + 1].v).toFixed(2)}
                    </span>
                  )}
                  <button className="iconbtn" type="button" title="Edit weight" onClick={() => openModal('weight', { ...d, petId: pet.id })} style={{ width: 30, height: 30 }}><I name="edit" size={13} /></button>
                  <button className="iconbtn" type="button" title="Delete weight" onClick={() => removeItem(`/api/weights/${d.id}`, `Delete ${d.v} ${pet.weightUnit} reading?`)} style={{ width: 30, height: 30 }}><I name="x" size={13} /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ---------- FOOD ----------
  window.PetTabs.food = function Food({ pet, openModal }) {
    const f = window.DATA.food[pet.id] || {};
    const rows = [
      ['bowl', 'Brand', f.brand], ['food', 'Product', f.product], ['list', 'Type', f.type],
      ['scale', 'Portion', f.amount], ['clock', 'Schedule', f.schedule], ['pulse', 'Daily calories', f.calories],
      ['heart', 'Treats', f.treats],
    ];
    return (
      <div className="grid pet-2col" style={{ gridTemplateColumns: '1.3fr 1fr', alignItems: 'start' }}>
        <div className="card pad">
          <window.CardHead title="Current diet" action="Edit diet" onAction={() => openModal('food')} />
          <div className="rowlist">
            {rows.map(([ic, k, v], i) => (
              <div className="lrow" key={i}>
                <div className="itile gray" style={{ width: 38, height: 38 }}><I name={ic} size={18} /></div>
                <div className="meta"><span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em' }}>{k}</span><b style={{ fontWeight: 700 }}>{v}</b></div>
              </div>
            ))}
          </div>
        </div>
        <div className="card pad" style={{ background: 'linear-gradient(135deg,var(--card),var(--food-hero))' }}>
          <window.CardHead title="Feeding notes" />
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div className="itile coral" style={{ width: 42, height: 42 }}><I name="bowl" size={20} /></div>
            <p style={{ fontSize: '0.875rem', color: 'var(--ink2)', fontWeight: 500, lineHeight: 1.6 }}>{f.notes}</p>
          </div>
          <div style={{ marginTop: 16, padding: 14, background: 'var(--card)', borderRadius: 14, border: '1px solid var(--line)' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--muted)', marginBottom: 4 }}>NEXT FOOD ORDER</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <b style={{ fontFamily: 'var(--disp)', fontSize: '1rem' }}>~ 2 weeks left</b>
              <button className="btn ghost sm" onClick={() => openModal('food')}>Reorder</button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ---------- DOCUMENTS ----------
  window.PetTabs.documents = function Documents({ pet, openModal, removeItem }) {
    const docs = window.DATA.documents[pet.id] || [];
    const icon = k => k === 'Image' ? 'image' : 'doc';
    return (
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <p className="muted" style={{ fontSize: '0.84375rem', fontWeight: 600 }}>{docs.length} files · lab results, imaging & certificates</p>
          <button className="btn primary" onClick={() => openModal('upload')}><I name="plus" size={16} /> Upload document</button>
        </div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))' }}>
          {docs.map((d, i) => {
            const fileUrl = d.filePath ? `/api/documents/${d.id}/file` : '';
            return (
              <div id={"document-"+d.id} tabIndex={-1} key={d.id} className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div className="itile blue" style={{ width: 44, height: 44 }}><I name={icon(d.kind)} size={21} /></div>
                  <span className="pill gray">{d.tag}</span>
                </div>
                <div>
                  <b style={{ fontSize: '0.90625rem', fontWeight: 700, display: 'block' }}>{d.name}</b>
                  <span style={{ fontSize: '0.75rem', color: 'var(--muted)', fontWeight: 600 }}>{window.U.fmtDate(d.date)} · {d.size}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  {fileUrl
                    ? <a className="btn ghost sm" href={fileUrl} target="_blank" rel="noreferrer" style={{ flex: 1, justifyContent: 'center' }}><I name="doc" size={14} /> View</a>
                    : <button className="btn ghost sm" type="button" disabled title="Only document metadata is stored" style={{ flex: 1, justifyContent: 'center' }}><I name="doc" size={14} /> View</button>}
                  {fileUrl
                    ? <a className="iconbtn" href={`${fileUrl}?download=1`} title="Download file" style={{ width: 34, height: 34 }}><I name="download" size={16} /></a>
                    : <button className="iconbtn" type="button" disabled title="Only document metadata is stored" style={{ width: 34, height: 34 }}><I name="download" size={16} /></button>}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {d.reviewedAt&&<span className="pill sage" title="Document details reviewed">Reviewed</span>}
                  {d.filePath && <button className="btn ghost sm" type="button" data-document-review={d.id} aria-label={'Review details: '+d.name} onClick={()=>openModal('documentReview',{...d,petId:pet.id})}>Review details</button>}
                  <button className="btn ghost sm" type="button" onClick={() => openModal('upload', { ...d, petId: pet.id })} style={{ flex: 1, justifyContent: 'center' }}><I name="edit" size={14} /> Edit</button>
                  <button className="btn ghost sm" type="button" onClick={() => removeItem(`/api/documents/${d.id}`, `Delete "${d.name}"?`)} style={{ flex: 1, justifyContent: 'center' }}><I name="x" size={14} /> Delete</button>
                </div>
              </div>
            );
          })}
          <button className="card" onClick={() => openModal('upload')} style={{ padding: 16, border: '2px dashed var(--line)', background: 'var(--bg)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 150, color: 'var(--muted)' }}>
            <div className="itile gray" style={{ width: 44, height: 44 }}><I name="plus" size={22} /></div>
            <b style={{ fontSize: '0.84375rem' }}>Upload a file</b>
            <span style={{ fontSize: '0.75rem' }}>PDF, image or scan</span>
          </button>
        </div>
      </div>
    );
  };
})();
