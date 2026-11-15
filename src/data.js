'use strict';
/* ---------- Mission Forge: game data ---------- */
const G0 = 9.81;
const BODIES = {
  earth: { name: 'Earth', key: 'e', sun: 1.0, col: ['#2d6cd6', '#9bd6ff'] },
  moon:  { name: 'the Moon', key: 'm', sun: 1.0, col: ['#7d828c', '#dcdfe5'] },
  mars:  { name: 'Mars', key: 'r', sun: 0.43, col: ['#b0502d', '#f0a77d'] }
};
const KINDS = { imaging: 'Imager', radar: 'Radar', ranging: 'Altimeter', spectro: 'Spectrometer', sounder: 'Sounder', mag: 'Field sensor' };

/* Instruments: mass kg, power W, cost $M, data Gbit/day, dev months, needAcc = pointing needed (deg), sci = science points per year by body */
const INSTR = [
  { id: 'msi', name: 'Multispectral Imager', kind: 'imaging', mass: 45, power: 60, cost: 22, data: 120, dev: 2, need: 0.2, tier: 1, sci: { e: 26, m: 10, r: 16 }, why: 'Photographs in visible and near-infrared light. Good all-round mapping, moderate data.' },
  { id: 'hrc', name: 'High-Res Camera', kind: 'imaging', mass: 70, power: 90, cost: 38, data: 260, dev: 3, need: 0.05, tier: 2, sci: { e: 38, m: 28, r: 32 }, why: 'Sharp close-ups, but it floods the radio link and needs very steady pointing.' },
  { id: 'radalt', name: 'Radar Altimeter', kind: 'ranging', mass: 60, power: 110, cost: 35, data: 40, dev: 2, need: 0.5, tier: 1, sci: { e: 34, m: 12, r: 18 }, why: 'Bounces radar off the surface to measure height. Little data for the science it gives.' },
  { id: 'sar', name: 'Synthetic Aperture Radar', kind: 'radar', mass: 150, power: 220, cost: 70, data: 400, dev: 4, need: 0.5, tier: 3, sci: { e: 52, m: 44, r: 34 }, why: 'Sees through cloud and darkness, even below dusty ground. Heavy, hungry and expensive.' },
  { id: 'tir', name: 'Thermal IR Imager', kind: 'imaging', mass: 35, power: 40, cost: 18, data: 60, dev: 1, need: 0.3, tier: 1, sci: { e: 16, m: 20, r: 22 }, why: 'Maps heat. Cheap and light, with modest science.' },
  { id: 'neut', name: 'Neutron Spectrometer', kind: 'spectro', mass: 14, power: 12, cost: 11, data: 2, dev: 1, need: 2, tier: 1, sci: { e: 2, m: 52, r: 34 }, why: 'Counts neutrons that escape the ground. Fewer neutrons means hydrogen, a sign of water ice.' },
  { id: 'gamma', name: 'Gamma-ray Spectrometer', kind: 'spectro', mass: 28, power: 22, cost: 20, data: 6, dev: 2, need: 2, tier: 2, sci: { e: 3, m: 30, r: 26 }, why: 'Reads the chemical fingerprint of the surface from its gamma glow.' },
  { id: 'sounder', name: 'Atmospheric Sounder', kind: 'sounder', mass: 55, power: 70, cost: 30, data: 30, dev: 2, need: 0.3, tier: 2, sci: { e: 30, m: 0, r: 56 }, why: 'Measures temperature, dust and water vapour layer by layer. Useless where there is no atmosphere.' },
  { id: 'mag', name: 'Magnetometer', kind: 'mag', mass: 6, power: 5, cost: 4, data: 0.5, dev: 0, need: 5, tier: 1, sci: { e: 8, m: 14, r: 16 }, why: 'A tiny, cheap sensor that is nearly free to carry.' },
  { id: 'lidar', name: 'Laser Altimeter', kind: 'ranging', mass: 40, power: 55, cost: 28, data: 25, dev: 2, need: 0.1, tier: 2, sci: { e: 24, m: 38, r: 30 }, why: 'Fires laser pulses to build precise 3D terrain maps.' }
];

