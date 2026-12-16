// App shell — sidebar, topbar, routing, pet header
(function () {
  const { useState, useEffect } = React;
  const I = window.Icon;
  const U = window.U;
  const API_BASE = window.location.origin;
  window.API_BASE = API_BASE;

  const NAV = [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { id: 'schedule', label: 'Schedule', icon: 'calendar' },
    { id: 'documents', label: 'Documents', icon: 'doc' },
    { id: 'vets', label: 'Vet contacts', icon: 'vet' },
  ];
  const PET_TABS = [
    { id: 'overview', label: 'Overview', icon: 'paw' },
    { id: 'records', label: 'Medical records', icon: 'book' },
    { id: 'health', label: 'Vaccines & meds', icon: 'syringe' },
    { id: 'weight', label: 'Weight', icon: 'scale' },
    { id: 'food', label: 'Food & diet', icon: 'bowl' },
    { id: 'documents', label: 'Documents', icon: 'doc' },
  ];
  const TITLES = { dashboard: ['Health Dashboard', 'Your household at a glance'], schedule: ['Schedule', 'Visits, reminders & due dates'], documents: ['Documents', 'All records & files'], vets: ['Vet Contacts', 'Care team & clinics'] };

  function App() {
    const saved = {};
    const [screen, setScreen] = useState(saved.screen || 'dashboard');
    const [petId, setPetId] = useState(saved.petId || '');
    const [petTab, setPetTab] = useState(saved.petTab || 'overview');
    const [modal, setModal] = useState(null);
    const [navOpen, setNavOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [data, setData] = useState({pets:[]});
    const [loading, setLoading] = useState(true);
    const [failed,setFailed]=useState(false);
    const busy = React.useRef(false);
    async function act(body) {
      if(busy.current)return false;
      busy.current=true;
      try {
        const response=await fetch('/api/care',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
        const result=await response.json();
        if(!response.ok)throw Error(result.error);
        applyData(result.data);
        return true;
      } catch(e) { window.alert(e.message); return false; }
      finally {busy.current=false;}
    }
    const D = data;
    const pet = D.pets.find(p => p.id === petId);
    const scheduleCount = (D.care || []).filter(c=>!c.snooze && c.days<=0).length;

    function applyData(next) {
      setFailed(false);
      window.DATA = next;
      setData(next);
      if (!next.pets.find(p => p.id === petId) && next.pets[0]) setPetId(next.pets[0].id);
    }

    async function refreshData() {
      try {
        const res = await fetch(API_BASE + '/api/data');
        if (!res.ok) throw new Error('Could not load pet data');
        const next = await res.json();
        if (!window.DATA || window.DATA === data) applyData(next);
      } catch { setFailed(true);
      } finally {
        setLoading(false);
      }
    }

    useEffect(() => { refreshData(); }, []);

    function go(s, id, tab) {
      if (id) setPetId(id);
      if (tab) setPetTab(tab); else if (s === 'pet' && !tab) setPetTab('overview');
      setScreen(s); setNavOpen(false);
      const c = document.querySelector('.main'); if (c) c.scrollTop = 0;
    }
    const openModal = (type, item = null) => setModal({ type, item });
    async function removeItem(path, message) {
      if (message && !window.confirm(message)) return;
      const res = await fetch(API_BASE + path, { method: 'DELETE' });
      const result = await res.json();
      if (!res.ok || !result.ok) {
        window.alert(result.error || 'Delete failed');
        return;
      }
      applyData(result.data);
    }

    function SearchResults() {
      const q = search.trim().toLowerCase();
      const rows = [];
      const hit = (...values) => values.filter(Boolean).join(' ').toLowerCase().includes(q);
      D.pets.forEach(p => {
        if (hit(p.name, p.species, p.breed, p.microchip)) rows.push({ icon: 'paw', tone: 'coral', title: p.name, sub: `${p.breed} · ${p.ageText}`, action: () => go('pet', p.id, 'overview') });
        (D.records[p.id] || []).forEach(r => {
          if (hit(r.title, r.type, r.by, r.place, r.note, p.name)) rows.push({ icon: 'book', tone: 'blue', title: r.title, sub: `${p.name} · ${U.fmtDate(r.date)} · ${r.type}`, action: () => go('pet', p.id, 'records') });
        });
        (D.documents[p.id] || []).forEach(d => {
          if (hit(d.name, d.kind, d.tag, p.name)) rows.push({ icon: 'doc', tone: 'blue', title: d.name, sub: `${p.name} · ${d.tag || 'Document'} · ${U.fmtDate(d.date)}`, action: () => go('pet', p.id, 'documents') });
        });
        (D.vaccines[p.id] || []).forEach(v => {
          if (hit(v.name, v.type, v.by, p.name)) rows.push({ icon: 'syringe', tone: 'amber', title: v.name, sub: v.status==='history' ? `${p.name} · History · given ${U.fmtDate(v.given)}` : `${p.name} · ${U.relDue(v.due)}`, action: () => go('pet', p.id, 'health') });
        });
        (D.meds[p.id] || []).forEach(m => {
          if (hit(m.name, m.purpose, m.dose, m.freq, p.name)) rows.push({ icon: 'pill', tone: 'coral', title: m.name, sub: `${p.name} · ${m.purpose}`, action: () => go('pet', p.id, 'health') });
        });
      });
      D.visits.forEach(v => {
        const p = D.pets.find(p => p.id === v.petId);
        if (hit(v.title, v.kind, v.place, v.with, p && p.name)) rows.push({ icon: 'calendar', tone: 'sage', title: v.title, sub: `${p ? p.name : 'Pet'} · ${U.fmtDate(v.date)} · ${v.time}`, action: () => go('schedule') });
      });
      D.reminders.forEach(r => {
        const p = D.pets.find(p => p.id === r.petId);
        if (hit(r.title, r.kind, r.detail, p && p.name)) rows.push({ icon: 'bell', tone: ['due','overdue'].includes(r.status) ? 'coral' : 'amber', title: r.title, sub: `${p ? p.name : 'Pet'} · ${r.status==='snoozed'?'Snoozed until '+U.fmtDate(r.snooze):U.relDue(r.due)}`, action: () => go('dashboard') });
      });
      D.vets.forEach(v => {
        if (hit(v.name, v.contact, v.role, v.phone, v.email, v.address)) rows.push({ icon: 'vet', tone: v.emergency ? 'coral' : 'sage', title: v.name, sub: `${v.role} · ${v.contact || v.phone || ''}`, action: () => go('vets') });
      });
      return (
        <div className="content rise">
          <div className="card pad">
            <window.CardHead title={`Search results for "${search.trim()}"`} />
            <div className="rowlist">
              {rows.slice(0, 30).map((r, i) => (
                <button key={i} className="lrow" type="button" onClick={() => { setSearch(''); r.action(); }} style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none' }}>
                  <div className={'itile ' + r.tone} style={{ width: 38, height: 38 }}><I name={r.icon} size={18} /></div>
                  <div className="meta"><b>{r.title}</b><span>{r.sub}</span></div>
                  <I name="chevron" size={16} color="var(--muted)" />
                </button>
              ))}
              {rows.length === 0 && <p className="muted" style={{ fontSize: 14, padding: 8 }}>No matching records found.</p>}
            </div>
          </div>
        </div>
      );
    }

    useEffect(()=>{
      if (!data.today || modal) return;
      let checking=false;
      async function checkDay(){
        if (checking || busy.current || document.hidden) return;
        const day=U.clockDay(data.timeZone);
        if (!day || day!==data.today){
          checking=true;
          try { await refreshData(); } finally { checking=false; }
        }
      }
      checkDay();
      const timer=setInterval(checkDay,60000);
      document.addEventListener('visibilitychange',checkDay);
      window.addEventListener('focus',checkDay);
      return ()=>{
        clearInterval(timer);
        document.removeEventListener('visibilitychange',checkDay);
        window.removeEventListener('focus',checkDay);
      };
    },[data,modal]);
    if(failed)return <main className="card pad welcome">Unable to load records. <button className="btn ghost" onClick={()=>location.reload()}>Retry</button></main>;
    if(!loading && !D.pets.length)return <main className="card pad welcome">
      <h1>Welcome to Pawprint</h1><p>Set up your household and add your first pet. Everyone who can open this installation shares its records.</p>
      <button className="btn ghost" onClick={()=>openModal('household',D.household)}>Edit household</button>
      <button className="btn primary" onClick={()=>openModal('pet')}>Add a pet</button>
      {modal && <window.AppModal {...modal} onClose={()=>setModal(null)} onSaved={applyData}/>}</main>;
    if (loading) return <div className="app"><main className="main"><div className="content rise"><div className="card pad">Loading pet records...</div></div></main></div>;

    const [title, sub] = screen === 'pet' && pet ? [pet.name, pet.breed + ' · ' + pet.ageText] : TITLES[screen] || TITLES.dashboard;

    return (
      <div className="app">
        {navOpen && <div className="nav-scrim" onClick={() => setNavOpen(false)}></div>}
        {/* SIDEBAR */}
        <aside className={'sidebar' + (navOpen ? ' open' : '')}>
          <div className="brand">
            <div className="mark"><I name="paw" size={23} color="#fff" /></div>
            <div><div className="bt">Pawprint</div><div className="bs">Medical records</div></div>
          </div>
          <div className="navlbl">Menu</div>
          {NAV.map(n => (
            <button key={n.id} className={'navitem' + (screen === n.id ? ' on' : '')} onClick={() => go(n.id)}>
              <I name={n.icon} size={20} /> {n.label}
              {n.id === 'schedule' && scheduleCount > 0 && <span className="badge">{scheduleCount}</span>}
            </button>
          ))}
          <div className="navlbl">Your pets</div>
          {D.pets.map(p => (
            <button key={p.id} className={'spet' + (screen === 'pet' && petId === p.id ? ' on' : '')} onClick={() => go('pet', p.id, 'overview')}>
              <img className="pa" src={p.photo} alt={p.name} />
              <div style={{ minWidth: 0 }}><b>{p.name}</b><small>{p.breed}</small></div>
            </button>
          ))}
          <button className="spet" onClick={() => openModal('pet', null)} style={{ color: 'var(--coral-d)' }}>
            <span className="pa" style={{ display: 'grid', placeItems: 'center', border: '1.5px dashed var(--line)', boxShadow: 'none', background: 'var(--bg)' }}><I name="plus" size={16} color="var(--coral)" /></span>
            <b style={{ color: 'var(--coral-d)' }}>Add a pet</b>
          </button>
          <div className="side-pets">
            <div className="userbar">
              <div className="ua">{(D.household.name || 'H').slice(0, 1).toUpperCase()}</div>
              <div style={{ minWidth: 0 }}><b style={{ fontSize: 13.5, fontWeight: 700, display: 'block' }}>{D.household.name}</b><small style={{ fontSize: 11.5, color: 'var(--muted)' }}>{D.household.label}</small></div>
              <button className="iconbtn" type="button" aria-label="Edit household profile" title="Edit household profile" onClick={() => openModal('household', D.household)} style={{ width: 32, height: 32, marginLeft: 'auto', border: 'none', background: 'var(--bg2)' }}><I name="dots" size={16} /></button>
            </div>
          </div>
        </aside>

        {/* MAIN */}
        <div className="main">
          <header className="topbar">
            <button className="iconbtn menubtn" type="button" aria-label="Open menu" title="Open menu" onClick={() => setNavOpen(true)}><I name="menu" size={20} /></button>
            <div className="ttl"><h1>{title}</h1><div className="sub">{sub}</div></div>
            <div className="sp"></div>
            <label className="search"><I name="search" size={16} /> <input type="search" placeholder="Search records..." value={search} onChange={e => setSearch(e.target.value)} /></label>
            <button className="iconbtn" title="Open schedule" onClick={() => go('schedule')}><I name="bell" size={19} />{scheduleCount>0 && <span className="dot"></span>}</button>
            <button className="btn primary" onClick={() => openModal('record')}><I name="plus" size={16} /> <span className="hide-sm">Log record</span></button>
          </header>

          {search.trim()
            ? <SearchResults />
            : <>
          {screen === 'dashboard' && <window.Dashboard act={act} go={go} openModal={openModal} removeItem={removeItem} />}
          {screen === 'schedule' && <window.Schedule go={go} openModal={openModal} removeItem={removeItem} />}
          {screen === 'documents' && <window.AllDocs go={go} openModal={openModal} removeItem={removeItem} />}
          {screen === 'vets' && <window.Vets openModal={openModal} removeItem={removeItem} />}
          {screen === 'pet' && pet && (
            <div className="content rise">
              {/* PET HERO */}
              <div className="card pethero" style={{ '--accent': pet.accent }}>
                <div className="pethero-band"></div>
                <div className="pethero-body">
                  <img className="pethero-photo" src={pet.photo} alt={pet.name} />
                  <div className="pethero-info">
                    <h2>{pet.name}</h2>
                    <div className="pethero-chips">
                      <span className="pill gray">{pet.species}</span>
                      <span className="pill gray">{pet.breed}</span>
                      <span className="pill gray">{pet.ageText}</span>
                      <span className="pill gray">{pet.sex} · {pet.altered}</span>
                    </div>
                  </div>
                  <div className="pethero-actions">
                    <button className="btn ghost sm" onClick={() => openModal('pet', pet)}><I name="edit" size={15} /> Edit</button>
                    <button className="btn ghost sm" onClick={() => removeItem(`/api/pets/${pet.id}`, `Delete ${pet.name}? This removes the profile and its related records from the tracker.`)}><I name="x" size={15} /> Delete</button>
                    <button className="btn primary sm" onClick={() => openModal('record')}><I name="plus" size={15} /> Add record</button>
                  </div>
                </div>
                <div className="pethero-stats">
                  <div><span>Weight</span><b>{pet.weight} {pet.weightUnit}</b></div>
                  <div><span>Vaccines</span><b>{(D.vaccines[pet.id] || []).filter(v=>v.status!=="history").length} tracked</b></div>
                  <div><span>Medications</span><b>{(D.meds[pet.id] || []).length} active</b></div>
                  <div><span>Microchip</span><b style={{ fontSize: 13 }}>{pet.microchip ? '•••• ' + String(pet.microchip).slice(-4) : 'Not recorded'}</b></div>
                </div>
              </div>

              <div className="tabs pet-tabbar" style={{ margin: '18px 0' }}>
                {PET_TABS.map(t => (
                  <button key={t.id} className={'tab' + (petTab === t.id ? ' on' : '')} onClick={() => setPetTab(t.id)}>
                    <I name={t.icon} size={16} /> {t.label}
                  </button>
                ))}
              </div>

              {React.createElement(window.PetTabs[petTab], { pet, go, openModal, removeItem, act })}
            </div>
          )}
          </>}
        </div>

        {modal && <window.AppModal type={modal.type} item={modal.item} pet={screen === 'pet' ? pet : null} onClose={() => setModal(null)} onSaved={applyData} />}
      </div>
    );
  }
  window.PetApp = App;
})();
