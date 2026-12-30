// Shared helpers + small presentational atoms
(function () {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function clockDay(zone) {
    const options = {year:'numeric', month:'2-digit', day:'2-digit'};
    if (zone) options.timeZone = zone;
    let pieces;
    try { pieces = new Intl.DateTimeFormat('en-US',options).formatToParts(new Date()); }
    catch { return null; }
    const parts = Object.fromEntries(pieces.map(p=>[p.type,p.value]));
    return [parts.year,parts.month,parts.day].join('-');
  }

  function fmtDate(iso, opt = {}) {
    if (!iso) return "Not set";
    const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''));
    if (isNaN(d)) return iso;
    const m = MON[d.getMonth()], day = d.getDate(), y = d.getFullYear();
    if (opt.long) return `${['January','February','March','April','May','June','July','August','September','October','November','December'][d.getMonth()]} ${day}, ${y}`;
    return opt.year === false ? `${m} ${day}` : `${m} ${day}, ${y}`;
  }
  function daysUntil(iso) {
    const today = window.DATA?.today || clockDay();
    return (Date.parse(iso) - Date.parse(today)) / 86400000;
  }
  function relDue(iso) {
    const n = daysUntil(iso);
    if (!Number.isFinite(n)) return 'Date not set';
    if (n < 0) return `${Math.abs(n)}d overdue`;
    if (n === 0) return 'Today';
    if (n === 1) return 'Tomorrow';
    if (n <= 14) return `In ${n} days`;
    return fmtDate(iso, { year: iso.slice(0,4)!==window.DATA.today.slice(0,4) });
  }
  // map a record/reminder kind -> { icon, tone }
  const KIND = {
    med: { icon: 'pill', tone: 'coral' }, Medication: { icon: 'pill', tone: 'coral' },
    vaccine: { icon: 'syringe', tone: 'amber' }, Vaccine: { icon: 'syringe', tone: 'amber' },
    visit: { icon: 'vet', tone: 'sage' }, Wellness: { icon: 'heart', tone: 'sage' },
    Lab: { icon: 'flask', tone: 'blue' }, Illness: { icon: 'pulse', tone: 'coral' },
    Dental: { icon: 'pulse', tone: 'amber' }, Surgery: { icon: 'flask', tone: 'coral' },
    Grooming: { icon: 'scissors', tone: 'blue' }, 'Dog walker': { icon: 'paw', tone: 'sage' },
    Training: { icon: 'book', tone: 'blue' }, Pedigree: { icon: 'shield', tone: 'sage' }, Registration: { icon: 'shield', tone: 'sage' },
  };
  const kindOf = k => KIND[k] || { icon: 'paw', tone: 'gray' };

  function Avatar({ pet, size = 40, ring }) {
    return React.createElement('img', {
      src: pet.photo, alt: pet.name, className: 'avatar' + (ring ? ' ring' : ''),
      style: { width: size, height: size },
    });
  }

  // header used on each screen section
  function CardHead({ title, action, onAction }) {
    return React.createElement('div', { className: 'card-h' },
      React.createElement('h3', null, title),
      action && React.createElement('button', { className: 'link', onClick: onAction },
        action, React.createElement(window.Icon, { name: 'chevron', size: 15 })));
  }

  const petSubtitle = pet => [pet.breed,pet.ageText].filter(Boolean).join(" · ") || pet.species || "Pet profile";
  window.U = { petSubtitle, fmtDate, daysUntil, relDue, kindOf, MON, clockDay };
  window.Avatar = Avatar;
  window.CardHead = CardHead;
})();