const STRUCT = [
  { id: 'std', name: 'Standard aluminium bus', frac: 0.28, cost: 14, dev: 0, rad: 0, tier: 1, why: 'Reliable and cheap. Structure adds 28% on top of everything it carries.' },
  { id: 'lite', name: 'Lightweight composite bus', frac: 0.20, cost: 26, dev: 2, rad: 0, tier: 2, why: 'Carbon-fibre saves mass but costs more and takes longer to build.' },
  { id: 'hard', name: 'Radiation-hardened bus', frac: 0.34, cost: 20, dev: 1, rad: 1, tier: 2, why: 'Extra shielding rides out solar storms, at the price of mass.' }
];
const ARRAY = [
  { id: 'as', name: 'Small solar array', w: 450, mass: 38, cost: 8, dev: 0, tier: 1, why: 'Enough for a small payload near Earth.' },
  { id: 'am', name: 'Medium solar array', w: 950, mass: 85, cost: 14, dev: 0, tier: 1, why: 'Good middle ground.' },
  { id: 'al', name: 'Large solar array', w: 1800, mass: 150, cost: 26, dev: 1, tier: 1, why: 'Plenty of power, plenty of mass.' },
  { id: 'ax', name: 'High-efficiency array', w: 1800, mass: 105, cost: 48, dev: 2, tier: 3, why: 'Same power for 45 kg less, if you can afford it.' }
];
const BATT = [
  { id: 'bs', name: 'Small battery', wh: 400, mass: 20, cost: 4, tier: 1, why: 'Covers short eclipses with a light load.' },
  { id: 'bm', name: 'Medium battery', wh: 900, mass: 40, cost: 7, tier: 1, why: 'Covers typical low-orbit eclipses.' },
  { id: 'bl', name: 'Large battery', wh: 1800, mass: 80, cost: 12, tier: 1, why: 'Rides out long eclipses.' }
];
const ADCS = [
  { id: 'mtq', name: 'Magnetorquers only', acc: 1.0, mass: 2, power: 3, cost: 2, dev: 0, tier: 1, why: 'Push against a planet’s magnetic field. Cheap and coarse, and useless where there is no global field (Moon, Mars).' },
  { id: 'rw', name: 'Reaction wheels', acc: 0.1, mass: 8, power: 20, cost: 7, dev: 1, tier: 1, why: 'Spinning wheels turn the spacecraft precisely. Work anywhere.' },
  { id: 'st', name: 'Star tracker + fine wheels', acc: 0.01, mass: 14, power: 35, cost: 15, dev: 2, tier: 3, why: 'Locks on to the stars for razor-sharp pointing.' }
];
const PROP = [
  { id: 'mono', name: 'Monopropellant thrusters', isp: 220, mass: 10, power: 0, cost: 5, dev: 0, tier: 1, why: 'Simple, but needs a lot of fuel for big manoeuvres.' },
  { id: 'bip', name: 'Bipropellant engine', isp: 310, mass: 35, power: 0, cost: 12, dev: 1, tier: 2, why: 'Strong, efficient burns for orbit insertion.' },
  { id: 'ion', name: 'Electric ion thruster', isp: 1800, mass: 45, power: 450, cost: 22, dev: 2, tier: 3, electric: true, why: 'Uses very little propellant, but pushes gently, so the journey takes months to years and drinks power.' }
];
/* comm rates in Mbps at 'near' (Earth orbit), 'moon', 'mars' distance */
const COMM = [
  { id: 'sb', name: 'S-band radio', mass: 6, power: 15, cost: 5, dev: 0, rate: { e: 2, m: 0.4, r: 0.02 }, tier: 1, why: 'Small and cheap; a trickle of data.' },
  { id: 'xb', name: 'X-band radio', mass: 14, power: 40, cost: 12, dev: 0, rate: { e: 25, m: 6, r: 0.3 }, tier: 1, why: 'The workhorse of science missions.' },
  { id: 'ka', name: 'Ka-band high-rate radio', mass: 24, power: 85, cost: 24, dev: 2, rate: { e: 150, m: 30, r: 1.5 }, tier: 2, why: 'Fire-hose speed near Earth; it fades fast with distance.' },
  { id: 'dsh', name: 'X-band + 2 m dish', mass: 55, power: 70, cost: 32, dev: 2, rate: { e: 40, m: 12, r: 4 }, tier: 2, why: 'A big dish focuses the beam. Heavy, but the best choice for Mars.' }
];
const OBC = [
  { id: 'o1', name: 'Basic flight computer', mass: 3, power: 8, cost: 4, dev: 0, comp: 1.0, bufferGb: 4000, auto: 1, tier: 1, why: 'Sends everything raw. Needs ground help when something goes wrong.' },
  { id: 'o2', name: 'Computer with compression', mass: 5, power: 15, cost: 9, dev: 1, comp: 1.6, bufferGb: 10000, auto: 2, tier: 1, why: 'Squeezes data 1.6× before sending, and can restart itself.' },
  { id: 'o3', name: 'Edge-AI onboard processing', mass: 8, power: 30, cost: 18, dev: 3, comp: 3.0, bufferGb: 30000, auto: 3, tier: 3, why: 'A small neural network keeps only the interesting data and spots faults on its own.' }
];
const TEAMS = [
  { id: 't_lean', name: 'Lean ground team', cost: 0.6, rec: 1.3, why: 'One shift. Cheap, slow to fix problems.' },
  { id: 't_std', name: 'Standard ground team', cost: 1.0, rec: 1.0, why: 'Normal staffing.' },
  { id: 't_full', name: '24/7 ground team', cost: 1.7, rec: 0.6, why: 'Always on console. Problems get fixed fast.' }
];

