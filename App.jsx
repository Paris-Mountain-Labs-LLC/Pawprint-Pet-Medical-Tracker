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
    { id: 'integrations', label: 'Integrations', icon: 'plug' },
    { id: 'settings', label: 'Settings', icon: 'lock' },
    { id: 'about', label: 'About Pawprint', icon: 'info' },
  ];
  const PET_TABS = [
    { id: 'overview', label: 'Overview', icon: 'paw' },
    { id: 'records', label: 'Medical records', icon: 'book' },
    { id: 'health', label: 'Vaccines & meds', icon: 'syringe' },
    { id: 'weight', label: 'Weight', icon: 'scale' },
    { id: 'food', label: 'Food & diet', icon: 'bowl' },
    { id: 'documents', label: 'Documents', icon: 'doc' },
  ];
  const TITLES = { about:['About Pawprint','Version and updates'], settings:['Settings','Household and backups'], integrations: ['Integrations', 'Optional connections for this household'], dashboard: ['Health Dashboard', 'Your household at a glance'], schedule: ['Schedule', 'Visits, reminders & due dates'], documents: ['Documents', 'All records & files'], vets: ['Vet Contacts', 'Care team & clinics'] };

  const connections = [
    {id:'google',name:'Google Calendar',action:'See vet visits alongside your plans',
     text:'Add appointments, vaccinations and medication reminders to a separate Pawprint calendar. Changes you make in Pawprint appear there automatically.',
     sample:'Calendar alerts',example:'28, 14 and 7 days before care is due',
     test:'Creates and removes a private sample event 60 days from now. It shows you as available and invites no one.'},
    {id:'home',name:'Home Assistant',action:'See what your pets need today',
     text:'See overdue care and what’s due in the next 30 days. Use the count and due dates on your dashboard or in your own automations.',
     sample:'Optional alerts',example:'Choose a notification service for reminders 30, 14 and 7 days ahead.',
     test:'Creates and removes a temporary sensor with sample data. No notifications are sent.'}
  ];

  function SetupHelp({service,close}) {
    const popup=React.useRef(null);
    useEffect(()=>{
      const el=popup.current;
      el.showModal();
      return ()=>el.close();
    },[]);
    const google=service.id==='google';
    return <dialog ref={popup} className="setup-help" aria-labelledby="setup-title" onCancel={close}
      onClick={e=>{if(e.target===popup.current)close();}}>
      <div>
        <header><h2 id="setup-title">Set up {service.name}</h2>
          <button className="iconbtn" aria-label="Close setup guide" onClick={close}><I name="x" size={18}/></button></header>
        <div className="setup-body">
          <p>Anyone who manages this Pawprint installation can complete setup. Use the computer running Docker and keep credentials out of chat and shared files.</p>
          <ol>
            {google ? <>
              <li><b>Enable Google Calendar.</b> In <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">Google Cloud</a>, choose or create a project and enable the Google Calendar API.</li>
              <li><b>Allow your account.</b> Open Google Auth Platform. Complete Branding and Audience. For a personal account choose External. In Testing, add your email as a test user. Google may require you to reconnect after seven days in Testing.</li>
              <li><b>Create a desktop client.</b> Under <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">Clients</a>, choose Create client, then Desktop app. Download the JSON file and save it in Downloads as <code>pawprint-google.json</code>.</li>
              <li><b>Connect your calendar.</b> In the Pawprint folder, run <code>python3 connect.py google</code> and approve Google’s sign-in prompt. The helper creates a calendar named Pawprint Pet Care and only requests access to calendars it creates. Check that it’s visible under My calendars and that Calendar notifications are allowed.</li>
            </> : <>
              <li><b>Find your Home Assistant address.</b> Use an HTTPS address that the Pawprint container can reach with a trusted certificate.</li>
              <li><b>Create a token.</b> In Home Assistant select your profile, then Security. Under Long-lived access tokens, choose Create token and name it Pawprint. Copy it while it’s visible. Prefer a dedicated non-admin account with the required access.</li>
              <li><b>Connect Pawprint.</b> In the Pawprint folder run <code>python3 connect.py home</code>. Enter your address and paste the token into the hidden prompt. Leave notifications blank unless you want alerts.</li>
            </>}
            <li><b>Test before sharing.</b> Run <code>docker compose -p pawprint-test up -d --force-recreate</code>. Replace <code>pawprint-test</code> with the project name you used at installation. Reload this page and choose Test connection. {service.test}</li>
            <li><b>Start syncing.</b> After the test passes, change <code>{google?'GOOGLE_CALENDAR_MODE':'HA_MODE'}=test</code> to <code>{google?'GOOGLE_CALENDAR_MODE':'HA_MODE'}=sync</code> in <code>private.env</code>. Recreate the container again. Use <code>off</code> to stop future updates.</li>
            {!google && <li><b>Add a card if you want one.</b> In Home Assistant open your dashboard, choose Edit dashboard, then Add card. Choose Entity and select <code>sensor.pawprint_care</code>. Its <code>items</code> attribute contains the individual care dates. Pawprint leaves your dashboard layout alone.</li>}
          </ol>
          <p>{google?'Edit dates in Pawprint. Turning sync off leaves existing events in Google Calendar.':'To stop access completely, turn sync off and revoke the Pawprint token in your Home Assistant profile.'}</p>
          <button className="btn primary" onClick={close}>Done</button>
        </div>
      </div>
    </dialog>;
  }

  function IntegrationCards({modes,busy,results,test,help,demo,health={},retry}) {
    const labels={off:'Off',test:'Ready to test',sync:'Sync enabled',incomplete:'Finish setup'};
    return <section className="connections">
      <p>{demo?'Explore the setup guides here. Calendar and home sync stay off in the demo.':'Choose where you’d like to see your pets’ care schedule. You can use either service, both, or neither.'}</p>
      {connections.map(service=>{
        const {id,name,action,text,sample,example}=service;
        const info=health[id]||{};
        const when=stamp=>new Date(stamp*1000).toLocaleString();
        const mode=modes[id],ready=!demo && (mode==='test'||mode==='sync');
        return <article className={'connection card '+id} key={id}>
          <div className="connection-head">
            <span className="connection-icon"><I name={id==='google'?'calendar':'house'} size={25}/></span>
            <h2>{name}</h2><span className={'pill '+(mode==='sync'?'sage':mode==='off'?'gray':'amber')}>{labels[mode]}</span>
          </div>
          <h3>{action}</h3><p>{text}</p>
          <div className="connection-note"><I name="bell" size={16}/><span><b>{sample}</b> · {example}</span></div>
          {mode==='sync'&&!demo&&<div className="sync-info" role="status">
            <b>{info.running?'Checking now…':info.error?'Sync needs attention':info.lastSuccess?'Last sync succeeded':'Waiting for the first check'}</b>
            {info.lastSuccess&&<p>{when(info.lastSuccess)} · {info.count} scheduled item{info.count===1?'':'s'}</p>}
            {info.error&&<p>{info.error}</p>}
            {info.nextCheck&&<p>Next check · {when(info.nextCheck)}</p>}
            {retry&&<button className="btn ghost sm" disabled={!!busy||info.running} onClick={()=>retry(id)}>{busy==='retry-'+id?'Syncing…':info.error?'Retry sync':'Sync now'}</button>}
          </div>}
          <div className="connection-buttons">
            <button className={'btn '+(ready?'ghost':'primary')} aria-haspopup="dialog" onClick={()=>help(service)}>
              {ready||demo?'Setup guide':mode==='incomplete'?'Finish setup':'How to connect'} <I name="chevron" size={15}/></button>
            {ready && <button className="btn primary" disabled={!!busy} onClick={()=>test(id)}>{busy===id?'Testing…':'Test connection'}</button>}
          </div>
          {ready && <small>{service.test}</small>}
          <div role="status">{busy!==id && results[id] && <p className="connection-result">{results[id].ok?'Connection verified. ':'Test failed. '}{results[id].message}</p>}</div>
        </article>;
      })}
      <footer><I name="lock" size={18}/><span>When sync is on, Pawprint checks for changes every 15 minutes. It shares pet names, care titles and dates, including appointment times. Medical notes and files stay in Pawprint.</span></footer>
    </section>;
  }

  function Integrations({refresh}) {
    const [guide,setGuide] = useState(null);
    const [modes, setModes] = useState(null);
    const [busy, setBusy] = useState('');
    const [results, setResults] = useState({});
    useEffect(() => {
      fetch('/api/integrations', {cache:'no-store'}).then(r => {
        if (!r.ok) throw Error();
        return r.json();
      }).then(setModes).catch(() => setModes({}));
    }, []);
    const [health,setHealth]=useState({});
    useEffect(()=>{
      if(!modes||!Object.values(modes).includes('sync')||busy)return;
      let live=true;
      const poll=()=>fetch('/api/integrations/status',{cache:'no-store'}).then(r=>r.json()).then(v=>{if(live)setHealth(v)}).catch(()=>{
        if(live)setHealth({google:{error:'Unable to read sync status.'},home:{error:'Unable to read sync status.'}});
      });
      poll();const timer=setInterval(poll,30000);
      return ()=>{live=false;clearInterval(timer)};
    },[modes,busy]);
    async function retry(service){
      setBusy('retry-'+service);
      try{
        const r=await fetch('/api/integrations/retry',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({service})});
        const body=await r.json();
        if(!r.ok)throw Error(body.message);
        setHealth(body.status);
      }catch(err){window.alert(err.message||'Sync interrupted. Try again.')}
      finally{setBusy('')}
    }
    async function test(service) {
      setBusy(service);
      let result;
      try {
        const response = await fetch('/api/integrations/test', {
          method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({service})
        });
        result = await response.json();
      } catch {
        result = {ok:false, message:'Connection interrupted. Check the service for a leftover test record.'};
      }
      setResults(old => ({...old, [service]:result}));
      setBusy('');
    }
    if (!modes) return <p>Checking settings…</p>;
    if (!modes.google || !modes.home) return <p role="alert">Could not load integration settings. Reload to try again.</p>;
    return <>
      <window.AISettings refresh={refresh}/>
      <IntegrationCards health={health} retry={retry} modes={modes} busy={busy} results={results} test={test} help={setGuide} demo={window.DATA.demo}/>
      {guide && <SetupHelp service={guide} close={()=>setGuide(null)}/>}
    </>;
  }

  function About({version, demo}) {
    const [busy,setBusy] = useState(false);
    const [result,setResult] = useState(null);
    const repo = 'https://github.com/Paris-Mountain-Labs-LLC/Pawprint-Pet-Medical-Tracker';
    async function check() {
      setBusy(true);
      setResult(null);
      try {
        const response = await fetch(API_BASE+'/api/check-update', {method:'POST', headers:{'Content-Type':'application/json'}});
        if (!response.ok) throw Error();
        setResult(await response.json());
      } catch {
        setResult({error:true});
      } finally {
        setBusy(false);
      }
    }
    return <div className="content grid">
      <section className="card pad">
        <h2>Pawprint Pet Medical Tracker</h2>
        <p>Installed version <strong>{version || 'Unknown'}</strong></p>
        <p>{demo ? 'Update checks are off for the demo.' : 'Check GitHub for newer releases, including betas while you run a beta. No household records are sent. Updates are installed manually.'}</p>
        {!demo && <button type="button" className="btn primary" disabled={busy} onClick={check}>{busy?'Checking…':'Check for updates'}</button>}
        <p role="status" aria-live="polite">{result && (result.error ? 'Could not reach GitHub. Try again later or open the release list.' :
          !result.latest ? 'No matching releases found.' : result.available ?
          <>Update available <a href={repo+'/releases/tag/'+result.latest} target="_blank" rel="noreferrer">{result.latest}</a>. Back up your records and uploads before upgrading.</> :
          'You’re up to date. Latest release: '+result.latest)}</p>
      </section>
      <section className="card pad"><h2>Help and project links</h2>
        <div className="care-actions">{[['User guide','#using-pawprint'],['Release notes','/releases'],['Report an issue','/issues/new/choose'],['MIT license','/blob/main/LICENSE']].map(([label,path])=>
          <a className="btn ghost" key={label} href={repo+path} target="_blank" rel="noreferrer">{label}</a>)}</div>
        <p>Use fictional examples in issue reports. Keep pet records and credentials private.</p>
      </section></div>;
  }

  const appearanceKey = 'pawprint.appearance.v1';
  const appearanceOptions = ['system', 'light', 'dark'];
  function storedAppearance() {
    try {
      const value = window.localStorage.getItem(appearanceKey);
      if (appearanceOptions.includes(value)) return value;
    } catch {}
    return 'system';
  }

  function App() {
    const [appearance, setAppearance] = useState(storedAppearance);
    React.useLayoutEffect(() => {
      document.documentElement.dataset.appearance = appearance;
      try { window.localStorage.setItem(appearanceKey, appearance); } catch {}
    }, [appearance]);
    const saved = {};
    const [screen, setScreen] = useState(saved.screen || 'dashboard');
    const [petId, setPetId] = useState(saved.petId || '');
    const [petTab, setPetTab] = useState(saved.petTab || 'overview');
    const [modal, setModal] = useState(null);
    const Setup=window.PawprintFirstSetup;
    const [setup,setSetup]=useState(Setup?null:{});
    const [setupOpen,setSetupOpen]=useState(false);
    useEffect(()=>{
      if(!Setup)return;
      let active=true;
      window.PawprintSetupPrefs.load().then(value=>{
        if(active){setSetup(value||{});setSetupOpen(value?.status==='active')}
      },()=>{if(active)setSetup({})});
      return ()=>{active=false};
    },[Setup]);
    function setupChanged(value) {
      setSetup(value);
      setSetupOpen(value.status==='active');
    }
    const [navOpen, setNavOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [limit,setLimit]=useState(30),[category,setCategory]=useState('All');
    const [schedule,setSchedule]=useState({key:0,view:'upcoming'});
    const [notice,announce]=useState('');
    const [mobile,setMobile]=useState(()=>matchMedia('(max-width:900px)').matches);
    const searchHistory=React.useRef(new Map());
    const menu=React.useRef(null),menuButton=React.useRef(null);
    useEffect(()=>{
      const query=matchMedia('(max-width:900px)');
      function resize(){setMobile(query.matches);setNavOpen(false)}
      function restore(e){
        const old=searchHistory.current.get(e.state?.pawSearch);
        if(!old){setSearch('');return}
        setSearch(old.search);setLimit(old.limit);setCategory(old.category);setNavOpen(false);
        requestAnimationFrame(()=>{
          document.getElementById('result-'+old.i)?.focus({preventScroll:true});
          window.scrollTo(0,old.y);
          document.querySelector('.main').scrollTop=old.scroll;
        });
      }
      query.addEventListener('change',resize);
      window.addEventListener('popstate',restore);
      return ()=>{query.removeEventListener('change',resize);window.removeEventListener('popstate',restore)};
    },[]);
    function closeMenu(){setNavOpen(false);requestAnimationFrame(()=>menuButton.current?.focus())}
    useEffect(()=>{
      if(!navOpen)return;
      // Focus can be rejected while the previous drawer state is still inert.
      // Retry once after its entrance animation, without stealing focus from the menu.
      const focusMenu=()=>{
        if(menu.current&&!menu.current.contains(document.activeElement))
          menu.current.querySelector('button')?.focus({preventScroll:true});
      };
      const frame=requestAnimationFrame(focusMenu);
      const retry=setTimeout(focusMenu,300);
      const escape=e=>{if(e.key==='Escape'){e.preventDefault();closeMenu()}};
      document.addEventListener('keydown',escape);
      return ()=>{cancelAnimationFrame(frame);clearTimeout(retry);document.removeEventListener('keydown',escape)};
    },[navOpen]);
    useEffect(()=>{
      if(!notice)return;
      const timer=setTimeout(()=>announce(''),3500);return ()=>clearTimeout(timer);
    },[notice]);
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
        announce(({complete:'Reminder completed',snooze:'Snoozed for seven days',dose:'Dose logged',refill:'Refill saved'})[body.action]||'Care updated');
        return true;
      } catch(e) { window.alert(e.message); return false; }
      finally {busy.current=false;}
    }
    const D = data;
    const pet = D.pets.find(p => p.id === petId);
    const scheduleCount = (D.care || []).filter(c=>!c.snooze && c.days<=0).length;

    function applyData(next) {
      window.PawprintPruneDocumentReviewDrafts?.(next);
      if (modal?.type==='pet' && !data.pets.length && next.pets.length) setModal(null);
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

    function go(s, id, tab, target) {
      setSearch('');setLimit(30);setCategory('All');
      if(s==='schedule')setSchedule(old=>({key:old.key+1,view:tab||(scheduleCount?'due':'upcoming')}));
      requestAnimationFrame(()=>{
        const el=target&&document.getElementById(target);
        if(el){el.focus();el.scrollIntoView({block:'center'})}
        else {window.scrollTo(0,0);document.querySelector('.topbar h1')?.focus({preventScroll:true})}
      });
      if (id) setPetId(id);
      if (tab) setPetTab(tab); else if (s === 'pet' && !tab) setPetTab('overview');
      setScreen(s); setNavOpen(false);
      const c = document.querySelector('.main'); if (c) c.scrollTop = 0;
    }
    const openModal = (type, item = null, initialDate, preferredPet) => {
      setNavOpen(false);setModal({ type, item, initialDate, preferredPet });
    };
    const reviewUpload=(doc,petId,file)=>setModal({type:'documentReview',item:{...doc,petId},file});
    async function removeItem(path, message) {
      if (message && !window.confirm(message)) return;
      const res = await fetch(API_BASE + path, { method: 'DELETE' });
      const result = await res.json();
      if (!res.ok || !result.ok) {
        window.alert(result.error || 'Delete failed');
        return;
      }
      if(path.startsWith('/api/pets/'))go('dashboard');
      applyData(result.data);announce('Deleted');
    }

    function SearchResults() {
      const q = search.trim().toLowerCase();
      const rows = [];
      const hit = (...values) => values.filter(Boolean).join(' ').toLowerCase().includes(q);
      D.pets.forEach(p => {
        if (hit(p.name, p.species, p.breed, p.microchip)) rows.push({ icon: 'paw', tone: 'coral', title: p.name, sub: U.petSubtitle(p), action: () => go('pet', p.id, 'overview') });
        (D.records[p.id] || []).forEach(r => {
          if (hit(r.title, r.type, r.by, r.place, r.note, p.name)) rows.push({ icon: 'book', tone: 'blue', title: r.title, sub: `${p.name} · ${U.fmtDate(r.date)} · ${r.type}`, action: () => go('pet', p.id, 'records','record-'+r.id) });
        });
        (D.documents[p.id] || []).forEach(d => {
          if (hit(d.name, d.kind, d.tag, p.name)) rows.push({ icon: 'doc', tone: 'blue', title: d.name, sub: `${p.name} · ${d.tag || 'Document'} · ${U.fmtDate(d.date)}`, action: () => go('pet', p.id, 'documents','document-'+d.id) });
        });
        (D.vaccines[p.id] || []).forEach(v => {
          if (hit(v.name, v.type, v.by, p.name)) rows.push({ icon: 'syringe', tone: 'amber', title: v.name, sub: v.status==='history' ? `${p.name} · History · given ${U.fmtDate(v.given)}` : `${p.name} · ${U.relDue(v.due)}`, action: () => go('pet', p.id, 'health') });
        });
        (D.meds[p.id] || []).forEach(m => {
          if (hit(m.name, m.purpose, m.dose, m.freq, p.name)) rows.push({ icon: 'pill', tone: 'coral', title: m.name, sub: [p.name,m.purpose||m.dose||'Medication'].join(' · '), action: () => go('pet', p.id, 'health') });
        });
      });
      D.visits.forEach(v => {
        const p = D.pets.find(p => p.id === v.petId);
        if (hit(v.title, v.kind, v.place, v.with, p && p.name)) rows.push({ icon: 'calendar', tone: 'sage', title: v.title, sub: [p?.name||'Pet',U.fmtDate(v.date),v.time].filter(Boolean).join(' · '), action: () => go('schedule',null,v.upcoming?'upcoming':'history') });
      });
      D.reminders.forEach(r => {
        const p = D.pets.find(p => p.id === r.petId);
        if (hit(r.title, r.kind, r.detail, p && p.name)) rows.push({ icon: 'bell', tone: ['due','overdue'].includes(r.status) ? 'coral' : 'amber', title: r.title, sub: `${p ? p.name : 'Pet'} · ${r.status==='snoozed'?'Snoozed until '+U.fmtDate(r.snooze):U.relDue(r.due)}`, action: () => go('dashboard') });
      });
      D.vets.forEach(v => {
        if (hit(v.name, v.contact, v.role, v.phone, v.email, v.address)) rows.push({ icon: 'vet', tone: v.emergency ? 'coral' : 'sage', title: v.name, sub: [v.role,v.contact||v.phone].filter(Boolean).join(' · '), action: () => go('vets') });
      });
      const kinds={doc:'Documents',book:'Records',paw:'Pets',syringe:'Vaccines',pill:'Medication',calendar:'Appointments',bell:'Reminders',vet:'Clinics'};
      const matches=rows.filter(r=>category==='All'||r.icon===category);
      function follow(r,i){
        const key=String(Date.now());
        searchHistory.current.set(key,{search,category,limit,i,y:scrollY,scroll:document.querySelector('.main').scrollTop});
        history.replaceState({pawSearch:key},'');history.pushState({},'');
        r.action();
      }
      return (
        <div className="content rise">
          <div className="card pad">
            <window.CardHead title={`Search results for "${search.trim()}"`} />
            <div className="rowlist">
              <label>Filter results <select className="input" value={category} onChange={e=>{setCategory(e.target.value);setLimit(30)}}><option>All</option>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
              <p role="status">{matches.length} results</p>
              {matches.slice(0, limit).map((r, i) => (
                <button key={i} className="lrow" type="button" id={"result-"+i} onClick={()=>follow(r,i)} style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none' }}>
                  <div className={'itile ' + r.tone} style={{ width: 38, height: 38 }}><I name={r.icon} size={18} /></div>
                  <div className="meta"><b>{r.title}</b><span>{r.sub}</span></div>
                  <I name="chevron" size={16} color="var(--muted)" />
                </button>
              ))}
              {matches.length>limit&&<button className="btn ghost" onClick={()=>setLimit(limit+30)}>Show more results</button>}
              {matches.length === 0 && <p className="muted" style={{ fontSize: 14, padding: 8 }}>No matching records found.</p>}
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
    if (!loading && setup!==null && !D.demo && Setup &&
        (setupOpen || (!D.pets.length && !setup.status && !modal)))
      return <Setup data={D} progress={setup} onData={applyData} onProgress={setupChanged}/>;
    if (loading || (Setup && setup===null)) return <div className="app"><main className="main"><div className="content rise"><div className="card pad">Loading pet records...</div></div></main></div>;
    if(!D.pets.length)return <main className="card pad welcome">
      <h1>Welcome to Pawprint Pet Medical Tracker</h1><p>Set up your household and add your first pet. Everyone who can open this installation shares its records.</p>
      <button className="btn ghost" onClick={()=>openModal('household',D.household)}>Edit household</button>
      <button className="btn primary" onClick={()=>openModal('pet')}>Add a pet</button>
      {Setup && <button className="btn ghost" onClick={()=>setSetupOpen(true)}>Start guided setup</button>}
      <details style={{marginTop:20}}><summary style={{cursor:"pointer"}}>Optional integrations</summary><Integrations refresh={refreshData} /></details>
      {modal && <window.AppModal {...modal} onClose={()=>setModal(null)} onSaved={applyData}/>}</main>;

    const [title, sub] = screen === 'pet' && pet ? [pet.name, U.petSubtitle(pet)] : TITLES[screen] || TITLES.dashboard;

    return (
      <div className="app">
        {navOpen && <div className="nav-scrim" onClick={closeMenu}></div>}
        {/* SIDEBAR */}
        <aside ref={menu} inert={mobile&&!navOpen} aria-label="Main menu" id="navigation" className={'sidebar' + (navOpen ? ' open' : '')}>
          {mobile&&<button className="btn ghost" onClick={closeMenu}>Close menu</button>}
          <div className="brand">
            <div className="mark"><I name="paw" size={23} color="#fff" /></div>
            <div><div className="bt">Pawprint</div><div className="bs">Pet Medical Tracker</div></div>
          </div>
          <div className="navlbl">Menu</div>
          {NAV.map(n => (
            <button key={n.id} aria-current={!search.trim()&&screen===n.id?'page':undefined} className={'navitem' + (screen === n.id ? ' on' : '')} onClick={() => go(n.id)}>
              <I name={n.icon} size={20} /> {n.label}
              {n.id === 'schedule' && scheduleCount > 0 && <span className="badge">{scheduleCount}</span>}
            </button>
          ))}
          <div className="navlbl">Your pets</div>
          {D.pets.map(p => (
            <button key={p.id} aria-current={!search.trim()&&screen==='pet'&&petId===p.id?'page':undefined} className={'spet'  + (screen === 'pet' && petId === p.id ? ' on' : '')} onClick={() => go('pet', p.id, 'overview')}>
              <img className="pa" src={p.photo} alt="" />
              <div style={{ minWidth: 0 }}><b>{p.name}</b><small>{p.breed || p.species}</small></div>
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
        <main className="main" inert={mobile&&navOpen}>
          <header className="topbar">
            <button ref={menuButton} aria-controls="navigation" aria-expanded={navOpen} className="iconbtn menubtn" type="button" aria-label="Open menu" title="Open menu" onClick={() => setNavOpen(true)}><I name="menu" size={20} /></button>
            <div className="ttl"><h1 tabIndex={-1}>{search.trim()?"Search":title}</h1><div className="sub">{sub}</div></div>
            <div className="sp"></div>
            <div className="search" role="search"><I name="search" size={16}/>
              <input id="find-records" aria-label="Search records" type="search" placeholder="Search records…" value={search} onChange={e=>{setSearch(e.target.value);setCategory('All');setLimit(30)}}/>
              {search&&<button type="button" className="clear-query" aria-label="Clear search" onClick={()=>{setSearch('');document.getElementById('find-records').focus()}}>Clear</button>}
            </div>
            <button className="iconbtn" title="Open schedule" onClick={() => go('schedule')}><I name="bell" size={19} />{scheduleCount>0 && <span className="dot"></span>}</button>
            <button className="btn primary" aria-label="Add record" onClick={() => openModal('record')}><I name="plus" size={16} /> <span className="hide-sm">Add record</span></button>
          </header>

          {search.trim()
            ? <SearchResults />
            : <>
          {screen==='about'&&<About version={D.version} demo={D.demo}/>}
          {screen==='settings'&&<div className="content grid">
            <section className="card pad appearance-panel">
              <h2>Appearance</h2>
              <div className="field">
                <label htmlFor="pawprint-appearance">Theme</label>
                <select id="pawprint-appearance" className="input appearance-select" value={appearance}
                        onChange={e=>setAppearance(e.target.value)}>
                  <option value="system">Match the device</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </div>
              <p className="muted">This preference applies on this device.</p>
            </section>
            <section className="card pad"><h2>Household</h2><p>{D.household.label}</p>
              <button className="btn ghost" onClick={()=>openModal('household',D.household)}>Edit household profile</button></section>
            <section className="card pad"><h2>Household backups</h2>
              <p>Both downloads contain private records for every pet. Neither includes uploaded files. For sharing, choose Export vet records on a pet profile.</p>
              <div className="care-actions"><a className="btn ghost" href="/api/export/json">Download records (JSON)</a>
                <a className="btn ghost" href="/api/export/sqlite">Download database (SQLite)</a></div>
              <p>Daily backups in /data/backups include the database and linked uploads. Keep an encrypted copy off this computer.</p></section>
          </div>}
          {screen === 'integrations' && <div className="content rise"><Integrations refresh={refreshData} /></div>}
          {screen === 'dashboard' && <>
            {Setup && !D.demo && setup && setup.status!=='done' && <div className="content setup-resume">
              <section className="card pad"><h2>Set up your pet’s records</h2>
                <p className="muted">Add a document, review its details, and fill in anything still missing.</p>
                <button className="btn primary" onClick={()=>setSetupOpen(true)}>{setup.status?'Finish setup':'Start guided setup'}</button>
              </section>
            </div>}
            <window.Dashboard act={act} go={go} openModal={openModal} removeItem={removeItem} />
          </>}
          {screen === 'schedule' && <window.Schedule key={schedule.key} initialView={schedule.view} act={act} go={go} openModal={openModal} removeItem={removeItem} />}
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
                      {pet.breed && <span className="pill gray">{pet.breed}</span>}
                      {pet.ageText && <span className="pill gray">{pet.ageText}</span>}
                      {[pet.sex,pet.altered].some(Boolean) && <span className="pill gray">{[pet.sex,pet.altered].filter(Boolean).join(' · ')}</span>}
                    </div>
                  </div>
                  <div className="pethero-actions">
                    <button className="btn ghost sm" onClick={()=>setModal({type:'vetExport'})}><I name="download" size={15}/> Export vet records</button>
                    <button className="btn ghost sm" onClick={() => openModal('pet', pet)}><I name="edit" size={15} /> Edit</button>

                    <button className="btn primary sm" onClick={() => openModal('record')}><I name="plus" size={15} /> Add record</button>
                  </div>
                </div>
                <div className="pethero-stats">
                  <div><span>Weight</span><b>{Number.isFinite(pet.weight) ? pet.weight + ' ' + pet.weightUnit : 'Not recorded'}</b></div>
                  <div><span>Vaccines</span><b>{(D.vaccines[pet.id] || []).filter(v=>v.status!=="history").length} tracked</b></div>
                  <div><span>Medications</span><b>{(D.meds[pet.id] || []).length} active</b></div>
                  <div><span>Microchip</span><b style={{ fontSize: 13 }}>{pet.microchip ? '•••• ' + String(pet.microchip).slice(-4) : 'Not recorded'}</b></div>
                </div>
              </div>

              <div className="tabs pet-tabbar" style={{ margin: '18px 0' }}>
                {PET_TABS.map(t => (
                  <button key={t.id} aria-pressed={petTab===t.id} className={'tab' + (petTab === t.id ? ' on' : '')} onClick={() => setPetTab(t.id)}>
                    <I name={t.icon} size={16} /> {t.label}
                  </button>
                ))}
              </div>

              {React.createElement(window.PetTabs[petTab], { pet, go, openModal, removeItem, act })}
              {petTab==='overview'&&<details className="pet-management"><summary>Manage profile</summary>
                {D.pets.length>1?                    <button className="btn ghost sm" onClick={() => removeItem(`/api/pets/${pet.id}`, `Delete ${pet.name}? This removes the profile and its related records from the tracker.`)}><I name="x" size={15} /> Delete pet</button>:<p>Keep at least one pet profile.</p>}</details>}
            </div>
          )}
          </>}
          <div role="status" className={notice?'care-notice':'visually-hidden'}>{notice}</div>
        </main>

        {modal?.type==='documentReview' ? <window.PawprintDocumentReview doc={modal.item} pet={D.pets.find(p=>p.id===modal.item.petId)} file={modal.file} onClose={()=>setModal(null)} onSaved={applyData}/> : modal?.type==='vetExport' ? <window.VetExport data={D} pet={pet} close={()=>setModal(null)}/> : modal && <window.AppModal type={modal.type} item={modal.item} initialDate={modal.initialDate} preferredPet={modal.preferredPet} pet={screen === 'pet' ? pet : null} onClose={() => setModal(null)} onSaved={applyData} onReview={reviewUpload} />}
      </div>
    );
  }
  window.PetApp = App;
})();
