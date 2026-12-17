// Modal sheet with mock forms for the various add/log flows
(function () {
  const { useState } = React;
  const I = window.Icon;

  const CONFIG = {
    pet: { title: 'Add a pet', icon: 'paw', cta: 'Create profile' },
    record: { title: 'Log a medical record', icon: 'book', cta: 'Save record' },
    weight: { title: 'Add weight reading', icon: 'scale', cta: 'Save reading' },
    upload: { title: 'Upload a document', icon: 'doc', cta: 'Upload' },
    visit: { title: 'Book a visit', icon: 'calendar', cta: 'Add to schedule' },
    vet: { title: 'Add a contact', icon: 'vet', cta: 'Save contact' },
    food: { title: 'Edit diet', icon: 'bowl', cta: 'Save changes' },
    vaccine: { title: 'Add vaccine', icon: 'syringe', cta: 'Save vaccine' },
    medication: { title: 'Add medication', icon: 'pill', cta: 'Save medication' },
    reminder: { title: 'Add reminder', icon: 'bell', cta: 'Save reminder' },
    household: { title: 'Household profile', icon: 'paw', cta: 'Save profile' },
  };

  function Row({ children }) { return <div style={{ display: 'flex', gap: 12 }}>{children}</div>; }
  function Field({ label, children, full }) {
    return <div className="field" style={{ flex: full ? '1 1 100%' : 1 }}><label>{label}</label>{children}</div>;
  }
  const Input = p => <input className="input" {...p} />;
  const Select = ({ children, ...p }) => <select className="input" {...p}>{children}</select>;

  function Body({ type, pet, item, initialDate }) {
    if (type === 'pet') return (
      <>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 18 }}>
          {item && item.photo
            ? <img src={item.photo} alt={item.name} style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', border: '2px solid #fff', boxShadow: 'var(--shadow)' }} />
            : <div style={{ width: 64, height: 64, borderRadius: '50%', border: '2px dashed var(--line)', display: 'grid', placeItems: 'center', color: 'var(--muted)', background: 'var(--bg)' }}><I name="camera" size={22} /></div>}
          <label className="btn ghost sm" style={{ cursor: 'pointer' }}>
            <I name="camera" size={15} /> Choose photo
            <input name="photoFile" type="file" accept="image/*" style={{ display: 'none' }} />
          </label>
        </div>
        <Row><Field label="Name"><Input name="name" defaultValue={item ? item.name : ''} placeholder="e.g. Biscuit" required /></Field>
          <Field label="Species"><Select name="species" defaultValue={item ? item.species : 'Dog'}><option>Dog</option><option>Cat</option><option>Rabbit</option><option>Other</option></Select></Field></Row>
        <Row><Field label="Breed"><Input name="breed" defaultValue={item ? item.breed : ''} placeholder="e.g. Beagle" /></Field>
          <Field label="Date of birth"><Input name="dob" type="date" defaultValue={item ? item.dob : ''} /></Field></Row>
        <Row><Field label="Sex"><Select name="sex" defaultValue={item ? item.sex : 'Female'}><option>Female</option><option>Male</option></Select></Field>
          <Field label="Spayed / Neutered"><Select name="altered" defaultValue={item ? item.altered : 'Spayed'}><option>Spayed</option><option>Neutered</option><option>No</option></Select></Field>
          <Field label="Weight (kg)"><Input name="weight" type="number" step="0.1" placeholder={item && item.weight ? String(item.weight) : '0.0'} /></Field></Row>
        <Field label="Microchip number" full><Input name="microchip" defaultValue={item ? item.microchip : ''} placeholder="000 000 000 000 000" /></Field>
      </>
    );
    if (type === 'household') return (
      <>
        <Field label="Owner name" full><Input name="name" defaultValue={item ? item.name : ''} placeholder="Your name" required /></Field>
        <Field label="Household label" full><Input name="label" defaultValue={item ? item.label : ''} placeholder="Household name" required /></Field>
      </>
    );
    if (type === 'record') return (
      <>
        {!pet && <Field label="Pet" full><Select name="petId" defaultValue={item ? item.petId : undefined}>{window.DATA.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
        {pet && <input type="hidden" name="petId" value={item ? item.petId || pet.id : pet.id} />}
        <Row><Field label="Type"><Select name="type" defaultValue={item ? item.type : 'Wellness'}><option>Wellness</option><option>Vaccine</option><option>Lab</option><option>Allergy</option><option>Illness</option><option>Dental</option><option>Surgery</option><option>Medication</option><option>Training</option><option>Pedigree</option><option>Registration</option></Select></Field>
          <Field label="Date"><Input name="date" type="date" defaultValue={item ? item.date : initialDate || window.DATA.today} /></Field></Row>
        <Field label="Title" full><Input name="title" defaultValue={item ? item.title : ''} placeholder="e.g. Annual wellness exam" required /></Field>
        <Row><Field label="Vet / provider"><Input name="by" defaultValue={item ? item.by : ''} placeholder="Dr. Sarah Chen" /></Field>
          <Field label="Clinic"><Input name="place" defaultValue={item ? item.place : ''} placeholder="Clinic name" /></Field></Row>
        <Field label="Total visit cost" full><Input name="totalCost" defaultValue={item ? item.totalCost : ''} placeholder="$0.00" /></Field>
        <Field label="Notes" full><textarea name="note" className="input" rows="3" defaultValue={item ? item.note : ''} placeholder="Findings, treatment, follow-up..."></textarea></Field>
        <div style={{ border: '2px dashed var(--line)', borderRadius: 12, padding: 14, textAlign: 'center', color: 'var(--muted)', fontSize: 13, fontWeight: 600, background: 'var(--bg)' }}>
          <I name="doc" size={18} /> &nbsp;Attach lab results or photos
        </div>
      </>
    );
    if (type === 'weight') return (
      <>
        {!pet && <Field label="Pet" full><Select name="petId" defaultValue={item ? item.petId : undefined}>{window.DATA.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
        {pet && <input type="hidden" name="petId" value={item ? item.petId || pet.id : pet.id} />}
        <Row><Field label="Weight"><Input name="weight" type="number" step="0.1" defaultValue={item ? item.v : ''} placeholder="0.0" required /></Field>
          <Field label="Unit"><Select name="weightUnit"><option>kg</option><option>lb</option></Select></Field>
          <Field label="Date"><Input name="date" type="date" defaultValue={item ? item.date : initialDate || window.DATA.today} /></Field></Row>
        <Field label="Note (optional)" full><Input name="note" defaultValue={item ? item.note : ''} placeholder="e.g. weighed at home" /></Field>
      </>
    );
    if (type === 'upload') return (
      <>
        {!item && (
          <label style={{ border: '2px dashed var(--line)', borderRadius: 16, padding: 24, textAlign: 'center', color: 'var(--muted)', background: 'var(--bg)', marginBottom: 14, display: 'block', cursor: 'pointer' }}>
            <div className="itile gray" style={{ width: 52, height: 52, margin: '0 auto 10px' }}><I name="download" size={24} /></div>
            <b style={{ color: 'var(--ink)', fontSize: 14.5 }}>Choose a file</b>
            <div style={{ fontSize: 12.5, marginTop: 3 }}>PDF, JPG or PNG · up to 20 MB</div>
            <input name="file" type="file" accept=".pdf,image/*" style={{ marginTop: 14, maxWidth: '100%' }} />
          </label>
        )}
        {!pet && <Field label="Pet" full><Select name="petId" defaultValue={item ? item.petId : undefined}>{window.DATA.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
        {pet && <input type="hidden" name="petId" value={item ? item.petId || pet.id : pet.id} />}
        <Row><Field label="Document name"><Input name="name" defaultValue={item ? item.name : ''} placeholder="Blood panel results" required /></Field>
          <Field label="Tag"><Select name="tag" defaultValue={item ? item.tag : 'Lab'}><option>Lab</option><option>Imaging</option><option>Vaccine</option><option>ID</option><option>Record</option><option>Training</option><option>Pedigree</option><option>Registration</option></Select></Field></Row>
        <input type="hidden" name="kind" value={item ? item.kind : 'PDF'} />
      </>
    );
    if (type === 'visit') return (
      <>
        <Row><Field label="Pet"><Select name="petId" defaultValue={item ? item.petId : undefined}>{window.DATA.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label="Type"><Select name="kind" defaultValue={item ? item.kind : 'Wellness'}><option>Wellness</option><option>Dental</option><option>Grooming</option><option>Follow-up</option></Select></Field></Row>
        <Field label="Reason" full><Input name="title" defaultValue={item ? item.title : ''} placeholder="e.g. Annual wellness exam" required /></Field>
        <Row><Field label="Date"><Input name="date" type="date" defaultValue={item ? item.date : initialDate || ''} required /></Field><Field label="Time"><Input name="time" type="time" defaultValue={item ? item.time : ''} /></Field></Row>
        <Field label="Clinic / provider" full><Select name="place" defaultValue={item ? item.place : undefined}>{window.DATA.vets.map(v => <option key={v.id}>{v.name}</option>)}</Select></Field>
        <Field label="Next refill" full><Input name="refill" type="date" defaultValue={item?.refill||''}/></Field>
        <Field label="Expected cost" full><Input name="totalCost" defaultValue={item ? item.totalCost : ''} placeholder="$0.00" /></Field>
        <input type="hidden" name="with" value={item ? item.with || '' : ''} />
        <input type="hidden" name="upcoming" value={item && item.upcoming === false ? '0' : '1'} />
      </>
    );
    if (type === 'vet') return (
      <>
        <Row><Field label="Clinic name"><Input name="name" defaultValue={item ? item.name : ''} placeholder="Clinic name" required /></Field>
          <Field label="Role"><Select name="role" defaultValue={item ? item.role : 'Primary care'}><option>Primary care</option><option>Emergency</option><option>Specialist</option><option>Grooming</option><option>Dog walker</option></Select></Field></Row>
        <Field label="Contact / doctor" full><Input name="contact" defaultValue={item ? item.contact : ''} placeholder="Dr. Sarah Chen, DVM" /></Field>
        <Row><Field label="Phone"><Input name="phone" defaultValue={item ? item.phone : ''} placeholder="Phone number" /></Field><Field label="Email"><Input name="email" defaultValue={item ? item.email : ''} placeholder="care@example.org" /></Field></Row>
        <Field label="Address" full><Input name="address" defaultValue={item ? item.address : ''} placeholder="Street, City, State" /></Field>
        <Field label="Hours" full><Input name="hours" defaultValue={item ? item.hours : ''} placeholder="Mon-Fri 8-6" /></Field>
      </>
    );
    if (type === 'food') return (
      <>
        {pet && <input type="hidden" name="petId" value={pet.id} />}
        <Row><Field label="Brand"><Input name="brand" defaultValue={pet ? window.DATA.food[pet.id].brand : ''} /></Field>
          <Field label="Type"><Select name="type" defaultValue={pet ? window.DATA.food[pet.id].type : ''}><option>Dry kibble</option><option>Wet</option><option>Dry + wet mix</option><option>Raw</option></Select></Field></Row>
        <Field label="Product" full><Input name="product" defaultValue={pet ? window.DATA.food[pet.id].product : ''} /></Field>
        <Row><Field label="Portion"><Input name="amount" defaultValue={pet ? window.DATA.food[pet.id].amount : ''} /></Field>
          <Field label="Schedule"><Input name="schedule" defaultValue={pet ? window.DATA.food[pet.id].schedule : ''} /></Field></Row>
        <Field label="Notes" full><textarea name="notes" className="input" rows="2" defaultValue={pet ? window.DATA.food[pet.id].notes : ''}></textarea></Field>
      </>
    );
    if (type === 'vaccine') return (
      <>
        {!pet && <Field label="Pet" full><Select name="petId" defaultValue={item ? item.petId : undefined}>{window.DATA.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
        {pet && <input type="hidden" name="petId" value={item ? item.petId || pet.id : pet.id} />}
        <Row><Field label="Vaccine"><Input name="name" defaultValue={item ? item.name : ''} placeholder="Rabies" required /></Field>
          <Field label="Type"><Input name="type" defaultValue={item ? item.type : ''} placeholder="Core" /></Field></Row>
        <Row><Field label="Given"><Input name="given" type="date" defaultValue={item ? item.given : ''} /></Field>
          <Field label="Due"><Input name="due" type="date" defaultValue={item ? item.due : ''} /></Field>
</Row>
        <Field label="Provider" full><Input name="by" defaultValue={item ? item.by : ''} placeholder="Clinic or doctor" /></Field>
      </>
    );
    if (type === 'medication') return (
      <>
        {!pet && <Field label="Pet" full><Select name="petId" defaultValue={item ? item.petId : undefined}>{window.DATA.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}
        {pet && <input type="hidden" name="petId" value={item ? item.petId || pet.id : pet.id} />}
        <Row><Field label="Medication"><Input name="name" defaultValue={item ? item.name : ''} placeholder="Heartgard Plus" required /></Field>
          <Field label="Purpose"><Input name="purpose" defaultValue={item ? item.purpose : ''} placeholder="Heartworm prevention" /></Field></Row>
        <Row><Field label="Dose"><Input name="dose" defaultValue={item ? item.dose : ''} placeholder="1 tablet" /></Field>
          <Field label="Frequency"><Input name="freq" defaultValue={item ? item.freq : ''} placeholder="Monthly" /></Field></Row>
        <Field label="Next refill" full><Input name="refill" type="date" defaultValue={item?.refill||''}/></Field>
        <Field label="Expected cost" full><Input name="cost" defaultValue={item ? item.cost : ''} placeholder="$0.00" /></Field>
        <Row><Field label="Next dose"><Input name="next" type="date" defaultValue={item ? item.next : ''} /></Field>
          <Field label="Color"><Input name="color" type="color" defaultValue={item ? item.color : '#EC6A4D'} /></Field></Row>
      </>
    );
    if (type === 'reminder') return (
      <>
        <Row><Field label="Pet"><Select name="petId" defaultValue={item ? item.petId : undefined}>{window.DATA.pets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
          <Field label="Kind"><Select name="kind" defaultValue={item ? item.kind : 'vaccine'}><option value="vaccine">Vaccine</option><option value="med">Medication</option><option value="visit">Visit</option><option value="Wellness">Wellness</option><option value="Dental">Dental</option><option value="Training">Training</option><option value="Pedigree">Pedigree</option></Select></Field></Row>
        <Field label="Title" full><Input name="title" defaultValue={item ? item.title : ''} placeholder="Rabies booster due" required /></Field>
        <Field label="Details" full><Input name="detail" defaultValue={item ? item.detail : ''} placeholder="Clinic, dose, or follow-up notes" /></Field>
        <Row><Field label="Due date"><Input name="due" type="date" defaultValue={item ? item.due : initialDate || window.DATA.today} /></Field>
          <Field label="Repeat"><Select name="repeat" defaultValue={item?.repeat||'once'}>{['once','daily','weekly','monthly','yearly'].map(v=><option key={v}>{v}</option>)}</Select></Field></Row>
      </>
    );
    return null;
  }

  function endpoint(type, item) {
    return {
      pet: item ? `/api/pets/${item.id}` : '/api/pets',
      record: item ? `/api/records/${item.id}` : '/api/records',
      upload: item ? `/api/documents/${item.id}` : '/api/documents',
      visit: item ? `/api/visits/${item.id}` : '/api/visits',
      vet: item ? `/api/vets/${item.id}` : '/api/vets',
      food: '/api/food',
      vaccine: item ? `/api/vaccines/${item.id}` : '/api/vaccines',
      medication: item ? `/api/medications/${item.id}` : '/api/medications',
      reminder: item ? `/api/reminders/${item.id}` : '/api/reminders',
      weight: item ? `/api/weights/${item.id}` : '/api/weights',
      household: '/api/household',
    }[type];
  }

  function apiUrl(path) {
    return (window.API_BASE || window.location.origin) + path;
  }

  function AppModal({ type, pet, item, initialDate, onClose, onSaved }) {
    const baseCfg = CONFIG[type] || CONFIG.record;
    const cfg = item
      ? { ...baseCfg, title: type === 'upload' ? 'Edit document' : baseCfg.title.replace(/^(Add|Log|Book) /, 'Edit '), cta: 'Save changes' }
      : baseCfg;
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');
    async function submit(e) {
      e.preventDefault();
      setError('');
      const formData = new FormData(e.currentTarget);
      const payload = Object.fromEntries(formData.entries());
      try {
        const res = type === 'pet'
          ? await fetch(apiUrl(endpoint(type, item)), { method: item ? 'PUT' : 'POST', body: formData })
          : type === 'upload' && !item
          ? await fetch(apiUrl(endpoint(type, item)), { method: 'POST', body: formData })
          : await fetch(apiUrl(endpoint(type, item)), {
              method: item ? 'PUT' : 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
        const result = await res.json();
        if (!res.ok || !result.ok) throw new Error(result.error || 'Save failed');
        if (onSaved) onSaved(result.data);
        setSaved(true);
        setTimeout(onClose, 850);
      } catch (err) {
        setError(err.message);
      }
    }
    return (
      <div className="scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
        <form className="modal" onSubmit={submit}>
          <div className="modal-h">
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <div className="itile coral" style={{ width: 40, height: 40 }}><I name={cfg.icon} size={20} /></div>
              <h3 style={{ fontSize: 18 }}>{cfg.title}</h3>
            </div>
            <button type="button" className="iconbtn" style={{ width: 36, height: 36, border: 'none', background: 'var(--bg)' }} onClick={onClose}><I name="x" size={18} /></button>
          </div>
          <div style={{ padding: 22 }}>
            {saved
              ? <div style={{ textAlign: 'center', padding: '24px 0' }}>
                  <div className="itile sage" style={{ width: 60, height: 60, margin: '0 auto 14px' }}><I name="check" size={30} /></div>
                  <b style={{ fontFamily: 'var(--disp)', fontSize: 20 }}>Saved!</b>
                  <p className="muted" style={{ fontSize: 14, marginTop: 4 }}>Your changes have been recorded.</p>
                </div>
              : <><Body initialDate={initialDate} type={type} pet={pet} item={item} />{error && <p className="muted" style={{ color: 'var(--coral-d)', fontSize: 13, marginTop: 12 }}>{error}</p>}</>}
          </div>
          {!saved && (
            <div style={{ display: 'flex', gap: 10, padding: '0 22px 22px', justifyContent: 'flex-end' }}>
              <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
              <button type="submit" className="btn primary">{cfg.cta}</button>
            </div>
          )}
        </form>
      </div>
    );
  }
  window.AppModal = AppModal;
})();