/* Orbits. fit = how well each instrument kind works from here. vis = drawing params. */
const ORBITS = {
  earth: [
    { id: 'leo', name: 'Low Earth Orbit', alt: '500 km · 51° tilt', dest: 'leo', period: 1.58, eclipseH: 0.6, contact: 40, dvIns: 0, dvMo: 4, transfer: [0.1, 0.1], polar: false,
      fit: { imaging: 0.8, radar: 0.8, ranging: 0.8, spectro: 1, sounder: 0.7, mag: 1 }, vis: { rx: 1.45, ry: 0.5, tilt: -18 },
      note: 'Cheap to reach and sharp views, but it only passes over a band of the planet. Ground stations see it for just ~40 min a day, and thin air drags it down, so it needs fuel to stay up.' },
    { id: 'sso', name: 'Sun-synchronous Orbit', alt: '700 km · 98° polar', dest: 'sso', period: 1.65, eclipseH: 0.55, contact: 70, dvIns: 20, dvMo: 1.5, transfer: [0.1, 0.1], polar: true,
      fit: { imaging: 1, radar: 1, ranging: 1, spectro: 1, sounder: 0.9, mag: 1 }, vis: { rx: 1.6, ry: 0.55, tilt: 80 },
      note: 'Passes over every place at the same local time, so lighting is consistent and coverage is global. Polar tracks meet ground stations often (~70 min a day).' },
    { id: 'geo', name: 'Geostationary Orbit', alt: '35,786 km', dest: 'gto', period: 24, eclipseH: 1.2, contact: 1300, dvIns: 1500, dvMo: 0.5, transfer: [0.5, 14], polar: false,
      fit: { imaging: 0.45, radar: 0.3, ranging: 0.2, spectro: 0.1, sounder: 1, mag: 0.8 }, vis: { rx: 2.5, ry: 0.85, tilt: -6 },
      note: 'Hovers over one spot and talks to the ground almost all day. Far away, so pictures are coarse, and it takes a lot of rocket and fuel to get there.' }
  ],
  moon: [
    { id: 'llo_p', name: 'Low polar orbit', alt: '100 km · polar', dest: 'tli', period: 1.96, eclipseH: 0.6, contact: 420, dvIns: 900, dvMo: 2.0, transfer: [0.15, 7], polar: true,
      fit: { imaging: 1, radar: 1, ranging: 1, spectro: 1, sounder: 0, mag: 1 }, vis: { rx: 1.5, ry: 0.5, tilt: 82 },
      note: 'Sees both poles up close, where ice hides in permanently shadowed craters. Lunar gravity is lumpy, so it needs regular fuel burns to stay in place.' },
    { id: 'llo_e', name: 'Low equatorial orbit', alt: '100 km · equatorial', dest: 'tli', period: 1.96, eclipseH: 0.6, contact: 420, dvIns: 800, dvMo: 2.0, transfer: [0.15, 7], polar: false,
      fit: { imaging: 0.5, radar: 0.3, ranging: 0.5, spectro: 0.2, sounder: 0, mag: 0.8 }, vis: { rx: 1.5, ry: 0.4, tilt: -10 },
      note: 'Slightly cheaper to enter, but the poles are never in view, and the poles are where the ice is.' },
    { id: 'llo_f', name: 'Elliptical polar orbit', alt: '100 × 6,000 km', dest: 'tli', period: 6.5, eclipseH: 0.7, contact: 600, dvIns: 700, dvMo: 0.6, transfer: [0.15, 7], polar: true,
      fit: { imaging: 0.6, radar: 0.7, ranging: 0.6, spectro: 0.55, sounder: 0, mag: 1 }, vis: { rx: 2.4, ry: 0.9, tilt: 78 },
      note: 'Stable and fuel-cheap for a long life, but the spacecraft is high above the surface for most of each orbit, so instruments see less detail.' }
  ],
  mars: [
    { id: 'lmo', name: 'Low Mars orbit', alt: '400 km · 93°', dest: 'mts', period: 1.9, eclipseH: 0.7, contact: 220, dvIns: 1450, dvMo: 1.0, transfer: [7, 20], polar: true,
      fit: { imaging: 1, radar: 1, ranging: 1, spectro: 1, sounder: 0.85, mag: 1 }, vis: { rx: 1.5, ry: 0.5, tilt: 76 },
      note: 'Sharp views of the whole planet as it turns below. Ground contact is short, and Mars is far, so every bit is precious.' },
    { id: 'areo', name: 'Areostationary orbit', alt: '17,000 km', dest: 'mts', period: 24.6, eclipseH: 1.0, contact: 1100, dvIns: 1750, dvMo: 0.3, transfer: [7, 20], polar: false,
      fit: { imaging: 0.5, radar: 0.2, ranging: 0.2, spectro: 0.1, sounder: 1, mag: 0.8 }, vis: { rx: 2.5, ry: 0.85, tilt: -6 },
      note: 'Stays over one longitude, so weather is watched continuously and the link to Earth is nearly always open. It is high up, so surface detail is coarse.' },
    { id: 'mel', name: 'Elliptical science orbit', alt: '250 × 33,000 km', dest: 'mts', period: 16, eclipseH: 1.1, contact: 700, dvIns: 1100, dvMo: 0.5, transfer: [7, 20], polar: true,
      fit: { imaging: 0.7, radar: 0.6, ranging: 0.6, spectro: 0.5, sounder: 0.9, mag: 1 }, vis: { rx: 2.5, ry: 1.0, tilt: 70 },
      note: 'Cheaper to enter. Swoops low for close looks, then rises to see the whole planet disc.' }
  ]
};

