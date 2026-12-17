(function(){
  const {useState,useEffect,useRef}=React;
  const M=require('./vet-records.cjs');
  function Portrait({pet}){
    const [failed,setFailed]=useState(false);
    return pet.photo?.startsWith('/api/uploads/')&&!failed?
      <img className="vx-pic" alt="" src={pet.photo} onError={()=>setFailed(true)}/>:
      <span className="vx-pic" aria-hidden="true">{Array.from(pet.name.trim())[0]?.toUpperCase()||'?'}</span>;
  }
  function Check({value,change,children}){
    return <label><input type="checkbox" checked={!!value} onChange={e=>change(e.target.checked)}/>{children}</label>;
  }
  function PetOptions({data,p,o,update,show}){
    const docs=(data.documents[p.id]||[]).filter(d=>d.filePath);
    const appointments=M.eligible(data,p.id);
    const toggle=(key,id,on)=>update({[key]:on?[...(o[key]||[]),id]:(o[key]||[]).filter(k=>k!==id)});
    return <details className="vx-options">
      <summary>{p.name} · {p.species} · Extra details {o.docs?.length?'('+o.docs.length+' files)':''}
        {appointments.length>0&&(show.last||show.visits)&&<small>{o.confirm?.length||0} of {appointments.length} scheduled visits confirmed</small>}</summary>
      {appointments.length>0&&(show.last||show.visits)&&<fieldset><legend>Confirm completed visits</legend>
        <p>Medical visit records are included automatically. Confirm only visits that took place and aren’t already in medical records.</p>
        {appointments.map(v=><Check key={v.id} value={o.confirm?.includes(v.id)} change={on=>toggle('confirm',v.id,on)}>{M.date(v.date)} · {v.title}</Check>)}
      </fieldset>}
      {show.allergies&&<label>Additional allergies or reactions<textarea maxLength="600" value={o.reactions||''} onChange={e=>update({reactions:e.target.value})}/></label>}
      <label>Care instructions for this recipient<textarea maxLength="600" value={o.note||''} onChange={e=>update({note:e.target.value})}/></label>
      <fieldset><legend>Private details</legend>
        {p.photo?.startsWith('/api/uploads/')&&<Check value={o.photo} change={photo=>update({photo})}>Include pet photo</Check>}
        {p.microchip&&<Check value={o.chip} change={chip=>update({chip})}>Microchip ID</Check>}
        <Check value={o.costs} change={costs=>update({costs})}>Recorded visit and medical costs</Check>
        <Check value={o.notes} change={notes=>update({notes})}>Internal medical notes</Check>
        <label>Owner contact to share<input type="text" maxLength="200" value={o.contact||''} onChange={e=>update({contact:e.target.value})}/></label>
      </fieldset>
      <fieldset><legend>Original documents</legend>
        {docs.length?<><p>Includes each complete file, even hidden details and metadata. Check originals for private information. Open the PDF attachments in a compatible reader for signed originals.</p>
        {docs.map(d=><Check key={d.id} value={o.docs?.includes(d.id)} change={on=>toggle('docs',d.id,on)}>{d.name} · {M.date(d.date)}</Check>)}</>:<p>No uploaded files.</p>}
      </fieldset>
    </details>;
  }
  window.VetExport=function VetExport({data,pet,close}){
    const dialog=useRef(null);
    const [s,set]=useState(()=>M.choices(pet.id));
    const [result,setResult]=useState(null);
    const [page,turn]=useState(0);
    const current=result?.state===s&&result.data===data?result:null;
    const ready=current?.url;
    const sensitive=[...s.options.values()].some(o=>o.docs?.length||o.chip||o.notes||o.costs||o.contact?.trim()||o.photo);
    const preview=useRef(null);
    const [textOnly,setTextOnly]=useState(false);
    useEffect(()=>{
      const node=dialog.current,focus=document.activeElement;
      node.showModal();
      return ()=>{node.close();focus?.focus()};
    },[]);
    useEffect(()=>{
      const controller=new AbortController();
      let url;
      turn(0);
      const timer=setTimeout(async()=>{
        try{
          const packet=M.project(data,s);
          const {generate}=await import('./vet-pdf.js');
          const {bytes,pages}=await generate(packet,controller.signal);
          if(controller.signal.aborted)return;
          url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
          setResult({state:s,data,url,pages,filename:packet.filename,packet});
        }catch(error){
          if(!controller.signal.aborted)setResult({state:s,data,error:error.message||'Could not prepare this PDF.'});
        }
      },250);
      return ()=>{clearTimeout(timer);controller.abort();if(url)URL.revokeObjectURL(url)};
    },[s,data]);
    const selected=data.pets.filter(p=>s.ids.includes(p.id));
    const all=selected.length===data.pets.length;
    const select=ids=>set(M.select(s,ids));
    const choose=mode=>set({...s,mode,show:M.defaults(mode)});
    return <dialog ref={dialog} aria-labelledby="vx-title" className="vx" onCancel={e=>{e.preventDefault();close()}}>
      <div className="vx-header">
        <div><h2 id="vx-title">Export vet records</h2><p>Review your PDF. Nothing is sent automatically.</p></div>
        {ready?<a className="btn primary" href={ready} download={current.filename}>Download PDF</a>:<button className="btn primary" disabled>Download PDF</button>}
        <button className="btn ghost vx-mobile" onClick={()=>{preview.current.focus();preview.current.scrollIntoView({block:'start'})}}>Preview</button>
        <button className="btn ghost" onClick={close}>Close</button>
      </div>
      <div className="vx-body"><div className="vx-controls">
        <fieldset><legend>Choose pets</legend>
          <button className="vx-link" onClick={()=>select(all?[]:data.pets.map(p=>p.id))}>{all?'Clear all':'Select all'}</button>
          {data.pets.map(p=><label key={p.id} className="vx-pet"><Portrait pet={p}/><span><b>{p.name}</b><small>{[p.species,p.breed,p.ageText].filter(Boolean).join(' · ')}</small></span>
          <input type="checkbox" checked={s.ids.includes(p.id)} onChange={e=>select(e.target.checked?[...s.ids,p.id]:s.ids.filter(id=>id!==p.id))}/></label>)}
        </fieldset>
        <fieldset><legend>Who’s it for?</legend>
          {['board','vet'].map(mode=><label className="vx-choice" key={mode}><input type="radio" name="purpose" checked={s.mode===mode} onChange={()=>choose(mode)}/>
            <span><b>{mode==='board'?'Boarding / Grooming':'Vet handoff'}</b><small>{mode==='board'?'Vaccines and last completed visit':'Visits, tests and current care'}</small></span></label>)}
        </fieldset>
        {selected.length>0&&<p>Confirm visits, add care instructions or attach originals for each pet.</p>}
        {selected.map(p=><PetOptions key={p.id} data={data} p={p} show={s.show} o={s.options.get(p.id)||{}} update={change=>set({...s,options:new Map(s.options).set(p.id,{...s.options.get(p.id),...change})})}/>)}
        <details open><summary>Included sections</summary>
          {Object.entries(M.sections).map(([key,label])=><Check key={key} value={s.show[key]} change={v=>set({...s,show:{...s.show,[key]:v}})}>{label}</Check>)}
        </details>
        <details><summary>Dates and vaccine history</summary>
          <p>Filters dated history and appointments. The last completed visit and current care use the full record.</p>
          <div className="vx-dates">{['start','end'].map(k=><label key={k}>{k==='start'?'From':'Through'}<input type="date" value={s[k]} onChange={e=>set({...s,[k]:e.target.value})}/></label>)}</div>
          <Check value={s.latest} change={latest=>set({...s,latest})}>Keep the latest dose of each vaccine before the start if there’s no newer dose in range</Check>
        </details>
      </div>
      <section ref={preview} tabIndex={-1} className="vx-preview" aria-label="PDF preview">
        {sensitive&&<p className="vx-caution">Private details or files selected. Review each page and original before sharing.</p>}
        <div role="status">{!current?'Preparing preview…':current.error||[selected.length+' pet'+(selected.length===1?'':'s'),current.pages.length+' page'+(current.pages.length===1?'':'s')].join(' · ')}</div>
        {ready&&<>
          <button className="btn ghost sm vx-toggle" aria-pressed={textOnly} onClick={()=>setTextOnly(!textOnly)}>{textOnly?'Show PDF preview':'Read as text'}</button>
          {!textOnly&&<><div className="vx-nav"><button className="btn ghost sm" disabled={!page} onClick={()=>turn(page-1)}>Previous</button>
            <select aria-label="Preview page" value={page} onChange={e=>turn(Number(e.target.value))}>{current.pages.map((name,i)=><option key={i} value={i}>{i+1} · {name}</option>)}</select>
            <button className="btn ghost sm" disabled={page>=current.pages.length-1} onClick={()=>turn(page+1)}>Next</button></div>
          <iframe key={ready+page} title="Vet records PDF" src={ready+'#page='+(page+1)+'&view=FitH&toolbar=0'}/></>}
          <a href={ready} target="_blank" rel="noopener">Open full PDF in a new tab</a>
          <small>{current.filename}</small>
          {textOnly&&<div className="vx-reader"><p>Owner-provided Pawprint summary · {M.date(current.packet.today)}. This is not a veterinarian-issued certificate.</p>{current.packet.pets.map((p,i)=><section key={i}><h3>{p.name}</h3><p>{p.identity}</p>{p.tables.map(t=><div key={t.title}><b>{t.title}</b>{t.rows.length?t.rows.map((row,j)=><p key={j}>{row.map((value,c)=>row.length===1?value:t.cols[c]+' '+value).join(' · ')}</p>):<p>{t.empty}</p>}</div>)}</section>)}
          {current.packet.files.map(f=><p key={f.url}>Original · {f.pet} · {f.name}</p>)}</div>}
        </>}
      </section></div>
    </dialog>;
  };
})();
