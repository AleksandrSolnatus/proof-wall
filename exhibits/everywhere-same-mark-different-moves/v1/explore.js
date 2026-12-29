(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const pen = byId('pen'), sheet = byId('sheet'), plot = byId('plot');
  const choices = document.querySelectorAll('#explore [data-rule]');
  const fmt = n => (n / 100).toFixed(2);
  let rule = 'B';
  function draw() {
    // All comparisons use integer hundredths, including the break-even boundary.
    const u = +pen.value, v = +sheet.value;
    const q = 100 + u - v;
    const legal = rule === 'A' ? q <= 100 : rule === 'B' ? q >= 100 : q === 100;
    const why = u === v ? 'Equal movements keep the mark at 1. Every setting allows this.' :
      u > v ? 'The pen moves farther. A mark above 1 requires B alone.' :
      'The paper moves farther. A mark below 1 requires A alone.';
    const legend = rule === 'AB' ? 'Only the purple diagonal is allowed. Both movements must be equal.' :
      (rule === 'A' ? 'The green upper triangle' : 'The orange lower triangle') + ' is allowed, including the purple diagonal.';
    choices.forEach(b => b.setAttribute('aria-pressed', b.dataset.rule === rule));
    byId('region').setAttribute('d', rule === 'AB' ? '' : rule === 'A' ? 'M49 295V19H325Z' : 'M49 295H325V19Z');
    byId('region').setAttribute('fill', rule === 'A' ? '#8fd0b9' : '#f8bc86');
    const x = 49 + 276 * u / 100, y = 295 - 276 * v / 100;
    byId('point').setAttribute('transform', 'translate(' + x + ' ' + y + ')');
    byId('guides').setAttribute('d', 'M49 ' + y + 'H' + x + 'V295');
    byId('mark').textContent = fmt(q);
    byId('result').className = legal ? 'pill' : 'pill bad';
    byId('result').textContent = legal ? 'Allowed' : 'Blocked';
    byId('why').textContent = why;
    byId('legend').textContent = legend;
    byId('plotDesc').textContent = legend + ' Pen ' + fmt(u) + ', paper ' + fmt(v) + '. ' + why;
    byId('u').textContent = fmt(u);
    byId('v').textContent = fmt(v);
    pen.setAttribute('aria-valuetext', fmt(u) + ' units');
    sheet.setAttribute('aria-valuetext', fmt(v) + ' units');
    const value = 4 * u, cost = 100 + 4 * v;
    byId('cost').textContent = 'Value ' + fmt(value) + ' · Cost ' + fmt(cost) + '. ' +
      (value === cost ? 'Breaks even.' : value < cost ? 'Falls short.' : 'Exceeds cost.') +
      (legal ? value >= cost ? ' This move passes both tests.' : ' Legal, but below the cutoff.' : ' The active rules block this move.');
  }
  function set(u,v) { pen.value = u; sheet.value = v; draw(); }
  choices.forEach(b => b.addEventListener('click', () => { rule = b.dataset.rule; draw(); }));
  pen.addEventListener('input',draw);
  sheet.addEventListener('input',draw);
  byId('equal').onclick = () => set(pen.value,pen.value);
  byId('swap').onclick = () => set(sheet.value,pen.value);
  byId('reset').onclick = () => { rule = 'B'; set(50,25); };
  const hit = byId('hit');
  function move(event) {
    const pt = new DOMPoint(event.clientX,event.clientY).matrixTransform(plot.getScreenCTM().inverse());
    const clamp = d => Math.min(100, Math.max(0, Math.round(d * 100 / 276)));
    set(clamp(pt.x - 49),clamp(295 - pt.y));
  }
  hit.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    hit.setPointerCapture(e.pointerId);
    move(e);
  });
  hit.addEventListener('pointermove', e => { if (hit.hasPointerCapture(e.pointerId)) move(e); });
  draw();
  byId('explore').hidden = false;
})();