/* Launch vehicles: payload capacity (kg) to each destination class */
const LAUNCHERS = [
  { id: 'kes', name: 'Kestrel S', size: 'Small', cap: { leo: 380, sso: 260, gto: 0, tli: 0, mts: 0 }, cost: 14, rel: 0.92, why: 'Cheap, small-satellite launcher. Cannot leave Earth orbit.' },
  { id: 'ard', name: 'Ardent M', size: 'Medium', cap: { leo: 2600, sso: 1800, gto: 900, tli: 520, mts: 330 }, cost: 42, rel: 0.95, why: 'Capable and affordable. Light spacecraft only for the Moon and Mars.' },
  { id: 'bor', name: 'Borealis H', size: 'Heavy', cap: { leo: 9000, sso: 6000, gto: 3800, tli: 1900, mts: 1400 }, cost: 105, rel: 0.955, why: 'Reaches the Moon and Mars with room to spare.' },
  { id: 'tit', name: 'Titan Rex', size: 'Super-heavy', cap: { leo: 22000, sso: 15000, gto: 9500, tli: 5200, mts: 4300 }, cost: 215, rel: 0.97, why: 'Lifts almost anything. Costs almost anything.' }
];
const DEST_NAME = { leo: 'low Earth orbit', sso: 'sun-synchronous orbit', gto: 'geostationary transfer', tli: 'lunar transfer', mts: 'Mars transfer' };

const DIFFS = {
  beginner: { id: 'beginner', name: 'Beginner', maxTier: 2, events: 0.6, launchRisk: false, budgetMul: 1, windowAdj: 0, hints: true, blurb: 'Simple parts, gentle events, no launch failures, hints on.' },
  standard: { id: 'standard', name: 'Standard', maxTier: 3, events: 1, launchRisk: true, budgetMul: 1, windowAdj: 0, hints: false, blurb: 'All parts, normal event rate, launch can fail.' },
  expert:   { id: 'expert', name: 'Expert', maxTier: 3, events: 1.5, launchRisk: true, budgetMul: 0.9, windowAdj: -4, hints: false, blurb: 'Budget 10% tighter, shorter window, harsher events.' }
};

