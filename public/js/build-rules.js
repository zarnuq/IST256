// builder steps and compatibility rules. plain script so node can test it (tests/build-rules.js)

const STEPS = [
  { slot: 'case', category: 'Cases', title: 'Case', icon: 'bi-pc', hint: 'Start with the shell. Everything else goes inside it.' },
  { slot: 'motherboard', category: 'Motherboards', title: 'Motherboard', icon: 'bi-motherboard', hint: 'The board sets the CPU socket and the memory type.' },
  { slot: 'cpu', category: 'CPUs', title: 'CPU', icon: 'bi-cpu', hint: 'Has to match the socket on your motherboard.' },
  { slot: 'memory', category: 'Memory / RAM', title: 'Memory', icon: 'bi-memory', hint: 'Has to match the DDR generation your board takes.' },
  { slot: 'cooling', category: 'Cooling', title: 'Case fans', icon: 'bi-fan', hint: 'Three front intakes plus a rear exhaust. You get 3 of the fan you pick.', qty: 3 },
  { slot: 'gpu', category: 'Graphics Cards', title: 'Graphics card', icon: 'bi-gpu-card', hint: 'The big one. Its power draw sets the PSU you need.' },
  { slot: 'storage', category: 'Storage', title: 'Storage', icon: 'bi-device-ssd', hint: 'An M.2 NVMe drive that sits right on the board.' },
  { slot: 'psu', category: 'Power Supplies', title: 'Power supply', icon: 'bi-lightning-charge', hint: 'Needs enough watts for the graphics card plus the rest.' }
];

function specs(p) {
  const t = p.description + ' ' + (p.additionalInfo || '');
  const socket = ((t.match(/AM5|AM4|LGA ?1851/i) || [''])[0]).toUpperCase().replace(' ', '');
  // boards that don't say: AM4 is DDR4, AM5 and LGA1851 are DDR5 only
  const ddr = (t.match(/DDR[45]/i) || [''])[0].toUpperCase() || (socket === 'AM4' ? 'DDR4' : socket ? 'DDR5' : '');
  return {
    socket: socket,
    ddr: ddr,
    watts: Number((t.match(/(\d+) ?W\b/) || [])[1]) || 0
  };
}

// zq: cpu + board + fans + drive are estimated at a flat 300 W. Real per-part TDP data would replace this.
const REST_OF_SYSTEM_W = 300;

// build is { slot: product }. returns [{ slots: [a, b], message }]
function problems(build) {
  const out = [];
  const board = build.motherboard && specs(build.motherboard);
  if (board && build.cpu) {
    const cpu = specs(build.cpu);
    if (cpu.socket !== board.socket) out.push({ slots: ['cpu', 'motherboard'], message: 'CPU is ' + cpu.socket + ', board is ' + board.socket });
  }
  if (board && build.memory) {
    const ram = specs(build.memory);
    if (ram.ddr !== board.ddr) out.push({ slots: ['memory', 'motherboard'], message: 'Memory is ' + ram.ddr + ', board takes ' + board.ddr });
  }
  if (build.gpu && build.psu) {
    const need = specs(build.gpu).watts + REST_OF_SYSTEM_W;
    const have = specs(build.psu).watts;
    if (have < need) out.push({ slots: ['psu', 'gpu'], message: 'Needs ' + need + ' W, PSU gives ' + have + ' W' });
  }
  return out;
}

// why p can't go in slot right now, or '' if it can. also catches dead ends:
// a pick that leaves some other empty step with nothing compatible in the catalog
function blocker(slot, p, build, catalog) {
  const tentative = Object.assign({}, build, { [slot]: p });
  const clash = problems(tentative).find(function (x) { return x.slots.includes(slot); });
  if (clash) return clash.message;
  for (const step of STEPS) {
    if (step.slot === slot || build[step.slot]) continue;
    const ok = catalog.some(function (q) {
      if (q.category !== step.category) return false;
      return !problems(Object.assign({}, tentative, { [step.slot]: q })).some(function (x) { return x.slots.includes(step.slot); });
    });
    if (!ok) return 'No compatible ' + step.title.toLowerCase() + ' in stock';
  }
  return '';
}

if (typeof module !== 'undefined') module.exports = { STEPS: STEPS, specs: specs, problems: problems, blocker: blocker };
