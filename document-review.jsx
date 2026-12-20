(function(){
  const {extract}=require('./document-suggestions.cjs');
  const {useEffect,useState,useRef,useId}=React;
  const specs={
    vet:['Vet contact','vet',[['name','Clinic','text',true],['contact','Doctor'],['phone','Phone','tel'],['email','Email','email'],['address','Address']]],
    weight:['Weight','weight',[['weight','Weight','number',true],['weightUnit','Unit','unit',true],['date','Measurement date','date',true]]],
    appointment:['Booked appointment','visit',[['title','Title','text',true],['date','Appointment date','date',true],['time','Time','time'],['place','Clinic']]],
    reminder:['Follow-up reminder (not booked)','reminder',[['title','Title','text',true],['due','Reminder date','date',true],['detail','Details']]],
    medication:['Medication','medication',[['name','Medication','text',true],['dose','Dose'],['freq','Frequency']]]
  };
  const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLowerCase();
  function duplicate(d,pet,kind,f) {
    if(kind==='vet')return d.vets.some(v=>norm(v.name)===norm(f.name));
    if(kind==='medication')return (d.meds?.[pet.id]||d.medications?.[pet.id]||[]).some(v=>norm(v.name)===norm(f.name));
    if(kind==='weight') {
      const v=Number(f.weight)*(f.weightUnit===pet.weightUnit?1:(f.weightUnit==='lb'?0.45359237:1/0.45359237));
      return (d.weight?.[pet.id]||[]).some(w=>w.date===f.date&&Math.abs(Number(w.v)-v)<0.06);
    }
    if(kind==='appointment')return (d.visits||[]).some(v=>v.petId===pet.id&&v.date===f.date&&(String(v.time||'')===f.time||!v.time||!f.time));
    if(kind==='reminder')return (d.reminders||[]).some(v=>v.petId===pet.id&&v.due===f.due&&norm(v.title)===norm(f.title));
    return false;
  }
  function Draft({draft,pet,patient,document,onSaved,signal,onBusy}) {
    const [label,endpoint,fields]=specs[draft.kind], prefix=useId();
    const [saved,setSaved]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
    const lock=useRef(false), issued=useRef(false);
    const wrongPet=patient && norm(patient.value)!==norm(pet.name);
    async function save(e){
      e.preventDefault();
      if(lock.current||issued.current||saved)return;
      const data=Object.fromEntries(new FormData(e.currentTarget));
      const payload=Object.fromEntries(fields.map(([name])=>[name,String(data[name]||'').trim()]));
      if(fields.some(([key,,,required])=>required&&!payload[key])) {setError('Fill in the required fields.');return;}
      lock.current=true;onBusy(1);setBusy(true);setError('');
      try{
        const store=window.PawprintData, latest=await store.load();
        const target=latest.pets.find(p=>p.id===pet.id);
        if(!target||!latest.documents?.[pet.id]?.some(d=>d.id===document.id))throw Error('The source document or pet is no longer available.');
        if(wrongPet&&!data.confirmPet)throw Error('Check that this document belongs to the selected pet.');
        if((draft.kind==='reminder'&&payload.due<latest.today)||(draft.kind==='appointment'&&payload.date<latest.today))
          throw Error('Choose today or a future date.');
        if(draft.kind==='weight'&&payload.date>latest.today)throw Error('The measurement date cannot be in the future.');
        if(duplicate(latest,target,draft.kind,payload))throw Error('A similar entry already exists. Review the existing record rather than adding it again.');
        if(signal.aborted)return;
        issued.current=true;
        const next=await store.save({kind:endpoint,id:null,fields:{...payload,petId:pet.id,
          ...(draft.kind==='appointment'?{kind:'Follow-up'}:{}),
          ...(draft.kind==='reminder'?{kind:'visit',repeat:'once'}:{}),
          ...(draft.kind==='vet'?{role:'Primary care',assignedPets:[]}:{}),
        },files:{}});
        onSaved(next);setSaved(true);
      }catch(err){setError(issued.current?'Could not verify the save. Close and check the records before trying again.':err.message||'Could not check the existing records.');}
      finally{lock.current=false;setBusy(false);onBusy(-1);}
    }
    return <form className="scan-draft form-options" onSubmit={save} aria-labelledby={prefix} aria-busy={busy}>
      <h4 id={prefix}>{label}</h4>
      {saved?<p role="status">Saved.</p>:<>
      {draft.issues.map(issue=><p key={issue} className="muted">{issue}</p>)}
      {fields.map(([key,label,type='text',required])=>{
        const f=draft.fields[key], id=prefix+'-'+key;
        return <div key={key} className="field"><label htmlFor={id}>{label}{required?' (required)':''}</label>
          {type==='unit'?<select className="input" id={id} name={key} defaultValue={f?.value??''} required={required} disabled={busy}><option value="">Choose unit</option><option>lb</option><option>kg</option></select>:
          <input className="input" id={id} name={key} type={type} defaultValue={f?.value??''} required={required} maxLength={250}
            min={type==='number'?'0.01':undefined} max={type==='number'?'9999':undefined} step={type==='number'?'0.001':undefined} disabled={busy}
            aria-describedby={f?id+'-source':undefined}/>}
          {f&&<small id={id+'-source'} className="muted">Page {f.source.page}: {f.source.text}</small>}
        </div>;
      })}
      {draft.kind==='vet'&&<p className="muted">This adds a contact. It won’t replace the pet’s primary vet.</p>}
      {draft.kind==='medication'&&<p className="muted">Verify the label against the original. This won’t schedule doses or change an existing medication.</p>}
      {wrongPet&&<label><input name="confirmPet" type="checkbox" required/> I checked that this document belongs to {pet.name}.</label>}
      {error&&<p role="alert">{error}</p>}
      <button className="btn primary sm" type="submit" disabled={busy||issued.current}>{busy?'Saving…':'Confirm and save '+label.toLowerCase()}</button></>}
    </form>;
  }
  async function read(doc,pet,file,signal) {
    const store=window.PawprintData;
    if(window.PawprintDocumentOCR?.recognize) {
      if(!file) {
        const ref=store.documentURL(doc.id,{petId:pet.id});
        const bytes=await store.readFile(ref,signal);
        file=new File([bytes],doc.originalName||doc.name,{type:doc.mimeType||(doc.kind==='PDF'?'application/pdf':'')});
      }
      return {status:'ready',pages:await window.PawprintDocumentOCR.recognize(file)};
    }
    return store.recognizeDocument({documentId:doc.id,petId:pet.id});
  }
  window.PawprintDocumentReview=function Review({doc,pet,file,onClose,onSaved}) {
    const ref=useRef(null), heading=useRef(null), busyRef=useRef(0), closeRef=useRef(onClose);
    closeRef.current=onClose;
    const [result,setResult]=useState(null),[busy,setBusy]=useState(0);
    const [controller]=useState(()=>new AbortController());
    const id=useId();
    function close(){if(!busyRef.current)closeRef.current();}
    function updateBusy(inc){busyRef.current+=inc;setBusy(busyRef.current);}
    useEffect(()=>{
      const active=document.activeElement, dialog=ref.current;
      dialog.showModal();heading.current?.focus();
      let here=true;
      read(doc,pet,file,controller.signal).then(response=>{
        if(!here)return;
        const parsed=extract(response?.pages);
        setResult({...parsed,status:response?.status==='ready'?parsed.status:response?.status||'unavailable',partial:response?.partial});
      }).catch(()=>{if(here)setResult({status:'unavailable',suggestions:[]});});
      return()=>{here=false;controller.abort();dialog.close();active?.focus();};
    },[]);
    const noRead={
      busy:'The reader is busy. Open Review details on the saved document to try later.',
      no_text:'No readable text was found. You can enter the details manually.',
      unsupported:'This file type isn’t supported for extraction. Try a PDF, PNG or JPEG.',
      unavailable:'The local reader couldn’t read this file. You can enter the details manually.'
    };
    return <dialog ref={ref} className="form-dialog" aria-labelledby={id} onCancel={e=>{e.preventDefault();close()}}>
      <section className="modal">
        <div className="modal-h"><h3 id={id} ref={heading} tabIndex={-1}>Review document details</h3>
          <button type="button" className="btn ghost sm" disabled={busy>0} onClick={close}>Done</button></div>
        <div className="scan-review">
          <p><b>{doc.name}</b> · {pet.name}</p>
          <p className="muted">The document is saved. No records change until you confirm a suggestion.</p>
          {!result?<p role="status">Reading the document locally…</p>:<>
            {noRead[result.status]?<p role="status">{noRead[result.status]}</p>:
              !result.suggestions.length&&<p role="status">No clear vet, weight, appointment, medication, or follow-up details were found.</p>}
            {result.partial&&<p className="muted">Only part of the document was readable or within the scan limit. Check the original.</p>}
            {result.patient&&<p>Patient on page {result.patient.source.page}: <b>{result.patient.value}</b></p>}
            {result.warnings?.map(w=><p key={w} className="muted">{w}</p>)}
            {result.suggestions.map((draft,i)=><Draft key={i} draft={draft} pet={pet} patient={result.patient} document={doc} onSaved={onSaved} signal={controller.signal} onBusy={updateBusy}/>)}
          </>}
        </div>
      </section>
    </dialog>;
  };
})();
