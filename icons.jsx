// Inline stroke icon set. <Icon name="paw" size={20} />
(function () {
  const P = {
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/>',
    lock: '<path d="M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
    house: '<path d="M3 11 12 3l9 8v10h-6v-7H9v7H3z"/>',
    plug: '<path d="M9 3v5m6-5v5M5 8h14M7 8v4a5 5 0 0 0 10 0V8m-5 9v4"/>',
    dashboard: '<path d="M4 13h7V4H4v9zM13 20h7V4h-7v16zM4 20h7v-5H4v5z"/>',
    paw: '<circle cx="6" cy="11" r="1.7"/><circle cx="10" cy="7.5" r="1.7"/><circle cx="14" cy="7.5" r="1.7"/><circle cx="18" cy="11" r="1.7"/><path d="M8.5 15.5c1.2-1.6 2.1-2.5 3.5-2.5s2.3.9 3.5 2.5c1 1.3 1.3 3.3-.6 3.9-1 .3-1.9-.4-2.9-.4s-1.9.7-2.9.4c-1.9-.6-1.6-2.6-.6-3.9z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M8 3.5v3M16 3.5v3"/>',
    doc: '<path d="M6 3.5h7l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20V5A1.5 1.5 0 0 1 7.5 3.5z"/><path d="M13 3.5V9h5"/>',
    vet: '<path d="M6 4v5a4 4 0 0 0 8 0V4M6 4H4.5M6 4h1.5M14 4h-1.5M14 4h1.5"/><path d="M10 13v3a4 4 0 0 0 8 0v-1.5"/><circle cx="18" cy="13" r="1.8"/>',
    syringe: '<path d="M14 4l6 6M16.5 6.5l-9 9M5 17l-2.5 2.5M5 17l2 2M5 17l3.5-3.5M11 11l2 2M9 13l2 2"/>',
    pill: '<rect x="3.2" y="9" width="17.6" height="6" rx="3" transform="rotate(-45 12 12)"/><path d="M9.5 9.5l5 5"/>',
    scale: '<path d="M5 7h14M12 4v3M7 7l-3 7a3 3 0 0 0 6 0L7 7zM17 7l-3 7a3 3 0 0 0 6 0l-3-7zM8 21h8"/>',
    bowl: '<path d="M3.5 11h17a8.5 8.5 0 0 1-17 0z"/><path d="M6 11a6 6 0 0 1 12 0M9.5 5.5c0-1 1-1.5 2.5-1.5s2.5.5 2.5 1.5"/>',
    pulse: '<path d="M3 12h3.5l2-5 3 11 2.5-6 1.5 3H21"/>',
    bell: '<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6zM10 20a2 2 0 0 0 4 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    chevdown: '<path d="M6 9l6 6 6-6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    phone: '<path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5V19a2 2 0 0 1-2 2A16 16 0 0 1 4 6a2 2 0 0 1 1-2z"/>',
    mail: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M4 7l8 5.5L20 7"/>',
    pin: '<path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    edit: '<path d="M5 19h14M7 15l9-9 3 3-9 9H7v-3z"/>',
    camera: '<rect x="3.5" y="7" width="17" height="13" rx="2.5"/><path d="M8 7l2-3h4l2 3"/><circle cx="12" cy="13.5" r="3.2"/>',
    shield: '<path d="M12 3l7 3v5c0 5-3.5 8-7 10-3.5-2-7-5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    dots: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    scissors: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5L20 18M8 16.5L20 6M11 12l-3-1.8M11 12l-3 1.8"/>',
    download: '<path d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="8.5" cy="10" r="1.7"/><path d="M4 17l5-4 4 3 3-2.5 4 3.5"/>',
    flask: '<path d="M9 3h6M10 3v6L5 18a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/><path d="M7.5 14h9"/>',
    food: '<path d="M7 3v7M5 3v4a2 2 0 0 0 4 0V3M7 10v11M17 3c-1.5 0-2.5 2-2.5 5s1 4 2.5 4 2.5-1 2.5-4-1-5-2.5-5zM17 16v5"/>',
    weight2: '<rect x="4" y="6" width="16" height="14" rx="3"/><path d="M9 6a3 3 0 0 1 6 0M8.5 16a3.5 3.5 0 0 1 7 0" fill="none"/>',
    home: '<path d="M4 11l8-7 8 7M6 10v9h12v-9"/>',
    heart: '<path d="M12 20S4 14.5 4 9a4.2 4.2 0 0 1 8-1.6A4.2 4.2 0 0 1 20 9c0 5.5-8 11-8 11z"/>',
    book: '<path d="M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 0-3 3V4z" transform="translate(0 -1)"/><path d="M5 4h9a3 3 0 0 1 3 3v13a3 3 0 0 0-3-3H5z"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  };
  function Icon({ name, size = 20, stroke = 1.7, color = 'currentColor', style }) {
    return React.createElement('svg', {
      width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
      stroke: color, strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round',
      style, dangerouslySetInnerHTML: { __html: P[name] || '' },
    });
  }
  window.Icon = Icon;
})();