const SEAT_SETS = {
  1: [{ id: 'dir', name: 'Mission Director', domains: ['instruments', 'bus', 'comms', 'orbit', 'ops'] }],
  2: [{ id: 'sci', name: 'Science & Mission Design', domains: ['instruments', 'orbit'] }, { id: 'eng', name: 'Engineering & Operations', domains: ['bus', 'comms', 'ops'] }],
  3: [{ id: 'sci', name: 'Science Lead', domains: ['instruments'] }, { id: 'eng', name: 'Spacecraft Engineer', domains: ['bus'] }, { id: 'ops', name: 'Mission & Ops Manager', domains: ['comms', 'orbit', 'ops'] }],
  4: [{ id: 'sci', name: 'Science Lead', domains: ['instruments'] }, { id: 'eng', name: 'Spacecraft Engineer', domains: ['bus'] }, { id: 'plan', name: 'Mission Planner', domains: ['orbit'] }, { id: 'ops', name: 'Comms & Budget Lead', domains: ['comms', 'ops'] }]
};
const DOMAIN_NAME = { instruments: 'Instruments', bus: 'Spacecraft bus', comms: 'Comms & data', orbit: 'Orbit & launch', ops: 'Operations' };
function canEditDomain(playerCount, seatIndex, domain) {
  const roles = SEAT_SETS[playerCount];
  return !!(roles && Number.isInteger(seatIndex) && roles[seatIndex] && roles[seatIndex].domains.includes(domain));
}

