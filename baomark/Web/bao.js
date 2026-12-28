// Bao, the little steamed bun. One drawing, a few moods.
let n = 0;
export function bao(mood = 'read') {
  const c = 'baoc' + (++n);
  const eye = (x, open) => open
    ? `<g class="bao-eye"><ellipse cx="${x}" cy="103" rx="6.5" ry="8.5" fill="#1f2f4a"/><circle cx="${x + 2.2}" cy="99.6" r="2.4" fill="#fff"/></g>`
    : `<path d="M${x - 9} 104q9 7 18 0" fill="none" stroke="#1f2f4a" stroke-width="4" stroke-linecap="round"/>`;
  const happy = x => `<path d="M${x - 9} 106q9 -11 18 0" fill="none" stroke="#1f2f4a" stroke-width="4" stroke-linecap="round"/>`;
  const eyes = mood === 'sleep' ? eye(74) + eye(126) : mood === 'party' ? happy(74) + happy(126) : eye(74, 1) + eye(126, 1);
  const mouth = mood === 'party'
    ? '<path d="M89 113q11 5 22 0q-1 15 -11 15t-11 -15z" fill="#1f2f4a"/><path d="M94 124q6 -5 12 0q-2 4 -6 4t-6 -4z" fill="#ff8f7a"/>'
    : mood === 'sleep' ? '<ellipse cx="100" cy="117" rx="4" ry="4.5" fill="#1f2f4a"/>'
    : '<path d="M92 113q8 8 16 0" fill="none" stroke="#1f2f4a" stroke-width="4" stroke-linecap="round"/>';
  const book = mood === 'read' || mood === 'wave' ? `
    <path d="M42 140q30 -8 58 6q28 -14 58 -6l5 42q-34 -7 -63 6q-29 -13 -63 -6z" fill="#f08a1c"/>
    <path d="M48 135q29 -7 52 8v39q-24 -12 -56 -7z" fill="#fffdf6"/><path d="M152 135q-29 -7 -52 8v39q24 -12 56 -7z" fill="#e9eef7"/>
    <path d="M58 147q18 -3 32 4M57 157q18 -3 33 4M142 147q-18 -3 -32 4M143 157q-18 -3 -33 4" fill="none" stroke="#b9c7dc" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="42" cy="156" rx="11" ry="9" fill="#fff" stroke="#d3e0f0" stroke-width="2"/><ellipse cx="158" cy="156" rx="11" ry="9" fill="#f1f5fb" stroke="#cbd9ea" stroke-width="2"/>` : '';
  const extra = mood === 'party'
    ? `<path d="M22 96q-16 -14 -10 -30M178 96q16 -14 10 -30" fill="none" stroke="#fff" stroke-width="15" stroke-linecap="round"/>
       <g class="bao-bits"><circle cx="32" cy="30" r="5" fill="#ffb02e"/><circle cx="170" cy="26" r="5" fill="#ff8f7a"/><rect x="58" y="4" width="9" height="9" rx="2" transform="rotate(20 62 8)" fill="#7cc4ff"/><rect x="138" y="2" width="9" height="9" rx="2" transform="rotate(-24 142 6)" fill="#8fd6a0"/></g>`
    : mood === 'sleep' ? `<g class="bao-zz" fill="none" stroke="#5b83b3" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M158 34h14l-14 16h14"/><path d="M180 8h10l-10 12h10"/></g>` : '';
  return `<svg class="bao bao-${mood}" viewBox="-6 -4 212 196" aria-hidden="true"><g class="bao-in">${extra}
    <clipPath id="${c}"><path d="M100 18C112 18 116 30 128 34C164 46 188 82 188 116C188 154 152 172 100 172S12 154 12 116C12 82 36 46 72 34C84 30 88 18 100 18Z"/></clipPath>
    <g clip-path="url(#${c})"><rect width="200" height="180" fill="#fff"/>
      <path d="M160 30C196 80 190 150 60 176H200V20Z" fill="#dbe8f6"/>
      <path d="M100 20Q92 44 62 62M100 20Q99 44 90 68M100 20Q105 44 118 66M100 20Q116 42 144 58" fill="none" stroke="#c3d6ec" stroke-width="5" stroke-linecap="round"/></g>
    <path d="M100 18C112 18 116 30 128 34C164 46 188 82 188 116C188 154 152 172 100 172S12 154 12 116C12 82 36 46 72 34C84 30 88 18 100 18Z" fill="none" stroke="#c3d6ec" stroke-width="3"/>
    <ellipse cx="52" cy="118" rx="12" ry="8" fill="#ffb3a3"/><ellipse cx="148" cy="118" rx="12" ry="8" fill="#ffa694"/>
    ${eyes}${mouth}${book}</g></svg>`;
}
// Tap: squash and hop
export function hop(el) {
  const g = el.querySelector('.bao-in');
  if (!g || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  g.animate([{ transform: 'none' }, { transform: 'scale(1.1,.84)', offset: .2 }, { transform: 'translateY(-26px) scale(.95,1.07)', offset: .5 }, { transform: 'scale(1.07,.92)', offset: .78 }, { transform: 'none' }], { duration: 560, easing: 'ease-out' });
}
