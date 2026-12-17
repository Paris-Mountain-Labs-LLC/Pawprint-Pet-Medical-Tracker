// Dashboard — household health overview
(function () {
  const { useMemo } = React;
  const I = window.Icon;

  function localGreeting() {
    const hour = new Date().getHours();
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  }

  function StatTile({ icon, tone, label, value, sub }) {
    return (
      <div className="card pad" style={{ display: 'flex', gap: 13, alignItems: 'center' }}>
        <div className={'itile ' + tone} style={{ width: 46, height: 46 }}><I name={icon} size={22} /></div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: 'var(--disp)', fontSize: 24, fontWeight: 700, lineHeight: 1 }}>{value}</div>
          <div style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 600, marginTop: 3 }}>{label}</div>
        </div>
        {sub && <div style={{ marginLeft: 'auto' }}>{sub}</div>}
      </div>
    );
  }

  function Dashboard({ act, go, openModal, removeItem }) {
    const [greeting, setGreeting] = React.useState(localGreeting);
    React.useEffect(() => {
      const refresh = () => setGreeting(localGreeting());
      const timer = setInterval(refresh, 30000);
      document.addEventListener('visibilitychange', refresh);
      return () => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', refresh);
      };
    }, []);
    const D = window.DATA, U = window.U;
    const reminders = D.care.filter(c=>!c.snooze);
    const nextVisit = D.visits.filter(v => v.upcoming).sort((a, b) => a.date < b.date ? -1 : 1)[0];
    const nextDays = nextVisit ? U.daysUntil(nextVisit.date) : 0;
    const today = new Date(D.today+'T00:00:00');
    const dateText = today.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const dueCount = reminders.filter(r => r.days <= 0).length;
    const vaccineCount = Object.values(D.vaccines || {}).reduce((total, rows) => total + rows.filter(v=>v.status!=="history").length, 0);
    const petById = id => D.pets.find(p => p.id === id);

    return (
      <div className="content rise">
        {/* welcome banner */}
        <div className="card" style={{ overflow: 'hidden', marginBottom: 18, position: 'relative',
          background: 'linear-gradient(110deg,#FFF 60%, #FCEFE9)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '24px 26px', gap: 20 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className={'pill '+(dueCount?'coral':'sage')} style={{ marginBottom: 10 }}>
                <I name={dueCount?'bell':'check'} size={13} /> {D.demo?'Demo household':dueCount?'Care due':'Nothing due today'}
              </div>
              <h2 style={{ fontSize: 27 }}>{greeting}, {D.household.name.split(' ')[0]}</h2>
              <p style={{ color: 'var(--ink2)', fontWeight: 500, fontSize: 14.5, marginTop: 6, maxWidth: 460 }}>
                {dateText} · <b style={{ color: 'var(--coral-d)' }}>{dueCount} care item{dueCount === 1 ? '' : 's'}</b> {dueCount===1?'needs':'need'} your attention
                {nextVisit ? <> and {petById(nextVisit.petId)?.name}'s {nextVisit.title.toLowerCase()} is {nextDays===0?'today':nextDays===1?'tomorrow':'in '+nextDays+' days'}.</> : <>.</>}
              </p>
              <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
                <button className="btn primary" onClick={() => openModal('record')}><I name="plus" size={16} /> Log a record</button>
                <button className="btn ghost" onClick={() => go('schedule')}><I name="calendar" size={16} /> View schedule</button>
              </div>
            </div>
            <img src="illustration.png" alt="" aria-hidden="true"
              style={{ width: 230, height: 168, objectFit: 'cover', objectPosition: 'top center', flex: 'none',
                opacity: .92, mixBlendMode: 'multiply' }} className="hide-sm" />
          </div>
        </div>

        {/* stat tiles */}
        <div className="grid" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 18 }}>
          <StatTile icon="paw" tone="coral" value={D.pets.length} label="Companions" />
          <StatTile icon="bell" tone="amber" value={dueCount} label="Care due" />
          <StatTile icon="calendar" tone="sage" value={nextVisit ? nextDays + ' days' : 'None'} label="Until next visit" />
          <StatTile icon="shield" tone="blue" value={vaccineCount} label="Vaccines tracked" />
        </div>

        <div className="grid dash-2col" style={{ gridTemplateColumns: '1.55fr 1fr' }}>
          {/* left column */}
          <div className="grid">
            <window.CareList {...{act,go,openModal,removeItem}} />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '2px 2px 12px' }}>
                <h3 style={{ fontSize: 17 }}>Your companions</h3>
                <button className="link" onClick={() => openModal('pet')} style={{ color: 'var(--coral)', fontWeight: 700, fontSize: 13, border: 'none', background: 'none', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <I name="plus" size={15} /> Add a pet
                </button>
              </div>
              <div className="grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                {D.pets.map(p => {
                  const w = D.weight[p.id] || [];
                  const last = w.length ? w[w.length - 1].v : p.weight, first = w.length ? w[0].v : p.weight;
                  const dueCount = reminders.filter(r => r.petId === p.id && r.days <= 0).length;
                  return (
                    <button className="card" key={p.id} onClick={() => go('pet', p.id)}
                      style={{ padding: 16, textAlign: 'left', border: '1px solid var(--line)', background: '#fff' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 13 }}>
                        <window.Avatar pet={p} size={52} ring />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontFamily: 'var(--disp)', fontSize: 19, fontWeight: 700, lineHeight: 1.1 }}>{p.name}</div>
                          <div style={{ fontSize: 12.5, color: 'var(--muted)', fontWeight: 500 }}>{p.breed} · {p.ageText}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                        <span className={'pill ' + (dueCount ? 'coral' : 'sage')}>{dueCount ? dueCount + ' due' : 'Nothing due today'}</span>
                        <span className="pill gray">{p.weight==null?'No weight':p.weight+' '+p.weightUnit}</span>
                      </div>
                      <div style={{ background: 'var(--bg)', borderRadius: 12, padding: '8px 10px 4px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>
                          <span>WEIGHT HISTORY</span>
                          <span style={{ color: last >= first ? 'var(--sage-d)' : 'var(--coral-d)' }}>
                            {last >= first ? '▲' : '▼'} {Math.abs(last - first).toFixed(1)} {p.weightUnit}
                          </span>
                        </div>
                        {w.length ? <window.MiniSpark data={w} color={p.accent} /> : <div style={{ height: 42 }}></div>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* right column */}
          <div className="grid">
            <div className="card pad">
              <window.CardHead title="Upcoming visits" action="Calendar" onAction={() => go('schedule')} />
              <div className="rowlist">
                {D.visits.filter(v => v.upcoming).map((v, i) => {
                  const p = petById(v.petId); const d = new Date(v.date + 'T00:00:00');
                  const k = U.kindOf(v.kind);
                  return (
                    <div className="lrow" key={i} style={{ alignItems: 'flex-start' }}>
                      <div style={{ textAlign: 'center', width: 44, flex: 'none' }}>
                        <div style={{ fontFamily: 'var(--disp)', fontSize: 21, fontWeight: 700, lineHeight: 1 }}>{d.getDate()}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase' }}>{U.MON[d.getMonth()]}</div>
                      </div>
                      <div style={{ width: 8, height: 8, borderRadius: 99, marginTop: 6, flex: 'none', background: 'var(--' + (k.tone === 'gray' ? 'muted' : k.tone) + ')' }}></div>
                      <div className="meta">
                        <b>{v.title} · {p.name}</b>
                        <span>{v.time} · {v.with}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card pad">
              <window.CardHead title="Care snapshot" />
              <div className="rowlist">
                <div className="lrow"><div className="itile sage" style={{ width: 38, height: 38 }}><I name="shield" size={18} /></div>
                  <div className="meta"><b>Vaccinations</b><span>{vaccineCount} tracked across all pets</span></div><span className="pill amber">{reminders.filter(r => r.key.startsWith('v-') && r.days>=0 && r.days<=30).length} soon</span></div>
                <div className="lrow"><div className="itile coral" style={{ width: 38, height: 38 }}><I name="pill" size={18} /></div>
                  <div className="meta"><b>Medications</b><span>{Object.values(D.meds || {}).reduce((total, rows) => total + rows.length, 0)} active prescriptions</span></div><span className="pill gray">{Object.values(D.meds || {}).reduce((total, rows) => total + rows.length, 0)} active</span></div>
                <div className="lrow"><div className="itile blue" style={{ width: 38, height: 38 }}><I name="doc" size={18} /></div>
                  <div className="meta"><b>Documents</b><span>{Object.values(D.documents || {}).reduce((total, rows) => total + rows.length, 0)} files stored</span></div>
                  <button className="link" onClick={() => go('documents')} style={{ border: 'none', background: 'none', color: 'var(--coral)', fontWeight: 700, fontSize: 13 }}>Open</button></div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                <a className="btn ghost sm" href="/api/export/json" style={{ flex: 1, justifyContent: 'center' }}><I name="download" size={15} /> Export JSON</a>
                <a className="btn ghost sm" href="/api/export/sqlite" style={{ flex: 1, justifyContent: 'center' }}><I name="download" size={15} /> Backup DB</a>
              </div>
              <p className="muted" style={{ fontSize: 12.5, marginTop: 10, lineHeight: 1.45 }}>
                Exports contain private records. Use a full backup to include attachments.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }
  window.Dashboard = Dashboard;
})();