/* Scenarios. Requirement tests receive the metrics object m. */
const SCENARIOS = [
  { id: 'coast', body: 'earth', name: 'Changing Coastlines', level: 'Beginner', budget: 240, target: 100, refMonths: 18, window: 30, cadence: 3, minLife: 18,
    pitch: 'Measure how fast shorelines retreat and how high the sea sits.',
    brief: 'Coastal cities need a yearly map of how shorelines are moving and how high the sea surface stands. Build a satellite that measures both, keeps the data flowing home, and stays inside its budget.',
    synergy: { a: ['imaging'], b: ['ranging', 'radar'], bonus: 0.10, text: 'Pictures plus height measurements give a richer coastal picture (+10% science).' },
    oppKinds: ['imaging', 'ranging', 'radar'], oppText: 'A once-in-a-decade storm surge hits the coast. Your sensors can capture it.',
    reqs: [
      { id: 'sense', text: 'Carry an instrument that can see or measure the coast', test: m => m.kinds.some(k => ['imaging', 'ranging', 'radar'].includes(k)) },
      { id: 'alt', text: 'Fly below 1,000 km so details stay sharp', test: m => ['leo', 'sso'].includes(m.orbit.id) },
      { id: 'life', text: 'Operate for at least 24 months', test: m => m.opsMonths >= 24 },
      { id: 'data', text: 'Bring home at least 90% of the data you collect', test: m => m.dataRatio >= 0.9 },
      { id: 'science', text: 'Return the 100-point science target', test: m => m.sciPotential >= 100 },
      { id: 'budget', text: 'Stay within budget', test: m => m.cost <= m.budget }
    ],
    strategies: ['Light and lean: one imager on the small rocket. Cheap and quick, but little science.', 'Balanced: imager plus radar altimeter in a sun-synchronous orbit with an X-band radio.', 'Data-heavy: radar plus high-res camera with Ka-band and Edge-AI processing. Top science, tight budget.'] },
  { id: 'ice', body: 'moon', name: 'Hunt for Lunar Ice', level: 'Intermediate', budget: 290, target: 130, refMonths: 12, window: 32, cadence: 6, minLife: 12,
    pitch: 'Find water ice hiding in the Moon’s permanently shadowed craters.',
    brief: 'Future crews will need water. Fly an orbiter that can find hydrogen at the lunar poles. Beyond Earth’s magnetic field, some familiar parts stop working, and the radio link gets thin.',
    synergy: { a: ['spectro'], b: ['ranging', 'imaging'], bonus: 0.12, text: 'An ice signal plus a terrain map shows where the ice sits (+12% science).' },
    oppKinds: ['spectro', 'ranging', 'radar'], oppText: 'A fresh impact flash lights up a polar crater. Your instruments can study it.',
    reqs: [
      { id: 'h2', text: 'Carry an instrument that senses hydrogen (a spectrometer or radar)', test: m => m.kinds.some(k => ['spectro', 'radar'].includes(k)) },
      { id: 'polar', text: 'Fly a polar orbit, because the ice is at the poles', test: m => m.orbit.polar },
      { id: 'life', text: 'Operate for at least 18 months', test: m => m.opsMonths >= 18 },
      { id: 'data', text: 'Bring home at least 90% of the data you collect', test: m => m.dataRatio >= 0.9 },
      { id: 'science', text: 'Return the 130-point science target', test: m => m.sciPotential >= 130 },
      { id: 'window', text: 'Launch inside the 32-month development window', test: m => m.slip === 0 },
      { id: 'budget', text: 'Stay within budget', test: m => m.cost <= m.budget }
    ],
    strategies: ['Minimalist: two spectrometers on a tiny, light bus fitted onto the medium rocket.', 'Ice map: neutron spectrometer, laser altimeter and camera in a low polar orbit.', 'Radar route: SAR can see below the surface, but it needs a heavy bus and a big launcher.'] },
  { id: 'mars', body: 'mars', name: 'Mars Weather Watch', level: 'Advanced', budget: 460, target: 140, refMonths: 23, window: 30, cadence: 26, minLife: 23,
    pitch: 'Watch dust storms and weather for a full Martian year.',
    brief: 'Dust storms can swallow Mars for weeks. Build an orbiter that tracks the weather for one Martian year. Sunlight is weak, the link home is thin, and missing the launch window means waiting 26 months.',
    synergy: { a: ['sounder'], b: ['imaging'], bonus: 0.10, text: 'Atmospheric profiles plus pictures of the dust (+10% science).' },
    oppKinds: ['sounder', 'imaging'], oppText: 'A planet-encircling dust storm begins. Your instruments can follow it.',
    reqs: [
      { id: 'snd', text: 'Carry an atmospheric sounder', test: m => m.kinds.includes('sounder') },
      { id: 'life', text: 'Operate for at least 30 months', test: m => m.opsMonths >= 30 },
      { id: 'pwr', text: 'Keep the lights on in weak sunlight, including eclipses', test: m => m.powerMargin >= 0 && m.battOK >= 1 },
      { id: 'data', text: 'Bring home at least 90% of the data you collect', test: m => m.dataRatio >= 0.9 },
      { id: 'science', text: 'Return the 140-point science target', test: m => m.sciPotential >= 140 },
      { id: 'window', text: 'Make the Mars launch window (a miss costs 26 months)', test: m => m.slip === 0 },
      { id: 'budget', text: 'Stay within budget', test: m => m.cost <= m.budget }
    ],
    strategies: ['Continuous watch: sounder in areostationary orbit sees one hemisphere all day, with a nearly open radio link.', 'Global survey: sounder and imager in low Mars orbit, with big dish and onboard AI to beat the thin link.', 'Lean cruiser: electric propulsion saves fuel mass, but the trip is much longer.'] },
  { id: 'comet-flyby', type: 'flyby', encounterDays: 6, burstFactor: 24, body: 'mars', name: 'Comet Dust Flyby', level: 'Flyby · short encounter', budget: 390, target: 2, refMonths: 0.2, window: 30, cadence: 26, minLife: 6,
    pitch: 'Capture a brief burst of dust and gas data as the spacecraft passes the comet.',
    brief: 'A flyby does not enter orbit. It gets one short encounter, then leaves. The instruments produce a burst of data in a few days, so onboard storage, compression, and the later link home matter as much as observing time.',
    synergy: { a: ['imaging'], b: ['spectro'], bonus: 0.15, text: 'Dust images paired with gas spectra reveal the comet’s changing activity.' },
    oppKinds: ['imaging', 'spectro'], oppText: 'The comet sheds a fresh jet during the encounter.',
    reqs: [
      { id: 'flyby-sensor', text: 'Carry a camera or spectrometer for the close pass', test: m => m.kinds.some(k => ['imaging', 'spectro'].includes(k)) },
      { id: 'flyby-buffer', text: 'Use at least 10,000 Gbit of onboard buffer', test: m => m.ob.bufferGb >= 10000 },
      { id: 'flyby-data', text: 'Return at least 60% of the encounter data', test: m => m.dataRatio >= 0.6 },
      { id: 'flyby-science', text: 'Project at least 2 encounter science points', test: m => m.sciPotential >= 2 }
    ],
    strategies: ['Fast and lean: one camera and a small radio for a bright, nearby target.', 'Deep sampling: add a spectrometer, a large buffer, and onboard compression.', 'Link-first: use a high-rate radio and larger antenna to return more of the brief data burst.'] }
];

