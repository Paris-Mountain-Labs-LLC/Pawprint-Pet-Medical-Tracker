(function(){
  const {useEffect,useRef,useState}=React;
  const {formChange}=require('./data-access/index.cjs');
  // These phase IDs are persisted by web, desktop and iOS. Display order is independent.
  const PET=0, CLINIC=1, DOCUMENT=2, DATE=3, SUMMARY=4;
  const order=[PET,DOCUMENT,CLINIC,DATE,SUMMARY];
  const titles=['Add your pet','Add your vet','Add a document','Add a date to remember','You’re ready to go'];
  const prompts=[
    'A name and species are all you need to start. Add the other details later.',
    'Use a clinic you saved from the document, choose an existing one, or add one manually.',
    'Upload a vet visit summary or another record. The original stays in Documents, and you choose which details to keep.',
    'Record an appointment you’ve booked, or remind yourself to call the vet.',
    'Here’s what you’ve saved. Preview what you could take to boarding, grooming, or a new vet.'
  ];
  function Field({label,children}) {
    const id=React.useId();
    return <div className="field"><label htmlFor={id}>{label}</label>{React.cloneElement(children,{id,className:'input'})}</div>;
  }
  const findDate=(d,id)=>d.visits.find(v=>v.petId===id&&v.upcoming&&v.date>=d.today)||
    d.reminders.find(r=>r.petId===id&&r.due>=d.today&&!['done','completed','complete','dismissed'].includes(r.status));
  const findDoc=(d,id)=>d.documents[id]?.find(v=>v.filePath);
  const afterDocument=(d,id)=>d.pets.find(p=>p.id===id)?.vetId ? (findDate(d,id)?SUMMARY:DATE) : CLINIC;
  function firstMissing(d,p) {
    if(!p)return PET;
    if(!findDoc(d,p.id))return DOCUMENT;
    return afterDocument(d,p.id);
  }
  window.PawprintFirstSetup=function FirstSetup({data,progress,onData,onProgress}) {
    const [id,setID]=useState(()=> (data.pets.find(p=>p.id===progress.pet)||data.pets[0])?.id||'');
    const pet=data.pets.find(p=>p.id===id);
    const [step,setStep]=useState(()=>pet&&progress.pet===pet.id&&order.includes(progress.step)&&progress.step!==PET?progress.step:firstMissing(data,pet));
    const [clinic,setClinic]=useState('');
    const [dateKind,setDateKind]=useState('visit'),[docCount,setDocCount]=useState(0),[extraDate,setExtraDate]=useState(false);
    const [busy,setBusy]=useState(false),[error,setError]=useState(''),[report,setReport]=useState(false);
    const [review,setReview]=useState(null);
    const heading=useRef(null), lock=useRef(false), reviewedData=useRef(null), reviewedClinics=useRef(new Map());
    useEffect(()=>{heading.current?.focus();window.scrollTo(0,0)},[step]);
    const store=window.PawprintData;
    const vet=data.vets.find(v=>v.id===pet?.vetId);
    const doc=pet&&findDoc(data,pet.id);
    const date=pet&&findDate(data,pet.id);
    const checkpoint=(next,petId,status='active')=>({step:next,pet:petId,status});
    async function transition(next,status='active') {
      if(lock.current)return;
      lock.current=true;setBusy(true);setError('');
      try {
        const value=checkpoint(next,id,status);
        await window.PawprintSetupPrefs.save(value);
        setStep(next);onProgress(value);
      } catch {setError('Could not save setup progress. Try again.')}
      finally {lock.current=false;setBusy(false)}
    }
    function openReview(doc,pet,file,continueAfter,latest) {
      reviewedData.current=latest;
      setReview({doc,pet,file,continueAfter});
    }
    function applyReviewedRecords(next,details) {
      reviewedData.current=next;
      if(details?.kind==='vet'&&details.record?.id) {
        const ids=reviewedClinics.current.get(id)||new Set();
        ids.add(details.record.id);reviewedClinics.current.set(id,ids);
      }
      onData(next);
    }
    function goAfterDocument(latest=data) {
      const candidates=[...(reviewedClinics.current.get(id)||[])].filter(x=>latest.vets.some(v=>v.id===x));
      setClinic(candidates.length===1?candidates[0]:'');
      transition(afterDocument(latest,id));
    }
    function closeReview() {
      const move=review.continueAfter;
      setReview(null);
      if(move)goAfterDocument(reviewedData.current||data);
      reviewedData.current=null;
    }
    async function submit(e) {
      e.preventDefault();
      if(lock.current)return;
      lock.current=true;setBusy(true);setError('');
      const addAnother=step===DOCUMENT&&e.nativeEvent.submitter?.value==='another';
      const form=new FormData(e.currentTarget);
      let next,idToSave=id,reviewFile=null,newDoc=null;
      try {
        if(step===PET) {
          const name=String(form.get('name')||'').trim();
          if(!name)throw Error('Enter your pet’s name.');
          form.set('name',name);
          next=await store.save(formChange('pet',null,form));
          const old=new Set(data.pets.map(p=>p.id));
          idToSave=next.pets.find(p=>!old.has(p.id))?.id;
          if(!idToSave)throw Error('The pet may have been saved. Open the dashboard before trying again.');
          setID(idToSave);
        } else if (step===CLINIC && clinic) {
          if(!data.vets.some(v=>v.id===clinic))throw Error('Choose an available clinic.');
          const fields=Object.fromEntries(['name','species','breed','sex','altered','dob','microchip']
            .map(key=>[key,pet[key]||'']));
          next=await store.save({kind:'pet',id,fields:{...fields,vetId:clinic},files:{}});
        } else if(step===CLINIC) {
          const name=String(form.get('name')||'').trim();
          if(!name)throw Error('Enter the clinic name.');
          if(data.vets.some(v=>v.name.trim().toLowerCase()===name.toLowerCase()))
            throw Error('That clinic is already listed. Choose it above instead.');
          form.set('name',name);
          next=await store.save(formChange('vet',null,form));
        } else if(step===DOCUMENT) {
          const file=form.get('file');
          if(!file?.size)throw Error('Choose a document or skip this step.');
          form.set('name',String(form.get('name')||'').trim()||file.name);
          next=await store.save(formChange('upload',null,form));
          const old=new Set((data.documents[id]||[]).map(doc=>doc.id));
          const added=(next.documents[id]||[]).filter(doc=>!old.has(doc.id)&&doc.filePath);
          if(added.length===1&&window.PawprintDocumentReview){newDoc=added[0];reviewFile=file;}
        } else {
          const when=String(form.get(dateKind==='visit'?'date':'due')||'');
          if(when<data.today)throw Error('Choose today or a future date.');
          const title=String(form.get('title')||'').trim();
          if(!title)throw Error('Enter a short title.');
          form.set('title',title);
          next=await store.save(formChange(dateKind,null,form));
        }
        if(addAnother)setDocCount(n=>n+1);
        const nextPhase=step===PET?DOCUMENT:
          step===DOCUMENT?(newDoc||addAnother?DOCUMENT:afterDocument(next,idToSave)):
          step===CLINIC?(findDate(next,idToSave)?SUMMARY:DATE):SUMMARY;
        const value=checkpoint(nextPhase,idToSave);
        onData(next);onProgress(value);setStep(value.step);
        try {await window.PawprintSetupPrefs.save(value)}
        catch {setError('Your record was saved, but setup progress couldn’t be saved.')}
        if(newDoc)openReview(newDoc,pet,reviewFile,!addAnother,next);
      } catch(err) {setError(err.message||'Could not save this step.')}
      finally {lock.current=false;setBusy(false)}
    }
    const position=order.indexOf(step);
    return <main className="setup-page">
      <section className="card setup-card" aria-labelledby="setup-heading">
        <div className="setup-kicker"><window.Icon name="paw" size={18}/> PAWPRINT SETUP</div>
        <p className="setup-count" aria-live="polite">{step!==SUMMARY?'Step '+(position+1)+' of 4':'Setup summary'}</p>
        <progress value={Math.min(position+1,4)} max="4" aria-label="Setup progress"/>
        <h1 id="setup-heading" tabIndex={-1} ref={heading}>{titles[step]}</h1>
        <p className="muted">{prompts[step]}</p>
        {step>0 && step<4 && pet && (data.pets.length>1 ?
          <Field label="Setting up records for"><select value={id} disabled={busy} onChange={async e=>{
            const p=data.pets.find(x=>x.id===e.target.value);
            if(!p||lock.current)return;
            lock.current=true;setBusy(true);setError('');
            try {
              const value=checkpoint(firstMissing(data,p),p.id);
              await window.PawprintSetupPrefs.save(value);
              setID(p.id);setClinic('');setExtraDate(false);setStep(value.step);onProgress(value);
            } catch {setError('Could not switch the setup to that pet.')}
            finally {lock.current=false;setBusy(false)}
          }}>{data.pets.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          : <p className="setup-pet">Setting up <strong>{pet.name}</strong></p>)}
        {step===4 ? <>
          <ul className="setup-summary">
            <li><b>Pet</b><span>{pet?.name||'Not recorded'}</span></li>
            <li><b>Document</b><span>{doc?.name||'Not recorded'}</span></li>
            <li><b>Primary vet</b><span>{vet?.name||'Not recorded'}</span></li>
            <li><b>Appointment or reminder</b><span>{date?.title||'Not recorded'}</span></li>
          </ul>
          {pet && <button className="btn ghost" type="button" onClick={()=>setReport(true)}>Preview boarding report</button>}
          {report && pet && <window.VetExport data={data} pet={pet} close={()=>setReport(false)}/>}
          <div className="setup-actions"><button className="btn primary" type="button" disabled={busy} onClick={()=>transition(4,'done')}>Go to dashboard</button></div>
        </> : <form key={step+":"+id+":"+docCount} onSubmit={submit} aria-busy={busy} className="setup-form">
          {step===PET && <>
            <window.PetPhotoPicker/>
            <Field label="Pet name (required)"><input name="name" autoComplete="off" required maxLength={100}/></Field>
            <Field label="Species"><select name="species"><option>Dog</option><option>Cat</option><option>Rabbit</option><option>Other</option></select></Field>
            <input type="hidden" name="weightUnit" value="lb"/>
          </>}
          {step===CLINIC && !vet && <>
            {data.vets.length>0 && <Field label="Use an existing clinic"><select value={clinic} onChange={e=>setClinic(e.target.value)}>
              <option value="">Add a new clinic</option>{data.vets.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
            </select></Field>}
            {!clinic && <>
              <Field label="Clinic name (required)"><input name="name" required maxLength={160}/></Field>
              <Field label="Clinic phone (optional)"><input name="phone" type="tel" maxLength={50}/></Field>
              <input type="hidden" name="role" value="Primary care"/>
              <input type="hidden" name="assignedPets" value={id}/>
            </>}
          </>}
          {step===DOCUMENT && <>
            <Field label="Document (PDF or image, up to 20 MB)"><input name="file" type="file" accept=".pdf,image/png,image/jpeg,image/gif,image/webp" required/></Field>
            <Field label="Document name (optional)"><input name="name" maxLength={200}/></Field>
            <Field label="Document type"><select name="tag"><option value="Record">Vet visit summary</option><option value="Vaccine">Vaccination record</option><option>Lab</option><option value="ID">Identification</option></select></Field>
            <input type="hidden" name="petId" value={id}/>
          </>}
          {step===DATE && (!date||extraDate) && <>
            <Field label="What would you like to add?"><select value={dateKind} onChange={e=>setDateKind(e.target.value)}><option value="visit">An appointment I booked</option><option value="reminder">A reminder to call the vet</option></select></Field>
            <React.Fragment key={dateKind}>
              <Field label="Title (required)"><input name="title" required maxLength={160} defaultValue={dateKind==='reminder'?'Call to schedule a vet visit':''}/></Field>
              <Field label="Date (required)"><input name={dateKind==='visit'?'date':'due'} type="date" min={data.today} required/></Field>
              {dateKind==='visit'&&<Field label="Time (optional)"><input name="time" type="time"/></Field>}
            </React.Fragment>
            <input type="hidden" name="petId" value={id}/>
            <input type="hidden" name="kind" value={dateKind==='visit'?'Wellness':'visit'}/>
            <input type="hidden" name="place" value={vet?.name||''}/>
            <input type="hidden" name="repeat" value="once"/>
          </>}
          {step===DOCUMENT&&doc&&<p className="form-info">Already saved: {doc.name}. <button className="btn ghost sm" type="button" disabled={busy} onClick={()=>openReview(doc,pet,null,false,data)}>Review saved document</button></p>}
          {step===CLINIC&&vet&&<p className="form-info">Primary vet: {vet.name}.</p>}
          {step===CLINIC&&clinic&&!vet&&<p className="form-info">Confirm below to make this clinic your pet’s primary vet. Saving the contact from the document didn’t assign it.</p>}
          {step===DATE&&date&&<p className="form-info">Already saved: {date.title} · {date.date||date.due}.</p>}
          <div className="setup-actions">
            {step===DOCUMENT&&<button className="btn ghost" type="button" onClick={()=>goAfterDocument()} disabled={busy}>{doc?'Keep and continue':'Skip for now'}</button>}
            {step===CLINIC&&<button className="btn ghost" type="button" onClick={()=>transition(date?SUMMARY:DATE)} disabled={busy}>{vet?'Keep and continue':clinic?'Continue without assigning':'Skip for now'}</button>}
            {step===CLINIC&&!doc&&<button className="btn ghost" type="button" onClick={()=>transition(DOCUMENT)} disabled={busy}>Add a document first</button>}
            {step===DATE&&<button className="btn ghost" type="button" onClick={()=>transition(SUMMARY)} disabled={busy}>{date?'Keep and continue':'Skip for now'}</button>}
            {step===DATE&&date&&!extraDate&&<button className="btn ghost" type="button" onClick={()=>setExtraDate(true)}>Add another date</button>}
            {step===DOCUMENT&&<button className="btn ghost" type="submit" value="another" disabled={busy}>Save and add another</button>}
            {!(step===CLINIC&&vet)&&!(step===DATE&&date&&!extraDate)&&
              <button className="btn primary" type="submit" disabled={busy}>{busy?'Saving…':
                step===PET?'Save pet':step===DOCUMENT?'Save document':step===CLINIC?(clinic?'Set as primary vet':'Save vet'):
                dateKind==='visit'?'Save appointment':'Save reminder'}</button>}
          </div>
        </form>}
        {review&& <window.PawprintDocumentReview {...review} onSaved={applyReviewedRecords} onClose={closeReview}/>}
        {error && <p role="alert" className="setup-error">{error}</p>}
        <button className="btn ghost setup-pause" type="button" disabled={busy} onClick={()=>transition(step,'paused')}>Finish later</button>
      </section>
    </main>;
  };
})();
