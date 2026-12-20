(function(){
  const {extract}=require('./document-suggestions.cjs');
  const {useEffect,useState,useRef,useId}=React;
  const specs={
    vet:['Vet contact','vet',[['name','Clinic','text',true],['contact','Doctor'],['phone','Phone','tel'],['email','Email','email'],['address','Address']]],
    weight:['Weight','weight',[['weight','Weight','number',true],['weightUnit','Unit','unit',true],['date','Measurement date','date',true]]],
    appointment:['Booked appointment','visit',[['title','Title','text',true],['date','Appointment date','date',true],['time','Time','time'],['place','Clinic']]],
    reminder:['Follow-up reminder (not booked)','reminder',[['title','Title','text',true],['due','Reminder date','date',true],['detail','Details']]],
    historicalVisit:['Completed visit','record',[['title','Visit title','text',true],['date','Service date','date',true],['place','Clinic'],['reason','Reason for visit']]],
    test:['Test listed on receipt','record',[['name','Test name','text',true],['date','Service date','date',true]]],
    receiptMedication:['Medication','record',[]],
    medication:['Medication','record',[]]
  };
  const isMed=kind=>kind==='medication'||kind==='receiptMedication';
  const medicationFields=mode=>mode==='ongoing'?
    [['name','Medication','text',true],['dose','Dose','text',true],['freq','Frequency','text',true],['next','Next dose date','date'],['refill','Refill date','date']]:
    [['name','Medication','text',true],['date','History date','date',true],['dose','Dose (if known)'],['freq','Frequency (if known)']];
  const chartTypes={historicalVisit:'Wellness',test:'Lab',medicationHistory:'Medication'};
  const receiptLabels={vet:'Vet contacts',weight:'Weight readings',historicalVisit:'Completed visits',
    test:'Tests listed on receipt',medicationHistory:'Dated medication history',medication:'Ongoing medications',
    appointment:'Appointments',reminder:'Follow-up reminders'};
  const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLowerCase();
  function duplicate(d,pet,kind,f) {
    if(chartTypes[kind])return (d.records?.[pet.id]||[]).some(v=>v.type===f.type&&v.date===f.date&&norm(v.title)===norm(f.title)&&
      (kind!=='historicalVisit'||!v.place||!f.place||norm(v.place)===norm(f.place)));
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
  function rows(d,pet,kind) {
    if(chartTypes[kind])return d.records?.[pet.id]||[];
    if(kind==='vet')return d.vets||[];
    if(kind==='medication')return d.meds?.[pet.id]||d.medications?.[pet.id]||[];
    if(kind==='weight')return d.weight?.[pet.id]||[];
    if(kind==='appointment')return (d.visits||[]).filter(v=>v.petId===pet.id);
    if(kind==='reminder')return (d.reminders||[]).filter(v=>v.petId===pet.id);
    return [];
  }
  function verifiedNew(before,after,pet,kind,values) {
    const old=new Set(rows(before,pet,kind).map(r=>r.id));
    const newRows=rows(after,pet,kind).filter(r=>r.id!=null&&!old.has(r.id));
    const match=(r,keys)=>keys.every(k=>norm(r[k])===norm(values[k]));
    const matches=newRows.filter(r=>{
      if(chartTypes[kind])return match(r,['type','title','date','place','note'])&&r.documentIds?.some(id=>String(id)===String(values.documentIds[0]));
      if(kind==='vet')return match(r,['name','phone','contact','email','address']);
      if(kind==='medication')return match(r,['name','dose','freq','next','refill'])&&(r.dateAlerts===0||r.dateAlerts===false);
      if(kind==='appointment')return r.upcoming&&match(r,['title','date','time','place']);
      if(kind==='reminder')return match(r,['title','due','detail']);
      if(kind==='weight') {
        const adjusted=Number(values.weight)*(values.weightUnit===pet.weightUnit?1:(values.weightUnit==='lb'?0.45359237:1/0.45359237));
        return values.date===r.date&&Math.abs(Number(r.v)-adjusted)<0.011;
      }
      return false;
    });
    return matches.length===1 ? matches[0] : null;
  }
  const fieldName=(index,field)=>'draft-'+index+'-'+field;
  function Draft({draft,index,pet,patient,selected,status,busy,onSelect}) {
    const [label,,defaultFields]=specs[draft.kind], prefix=useId();
    const [mode,setMode]=useState('history');
    const med=isMed(draft.kind), fields=med?medicationFields(mode):defaultFields;
    const wrongPet=patient && norm(patient.value)!==norm(pet.name);
    const summary=(draft.fields.name||draft.fields.weight||draft.fields.detail||draft.fields.date)?.value;
    const isSaved=status?.state==='saved', uncertain=status?.state==='uncertain';
    return <section className="scan-draft form-options" aria-labelledby={prefix}>
      <h4 id={prefix}>{label}</h4>
      {!isSaved&&!uncertain&&<label className="scan-choice">
        <input type="checkbox" checked={selected} onChange={e=>onSelect(index,e.target.checked)} disabled={busy}/>
        Keep {label.toLowerCase()}{summary!=null?' · '+String(summary)+(draft.kind==='weight'?' '+draft.fields.weightUnit.value:''):''}
      </label>}
      {isSaved?<p role="status">Saved and verified.{status.recordName&&<> <b>{status.recordName}</b></>}</p>:<fieldset hidden={!selected||uncertain} disabled={!selected||busy||uncertain} className="scan-fields">
        <legend className="visually-hidden">Review {label.toLowerCase()}</legend>
        {med&&<div className="field">
          <label htmlFor={prefix+'-mode'}>Record medication as</label>
          <select className="input" id={prefix+'-mode'} name={fieldName(index,'mode')} value={mode} onChange={e=>setMode(e.target.value)}>
            <option value="history">One-time dated history</option><option value="ongoing">Ongoing medication</option>
          </select>
        </div>}
        {draft.issues.map(issue=><p key={issue} className="muted">{issue}</p>)}
        {fields.map(([key,label,type='text',required])=>{
          const f=draft.fields[key], id=prefix+'-'+key, name=fieldName(index,key);
          return <div key={key} className="field"><label htmlFor={id}>{label}{required?' (required)':''}</label>
            {type==='unit'?<select className="input" id={id} name={name} defaultValue={f?.value??''} required={required}
              aria-describedby={f?id+'-source':undefined}><option value="">Choose unit</option><option>lb</option><option>kg</option></select>:
            <input className="input" id={id} name={name} type={type} defaultValue={f?.value??''} required={required} maxLength={250}
              min={type==='number'?'0.01':undefined} max={type==='number'?'9999':undefined} step={type==='number'?'0.001':undefined}
              aria-describedby={f?id+'-source':undefined}/>}
            {f&&<small id={id+'-source'} className="muted">Page {f.source.page}: {f.source.text}</small>}
          </div>;
        })}
        {draft.kind==='vet'&&<p className="muted">This adds a contact. It won’t replace the pet’s primary vet.</p>}
        {med&&mode==='history'&&<p className="muted">Adds a dated history entry, not a current medication or a dose given.</p>}
        {med&&mode==='ongoing'&&<>
          <p className="muted">Use the prescription label, not the receipt, for dose and frequency. Any dates are stored without alerts or a repeating schedule.</p>
          <label><input name={fieldName(index,'confirmPrescription')} type="checkbox" required/> I verified the ongoing dose and frequency against the prescription.</label>
        </>}
        {chartTypes[draft.kind]&&<p className="muted">Saved to Medical records with the original attached.</p>}
        {draft.kind==='test'&&<p className="muted">This is a billed item. The receipt does not confirm that the test was performed and has no result.</p>}
        {wrongPet&&<label><input name={fieldName(index,'confirmPet')} type="checkbox" required/> I checked that this document belongs to {pet.name}.</label>}
      </fieldset>}
      {status?.message&&<p role="alert">{status.message}</p>}
    </section>;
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
    const ref=useRef(null), heading=useRef(null), summaryRef=useRef(null), busyRef=useRef(false), closeRef=useRef(onClose);
    closeRef.current=onClose;
    const [result,setResult]=useState(null),[busy,setBusy]=useState(false);
    const [selected,setSelected]=useState({}),[statuses,setStatuses]=useState({});
    const [summary,setSummary]=useState(''),[blocked,setBlocked]=useState(false);
    const [reviewedAt,setReviewedAt]=useState(doc.reviewedAt||'');
    const [receipt,setReceipt]=useState(Array.isArray(doc.reviewedEntries)?doc.reviewedEntries:[]);
    const groupedReceipt=Object.entries(receiptLabels).map(([kind,label])=>[label,receipt.filter(entry=>entry.kind===kind)]).filter(([,entries])=>entries.length);
    const [controller]=useState(()=>new AbortController());
    const id=useId();
    function close(){if(!busyRef.current)closeRef.current();}
    function choose(index,value){setSelected(current=>({...current,[index]:value}));}
    const selectedIndexes=(result?.suggestions||[]).map((_,i)=>i).filter(i=>selected[i]&&statuses[i]?.state!=='saved');
    async function saveSelected(e) {
      e.preventDefault();
      if(busyRef.current||blocked||!selectedIndexes.length)return;
      const form=new FormData(e.currentTarget);
      const setStatus=(i,state,message,recordName)=>setStatuses(current=>({...current,[i]:{state,message,recordName}}));
      let saved=0, skipped=0, duplicateCount=0, halted=false, statusUnknown=false;
      const entries=[];
      busyRef.current=true;setBusy(true);setSummary('');
      try {
        for(const index of selectedIndexes) {
          if(controller.signal.aborted)break;
          const draft=result.suggestions[index], med=isMed(draft.kind);
          const mode=med?form.get(fieldName(index,'mode')):null;
          const actualKind=med?(mode==='ongoing'?'medication':'medicationHistory'):draft.kind;
          const fields=med?medicationFields(mode):specs[draft.kind][2];
          const endpoint=med&&mode==='ongoing'?'medication':specs[draft.kind][1];
          const values=Object.fromEntries(fields.map(([key])=>[key,String(form.get(fieldName(index,key))||'').trim()]));
          let sent=false;
          try {
            if(fields.some(([key,,,required])=>required&&!values[key]))throw Error('Fill in the required fields.');
            const store=window.PawprintData, before=await store.load();
            const target=before.pets.find(p=>p.id===pet.id);
            if(!target||!before.documents?.[pet.id]?.some(d=>d.id===doc.id&&d.filePath))throw Error('The source document or pet is no longer available.');
            if(result.patient&&norm(result.patient.value)!==norm(target.name)&&!form.get(fieldName(index,'confirmPet')))
              throw Error('Check that the document belongs to the selected pet.');
            if((draft.kind==='reminder'&&values.due<before.today)||(draft.kind==='appointment'&&values.date<before.today))
              throw Error('Choose today or a future date.');
            if((draft.kind==='weight'||chartTypes[actualKind])&&values.date>before.today)throw Error('Choose today or a past date.');
            if(med&&mode==='ongoing'&&(!form.get(fieldName(index,'confirmPrescription'))||!values.dose||!values.freq))
              throw Error('Check and confirm the prescription dose and frequency.');
            if(actualKind==='medication'&&[values.next,values.refill].some(value=>value&&value<before.today))
              throw Error('Use today or a future date for upcoming medication dates.');
            const chartType=chartTypes[actualKind];
            const payload=chartType?{
              title:values.title||values.name,type:chartType,date:values.date,place:values.place||'',
              note:actualKind==='medicationHistory'?[
                draft.kind==='receiptMedication'?'Listed on receipt; administration not confirmed.':'Dated prescription history.',
                values.dose?'Dose: '+values.dose:'',values.freq?'Frequency: '+values.freq:''
              ].filter(Boolean).join(' '):actualKind==='test'?
                'Billed item on the receipt. The receipt does not establish that the test was performed and provides no result.':
                values.reason||'',
              documentIds:[doc.id]
            }:{...values};
            if(duplicate(before,target,actualKind,payload)){
              duplicateCount++;skipped++;
              setStatus(index,'skipped','A similar entry already exists. Review the existing record instead.');
              continue;
            }
            if(controller.signal.aborted)break;
            sent=true;
            await store.save({kind:endpoint,id:null,fields:{...payload,petId:target.id,
              ...(draft.kind==='appointment'?{kind:'Follow-up'}:{}),
              ...(draft.kind==='reminder'?{kind:'visit',repeat:'once'}:{}),
              ...(draft.kind==='vet'?{role:'Primary care',assignedPets:[]}:{}),
              ...(actualKind==='medication'?{dateAlerts:false}:{}),
            },files:{}});
            const after=await store.load();
            const record=verifiedNew(before,after,target,actualKind,payload);
            if(!record)throw Error('Save did not match readback.');
            onSaved(after,{kind:actualKind,record});
            entries.push({kind:actualKind,id:String(record.id),label:String(record.title||record.name||
              (actualKind==='weight'?record.v+' '+target.weightUnit:'Saved entry')).slice(0,180)});
            setStatus(index,'saved',null,record.title||record.name||'');choose(index,false);saved++;
          }catch(err) {
            if(sent) {
              setStatus(index,'uncertain','Could not verify this save. Check the records before trying again.');
              halted=true;setBlocked(true);break;
            }
            setStatus(index,'skipped',err.message||'Could not check existing records. Nothing was sent for this entry.');
            skipped++;
          }
        }
        if(!halted&&!controller.signal.aborted&&saved+duplicateCount===selectedIndexes.length) {
          try {
            const store=window.PawprintData;
            await store.save({kind:'documentReview',id:doc.id,fields:{petId:pet.id,entries},files:{}});
            const latest=await store.load();
            const reviewed=latest.documents?.[pet.id]?.find(d=>d.id===doc.id);
            if(!reviewed?.reviewedAt||entries.some(item=>!reviewed.reviewedEntries?.some(e=>e.kind===item.kind&&e.id===item.id)))
              throw Error('Review marker was not verified.');
            setReviewedAt(reviewed.reviewedAt);setReceipt(reviewed.reviewedEntries||[]);onSaved(latest);
          }catch {statusUnknown=true;}
        }
      }finally {
        busyRef.current=false;setBusy(false);
        if(!controller.signal.aborted) {
          setSummary(halted?('Verified '+saved+' saved. Stopped at an unverified save; remaining entries were not sent.'):
            (saved+' saved and verified'+(skipped?'; '+skipped+' not saved. Review the messages below.':'.')+
             (statusUnknown?' Could not verify the document’s reviewed status.':'')));
          requestAnimationFrame(()=>summaryRef.current?.focus());
        }
      }
    }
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
          <button type="button" className="btn ghost sm" disabled={busy} onClick={close}>Done</button></div>
        <div className="scan-review">
          <p><b>{doc.name}</b> · {pet.name}{reviewedAt&&<> · <span className="pill sage">Reviewed</span></>}</p>
          {!!groupedReceipt.length&&<section className="scan-draft" aria-label="Saved review receipt">
            <h4>Saved from this document</h4>
            {groupedReceipt.map(([label,items])=><div key={label}><b>{label} ({items.length})</b>
              <ul>{items.map(item=><li key={item.id}>{item.label}</li>)}</ul>
            </div>)}
          </section>}
          <p className="muted">The original is saved in Documents. Choose which details to keep, review them, then save only those selected.</p>
          {!result?<p role="status">Reading the document locally…</p>:<>
            {noRead[result.status]?<p role="status">{noRead[result.status]}</p>:
              !result.suggestions.length&&<p role="status">No clear chart details were found.</p>}
            {result.partial&&<p className="muted">Only part of the document was readable or within the scan limit. Check the original.</p>}
            {result.patient&&<p>Patient on page {result.patient.source.page}: <b>{result.patient.value}</b></p>}
            {result.warnings?.map(w=><p key={w} className="muted">{w}</p>)}
            {!!result.suggestions.length&&<form onSubmit={saveSelected} aria-busy={busy}>
              <p ref={summaryRef} tabIndex={-1} role="status" aria-live="polite">{summary}</p>
              {result.suggestions.map((draft,i)=><Draft key={i} draft={draft} index={i} pet={pet} patient={result.patient}
                selected={!!selected[i]} status={statuses[i]} busy={busy||blocked} onSelect={choose}/>)}
              <p role="status">{selectedIndexes.length} selected</p>
              <button className="btn primary" type="submit" disabled={busy||blocked||!selectedIndexes.length}>{busy?'Saving…':'Save selected'}</button>
            </form>}
          </>}
        </div>
      </section>
    </dialog>;
  };
})();