/* Player-defined mission objectives. Kind weights make the objective change science, not just its label. */
const OBJECTIVES = [
  { id: 'surface', name: 'Map the surface', description: 'Build a global map of terrain, elevation, and surface changes.', kinds: ['imaging', 'ranging', 'radar'], orbit: 'polar', minLife: 18, minData: 0.85, targetScale: 1, budgetScale: 1, synergy: { a: ['imaging'], b: ['ranging', 'radar'], bonus: 0.12, text: 'Surface images paired with elevation measurements improve the map.' }, opportunity: ['imaging', 'ranging', 'radar'] },
  { id: 'atmosphere', name: 'Study the atmosphere', description: 'Measure atmospheric layers, composition, and circulation.', kinds: ['sounder', 'spectro'], orbit: 'continuous', minLife: 18, minData: 0.8, targetScale: 0.95, budgetScale: 1.05, synergy: { a: ['sounder'], b: ['imaging', 'spectro'], bonus: 0.12, text: 'Atmospheric profiles gain context from images or spectra.' }, opportunity: ['sounder', 'imaging'] },
  { id: 'ice', name: 'Find water ice', description: 'Look for hydrogen signatures and map cold, shadowed terrain.', kinds: ['spectro', 'radar', 'ranging'], orbit: 'polar', minLife: 18, minData: 0.8, targetScale: 0.95, budgetScale: 1.05, synergy: { a: ['spectro', 'radar'], b: ['ranging', 'imaging'], bonus: 0.15, text: 'A volatile signal paired with terrain context improves ice-site confidence.' }, opportunity: ['spectro', 'ranging', 'radar'] },
  { id: 'magnetic', name: 'Measure the magnetic field', description: 'Track magnetic structure and how it changes over time.', kinds: ['mag', 'spectro'], orbit: 'polar', minLife: 18, minData: 0.7, targetScale: 0.8, budgetScale: 0.85, synergy: { a: ['mag'], b: ['spectro'], bonus: 0.1, text: 'Magnetic measurements paired with composition help explain local anomalies.' }, opportunity: ['mag', 'spectro'] },
  { id: 'weather', name: 'Monitor weather', description: 'Follow changing weather systems and surface conditions over time.', kinds: ['sounder', 'imaging'], orbit: 'continuous', minLife: 24, minData: 0.9, targetScale: 1.05, budgetScale: 1.1, synergy: { a: ['sounder'], b: ['imaging'], bonus: 0.15, text: 'Atmospheric profiles paired with repeated images improve weather tracking.' }, opportunity: ['sounder', 'imaging'] }
];

