(function () {
  const { useState, useEffect } = React;
  const Icon = window.Icon;
  const modes = {
    off: ['Off','Blocks all access. You can turn this key back on later.'],
    read: ['Read only','Can look up records. Changes are blocked.'],
    review: ['Review first','Requests wait here until you approve or reject them.'],
    auto: ['Automatic','Saves immediately, including medication doses and next due dates.']
  };
  const stamp = value => new Date(value*1000).toLocaleString();

  function Client({client, send, busy}) {
    const [mode, setMode] = useState(client.mode);
    const [chip, setChip] = useState(!!client.chip);
    const dirty = mode !== client.mode || chip !== !!client.chip;
    return <div className="ai-row">
      <div className="ai-line">
        <strong>{client.name}</strong>
        <span className={'pill '+(client.mode==='auto'?'amber':'gray')}>{modes[client.mode][0]}</span>
        <small>{client.last_used?'Last used '+stamp(client.last_used):'Not used yet'}</small>
      </div>
      <div className="ai-line">
        <label>Access <select aria-label={'Access for '+client.name} value={mode} onChange={e=>setMode(e.target.value)}>
          {Object.entries(modes).map(([id,[name]])=><option key={id} value={id}>{name}</option>)}
        </select></label>
        <label><input type="checkbox" checked={chip} disabled={mode==='off'} onChange={e=>setChip(e.target.checked)}/> Include microchip numbers</label>
      </div>
      <p>{modes[mode][1]} {dirty && 'Saving cancels pending requests for this assistant.'}</p>
      <div className="ai-line">
        <button className="btn primary" disabled={busy||!dirty} onClick={()=>send('update',{id:client.id,mode,chip})}>Save access</button>
        <button className="btn ghost" disabled={busy} onClick={()=>{
          if(confirm('Revoke access for '+client.name+'? Its key will stop working and pending changes will be cancelled.'))send('revoke',{id:client.id});
        }}>Revoke key</button>
      </div>
    </div>;
  }

  window.AISettings = function AISettings({refresh}) {
    const [data,setData]=useState(null), [name,setName]=useState(''), [secret,setSecret]=useState('');
    const [busy,setBusy]=useState(false), [error,setError]=useState(''), [notice,setNotice]=useState('');
    const version=React.useRef(0);
    async function request(action,fields={}) {
      const id=++version.current;
      if(action){setBusy(true);setNotice('')}
      try {
        const response=await fetch('/api/ai',action?{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields})
        }:{cache:'no-store'});
        const body=await response.json();
        if(!response.ok)throw Error(body.error||'Unable to load assistant access.');
        if(id!==version.current)return;
        const {token,...next}=body;
        setData(next);setError('');
        if(action==='create'){setSecret(token);setName('')}
        if(action==='revoke')setSecret('');
        if(action)setNotice(({create:'Read-only key created.',update:'Access saved.',revoke:'Key revoked.',
          approve:'Change saved.',reject:'Request rejected.',undo:'Change undone.'})[action]);
        if(action==='approve'||action==='undo')await refresh();
      }catch(err){if(id===version.current)setError(err.message||'Refresh and check the result.')}
      finally{if(action)setBusy(false)}
    }
    useEffect(()=>{
      if(busy)return;
      if(!data)request();
      const timer=setInterval(()=>{if(!document.hidden)request()},15000);
      return ()=>clearInterval(timer);
    },[busy]);
    const pending=data?.changes.filter(c=>c.state==='pending')||[];
    const history=data?.changes.filter(c=>c.state!=='pending')||[];
    function entry(c) {
      return <div className="ai-row" key={c.id}>
        <div className="ai-line"><strong>{c.name}</strong><span className="pill gray">{c.state}</span><small>{stamp(c.created)}</small></div>
        <p>{c.summary}</p>
        {c.state==='pending'?<div className="ai-line">
          <button className="btn primary" disabled={busy} onClick={()=>request('approve',{id:c.id})}>Approve</button>
          <button className="btn ghost" disabled={busy} onClick={()=>request('reject',{id:c.id})}>Reject</button>
        </div>:['approved','automatic'].includes(c.state)&&<button className="btn ghost" disabled={busy} onClick={()=>{
          if(confirm('Undo this entry? '+c.summary))request('undo',{id:c.id});
        }}>Undo</button>}
      </div>;
    }
    return <section className="connection card ai-panel" aria-label="AI assistants">
      <div className="connection-head">
        <span className="connection-icon"><Icon name="lock" size={24}/></span>
        <h2>AI assistants</h2>
        <span className="pill sage">{data?data.clients.filter(c=>c.mode!=='off').length+' active':'Loading…'}</span>
        <button className="btn ghost" disabled={busy} onClick={()=>request()}>Refresh</button>
      </div>
      <p>Give each assistant its own key. It can read every pet’s profile, medication and vaccine history, medical record titles, weights and due care. Files and private notes stay out of responses.</p>
      <div role="status">{notice}</div>
      {error&&<div role="alert">{error}</div>}
      {!!pending.length&&<section className="ai-review"><h3>Waiting for review ({pending.length})</h3>{pending.map(entry)}</section>}
      {data&&<>
        {data.clients.map(client=><Client key={client.id+':'+client.mode+':'+client.chip} client={client} send={request} busy={busy}/>)}
        <h3>Add an assistant</h3>
        <p>New keys start with read-only access. Enable changes to log weights, record doses, add appointments and record completed vet visits. Appointments stay on your schedule and do not book a clinic.</p>
        {!secret?<form className="ai-line" onSubmit={e=>{e.preventDefault();request('create',{name:name.trim()})}}>
          <label>Assistant name <input type="text" placeholder="e.g. Claude on laptop" maxLength={48} required value={name} onChange={e=>setName(e.target.value)}/></label>
          <button className="btn primary" disabled={busy||!name.trim()}>Create key</button>
        </form>:<div className="ai-review">
          <strong>Save this key now. It appears only once.</strong>
          <input type="text" readOnly aria-label="New assistant key" onFocus={e=>e.target.select()} value={secret}/>
          <div className="ai-line"><button className="btn ghost" onClick={async()=>{
            try{await navigator.clipboard.writeText(secret);setNotice('Key copied.')}
            catch{setNotice('Select the key and copy it manually.')}
          }}>Copy key</button><button className="btn ghost" onClick={()=>setSecret('')}>Hide key</button></div>
        </div>}
        <details><summary>Connect a local MCP client</summary>
          <p>Build the mcp service alongside Pawprint. In your client, use the Compose project folder, set PAW_AI_KEY in its private environment, and start the following command with your installation’s project name. Never paste the key into a chat.</p>
          <code>docker compose -p YOUR_PROJECT run --rm --no-deps -T mcp</code>
          <p>Try “List my pets.” Remote assistants need a separate authenticated gateway. Anyone with a key can use its permissions.</p>
        </details>
        <details><summary>Change history ({history.length})</summary>
          <p>Latest 100 decisions and automatic saves. Undo removes an unchanged entry and restores the previous due date for a dose.</p>
          {history.length?history.map(entry):<p>No assistant changes yet.</p>}
        </details>
      </>}
    </section>;
  };
})();
