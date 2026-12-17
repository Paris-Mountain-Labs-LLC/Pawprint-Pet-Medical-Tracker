(function () {
  const {useState} = React;
  window.CareList = function CareList({go,openModal,removeItem,act}) {
    const d = window.DATA;
    const [filter,setFilter] = useState(d.care.some(c=>!c.snooze&&c.days<=0)?'Due now':'All');
    const pet = id => d.pets.find(p=>p.id===id)?.name || 'Household';
    const tabs = ['Due now','All','Overdue','Today','Next 30 days','Later','Snoozed','History'];
    const rows = d.care.filter(c=>filter==='All' || (filter==='Due now'&&!c.snooze&&c.days<=0) || c.status===filter ||
      (filter==='Next 30 days' && c.status==='Soon') || (filter==='Later' && c.status==='Upcoming'));
    return <section className="card pad">
      <window.CardHead title="Care schedule" action="Add reminder" onAction={()=>openModal('reminder')}/>
      <div className="care-actions">{tabs.map(t=><button key={t} className={'tab '+(filter===t?'on':'')} aria-pressed={filter===t} onClick={()=>setFilter(t)}>{t}</button>)}</div>
      {filter==='History' ? (d.log.length ? d.log.map(e=><div className="care-row" key={e.id}>
        <strong>{pet(e.pet_id)} · {e.title}</strong><span>{e.action==='complete'?'Completed':e.action==='dose'?'Dose given':'Refilled'} · {e.happened.replace('T',' ')} {e.cost} {e.note}</span>
      </div>) : <p>No completed care yet.</p>) :
      rows.length ? rows.map(c=>{
        const r = d.reminders.find(x=>'r-'+x.id===c.key);
        return <div key={c.key} className="care-row">
          <div style={{flex:1,minWidth:155}}><b>{c.title}</b><div className="muted">{pet(c.petId)} · {window.U.fmtDate(c.due)} {c.time} {r?.repeat!=='once' && r?.repeat} {r?.detail}</div>
            {c.snooze && <small>Muted until {window.U.fmtDate(c.snooze)}</small>}</div>
          <span className={'pill '+(c.snooze?'gray':c.days<=0?'coral':c.days<=30?'amber':'sage')}>{c.snooze?'Snoozed':window.U.relDue(c.due)}</span>
          {r ? <div className="care-actions">
            <button className="btn ghost sm" onClick={()=>act({action:'complete',id:r.id,due:r.due})}>Complete</button>
            <button className="btn ghost sm" disabled={!!c.snooze} onClick={()=>act({action:'snooze',id:r.id,due:r.due})}>Snooze 7 days</button>
            <button className="btn ghost sm" onClick={()=>openModal('reminder',r)}>Edit</button>
            <button className="btn ghost sm" onClick={()=>removeItem('/api/reminders/'+r.id,'Delete this reminder?')}>Delete</button>
          </div> : <button className="btn ghost sm" onClick={()=>c.key.startsWith('visit-')?go('schedule'):go('pet',c.petId,'health')}>View</button>}
        </div>
      }) : <p className="muted">No care items in this view.</p>}
    </section>;
  };
  window.MedLog = function MedLog({m,act}) {
    const [mode,setMode]=useState(null);
    return <>
      <div className="care-actions">
        <button className="btn ghost sm" onClick={()=>setMode('dose')}>Log dose</button>
        <button className="btn ghost sm" onClick={()=>setMode('refill')}>Refill</button>
        <button className="btn ghost sm" onClick={()=>act({action:'retire',id:m.id})}>Retire</button>
      </div>
      {mode && <form key={mode} onSubmit={async e=>{
        e.preventDefault();
        if(await act({id:m.id,action:mode,...Object.fromEntries(new FormData(e.currentTarget))}))setMode(null);
      }}>
        <label>{mode==='dose'?'Given':'Purchased'}<input className="input" name="at" type="datetime-local" required defaultValue={new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)}/></label>
        <label>Next {mode} (blank clears date)<input className="input" type="date" name="following" min={window.DATA.today}/></label>
        {mode==='refill' && <label>Actual cost<input name="cost" className="input" defaultValue={m.cost||''}/></label>}
        <label>Notes<input name="note" className="input" placeholder={mode==='dose'?m.dose:'Quantity'}/></label>
        <button className="btn primary sm">Save {mode}</button>
        <button type="button" className="btn ghost sm" onClick={()=>setMode(null)}>Cancel</button>
      </form>}
    </>;
  };
})();