function objectiveById(id) { return OBJECTIVES.find(o => o.id === id) || OBJECTIVES[0]; }
function defaultMissionOptions(bodyId, objectiveId, priority) {
  const objective = objectiveById(objectiveId), baseBudget = { earth: 240, moon: 290, mars: 460 }[bodyId] || 240;
  const baseTarget = { earth: 100, moon: 130, mars: 140 }[bodyId] || 100;
  const selectedPriority = ['science', 'cost', 'longevity'].includes(priority) ? priority : 'science';
  const budgetScale = selectedPriority === 'cost' ? 0.85 : selectedPriority === 'longevity' ? 1.2 : 1;
  const targetScale = selectedPriority === 'science' ? 1.12 : selectedPriority === 'cost' ? 0.9 : 1;
  return { priority: selectedPriority, minLife: Math.min(36, Math.round(objective.minLife * (selectedPriority === 'longevity' ? 1.25 : 1))), minData: objective.minData, budgetCap: Math.round(baseBudget * objective.budgetScale * budgetScale), orbitType: objective.orbit, minScience: Math.round(baseTarget * objective.targetScale * targetScale) };
}
function buildScenario(bodyId, objectiveId, options) {
  const body = BODIES[bodyId] ? bodyId : 'earth', objective = objectiveById(objectiveId), fallback = defaultMissionOptions(body, objective.id, options && options.priority), input = Object.assign({}, fallback, options || {});
  const priority = ['science', 'cost', 'longevity'].includes(input.priority) ? input.priority : 'science';
  const priorityTarget = priority === 'science' ? 1.12 : priority === 'cost' ? 0.9 : 1;
  const baseBudget = { earth: 240, moon: 290, mars: 460 }[body];
  const baseTarget = { earth: 100, moon: 130, mars: 140 }[body];
  const budget = clamp(Number.isFinite(+input.budgetCap) && +input.budgetCap > 0 ? +input.budgetCap : fallback.budgetCap, 40, 1200);
  const target = Math.max(20, Math.min(500, Math.round(baseTarget * objective.targetScale * priorityTarget)));
  const minLife = clamp(Number.isFinite(+input.minLife) && +input.minLife > 0 ? +input.minLife : fallback.minLife, 6, 36);
  const minData = clamp(Number.isFinite(+input.minData) ? +input.minData : fallback.minData, 0.4, 1);
  const orbitType = ['any', 'polar', 'equatorial', 'continuous'].includes(input.orbitType) ? input.orbitType : fallback.orbitType;
  const minScience = clamp(Number.isFinite(+input.minScience) && +input.minScience > 0 ? +input.minScience : fallback.minScience || target, 10, 600);
  const kindWeight = Object.fromEntries(Object.keys(KINDS).map(k => [k, objective.kinds.includes(k) ? 1 : 0.4]));
  const reqs = [
    { id: 'objective', text: 'Carry hardware that serves “' + objective.name + '”', difficulty: 1.4, test: m => m.kinds.some(k => objective.kinds.includes(k)) },
    { id: 'life', text: 'Operate for at least ' + minLife + ' months', difficulty: 0.6 + minLife / 30, test: m => m.opsMonths >= minLife },
    { id: 'data', text: 'Return at least ' + Math.round(minData * 100) + '% of generated data', difficulty: 0.5 + minData, test: m => m.dataRatio >= minData },
    { id: 'budget', text: 'Keep total mission cost within $' + fmt(budget) + 'M', difficulty: 0.5 + Math.max(0, (baseBudget - budget) / baseBudget), test: m => m.cost <= budget },
    { id: 'orbit', text: ({ any: 'Use any orbit', polar: 'Use a polar orbit', equatorial: 'Use a low equatorial orbit', continuous: 'Use an orbit with continuous coverage' })[orbitType], difficulty: orbitType === 'any' ? 0.2 : 1, test: m => orbitType === 'any' || (orbitType === 'polar' ? !!m.orbit.polar : orbitType === 'continuous' ? m.orbit.period >= 12 : !m.orbit.polar && m.orbit.period < 12) },
    { id: 'science', text: 'Project at least ' + fmt(minScience) + ' science points', difficulty: 0.6 + minScience / Math.max(1, target), test: m => m.sciPotential >= minScience }
  ];
  return {
    id: 'custom:' + body + ':' + objective.id, body, objective: objective.id, custom: true, options: { priority, minLife, minData, budgetCap: budget, orbitType, minScience }, kindWeight,
    name: objective.name + ' · ' + BODIES[body].name, level: 'Custom objective', budget, target, refMonths: minLife, minLife,
    window: { earth: 30, moon: 32, mars: 30 }[body], cadence: body === 'mars' ? 26 : body === 'moon' ? 6 : 3,
    pitch: objective.description, brief: objective.description + ' Select the objective, requirements, and priority, then build a spacecraft around them.',
    synergy: objective.synergy, oppKinds: objective.opportunity, oppText: 'A rare event could help with this objective. Choose the matching instruments to make use of it.', reqs,
    strategies: ['Objective-first: select instruments with full science weight, then keep their power and data within limits.', 'Balanced: use a complementary sensor and a compatible orbit.', 'Risk-reward: tighten one or more requirements to earn a higher score multiplier.']
  };
}

function sandboxScenario(bodyId) {
  const t = { earth: 100, moon: 130, mars: 140 }[bodyId];
  return { id: 'sandbox', body: bodyId, name: 'Sandbox', level: 'Free play', budget: 1500, target: t, refMonths: 18, window: 99, cadence: 1, minLife: 6,
    pitch: 'No requirements and a huge budget. Experiment freely.', brief: 'Free play at ' + BODIES[bodyId].name + '. The budget is huge, nothing is required, and the same physics applies. Try wild designs and read what the report says.',
    synergy: { a: ['imaging'], b: ['ranging', 'radar'], bonus: 0.08, text: 'Pictures plus height measurements (+8% science).' }, oppKinds: ['imaging', 'sounder', 'ranging'], oppText: 'A rare natural event passes below.', reqs: [], strategies: [] };
}
function allParts() {
  const m = {};
  [INSTR, STRUCT, ARRAY, BATT, ADCS, PROP, COMM, OBC, TEAMS, LAUNCHERS].forEach(arr => arr.forEach(p => { m[p.id] = p; }));
  return m;
}
const BYID = allParts();
