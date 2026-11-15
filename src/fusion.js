'use strict';
/* Saeed project data adapted for Mission Forge's browser-only architecture. */
const REAL_INSTRUMENTS = [
  { id: 'real_lola', name: 'LOLA laser altimeter', mission: 'LRO', body: 'Moon', mass: 11.3, power: 33.4, dataGB: 0.108, equivalent: 'Laser altimeter', note: 'Builds precise 3-D height maps of the lunar surface.', source: 'NASA LRO press kit; NASA LOLA fact sheet' },
  { id: 'real_lend', name: 'LEND neutron detector', mission: 'LRO', body: 'Moon', mass: 25.8, power: 11.6, dataGB: null, equivalent: 'Neutron spectrometer', note: 'Measures escaping neutrons to map hydrogen that may indicate near-surface water ice.', source: 'NASA LRO press kit' },
  { id: 'real_diviner', name: 'Diviner radiometer', mission: 'LRO', body: 'Moon', mass: 11, power: 24.7, dataGB: null, equivalent: 'Thermal imager', note: 'Measures lunar surface temperatures, including permanently shadowed regions.', source: 'NASA LRO press kit' },
  { id: 'real_lroc', name: 'LROC camera system', mission: 'LRO', body: 'Moon', mass: 19.2, power: 24, dataGB: null, equivalent: 'High-resolution camera', note: 'Images the lunar surface and landing-site hazards.', source: 'NASA LRO press kit; LROC fact sheet' },
  { id: 'real_crater', name: 'CRaTER radiation telescope', mission: 'LRO', body: 'Moon', mass: 5.4, power: 7.3, dataGB: 0.0054, equivalent: 'Particle sensor', note: 'Counts cosmic rays and solar particles around the Moon.', source: 'NASA LRO press kit; PDS LRO mission document' }
];
function instrumentPhoto(kind) {
  /* All models in one instrument family reuse one recognizable reference photo. */
  const photos = {
    imaging: 'https://lroc.im-ldi.com/assets/NAC_3-0a69bb96e2b6a9d0d3f8975242124cf9990807146e7df761a677129e352c580b.jpg',
    radar: 'https://assets.science.nasa.gov/dynamicimage/assets/science/missions/nisar/nisar-jpl/images/NASAR%20SC_White_05112022.png',
    ranging: 'https://science.nasa.gov/wp-content/uploads/2024/03/mars-orbiter-laser-altimeter.jpg',
    spectro: 'https://scx2.b-cdn.net/gfx/news/2015/1-gammarayspec.jpg',
    sounder: 'https://airs.jpl.nasa.gov/rails/active_storage/blobs/redirect/eyJfcmFpbHMiOnsibWVzc2FnZSI6IkJBaHBJdz09IiwiZXhwIjpudWxsLCJwdXIiOiJibG9iX2lkIn19--8e9e7a6ec1b063c964cca9674abf82e43f8f9bec/16a.jpg',
    mag: 'https://assets.science.nasa.gov/content/dam/science/psd/mars/downloadable_items/3/37199_MAVEN-Magnetometer.jpg'
  };
  return photos[kind] || '';
}
function systemPhoto(group) {
  /* Keep the photo fixed per subsystem family, as in a network equipment catalog. */
  const photos = {
    structure: 'https://gpm.nasa.gov/sites/default/files/document_files/GPM-spacecraft-leftview.png',
    array: 'https://d2pn8kiwq2w21t.cloudfront.net/original_images/jpegPIA25135.jpg',
    battery: 'https://esahubble.org/media/archives/images/original/hst_batterymodule.jpg',
    adcs: 'https://assets.science.nasa.gov/dynamicimage/assets/science/psd/photojournal/pia/pia25/pia25495/PIA25495.jpg',
    prop: 'https://d2pn8kiwq2w21t.cloudfront.net/original_images/jpegPIA23879.jpg',
    comm: 'https://assets.science.nasa.gov/dynamicimage/assets/science/psd/photojournal/pia/pia21/pia21479/PIA21479.jpg',
    obc: 'https://mms.gsfc.nasa.gov/images/subsystem_pics/mechanical/032_mechanical_lg.png',
    launcher: 'https://assets.science.nasa.gov/dynamicimage/assets/science/psd/mars/resources/detail_files/3/3779_msl20111126_rocket_launch_2011_8028-full2.jpg',
    team: 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/fd/STS-128_MCC_space_station_flight_control_room.jpg/1280px-STS-128_MCC_space_station_flight_control_room.jpg'
  };
  return photos[group] || '';
}
function hardwarePhotoMarkup(url, label) {
  if (!url) return '';
  return '<img class="hardware-photo" src="' + url + '" alt="' + label + ' reference photograph" loading="lazy" referrerpolicy="no-referrer" onerror="this.hidden=true;this.parentElement.classList.add(\'photo-unavailable\')">';
}

function showInfoDock(content) {
  const old = document.getElementById('component-info');
  if (old) old.remove();
  const dock = document.createElement('aside');
  dock.id = 'component-info';
  dock.className = 'component-info-dock';
  dock.setAttribute('role', 'dialog');
  dock.setAttribute('aria-modal', 'true');
  dock.setAttribute('aria-labelledby', 'component-info-title');
  dock.innerHTML = '<section class="component-info-panel">' + content + '</section>';
  const title = dock.querySelector('.info-dock-header h2');
  if (title) title.id = 'component-info-title';
  document.body.appendChild(dock);
  const dialog = MFUI.bindDialog(dock, dock, () => dock.remove(), { initialFocus: '.info-close' });
  dock.querySelector('.info-close').onclick = dialog.close;
  dock.onclick = event => { if (event.target === dock) dialog.close(); };
  return { dock, close: dialog.close };
}
function showPartInfo(group, part, stats) {
  const headings = { structure: 'STRUCTURE DETAILS', array: 'SOLAR ARRAY DETAILS', battery: 'BATTERY DETAILS', adcs: 'POINTING CONTROL DETAILS', prop: 'PROPULSION DETAILS', comm: 'RADIO DETAILS', obc: 'FLIGHT COMPUTER DETAILS', orbit: 'ORBIT DETAILS', launcher: 'LAUNCH VEHICLE DETAILS', team: 'GROUND TEAM DETAILS' };
  const content = '<header class="info-dock-header"><div><span class="eyebrow">' + (headings[group] || 'SYSTEM DETAILS') + '</span><h2>' + part.name + '</h2></div><button class="info-close" aria-label="Close details">×</button></header>' +
    '<p class="info-description">' + (part.why || part.note || 'Mission system choice.') + '</p><div class="component-stats">' + stats + '</div>';
  showInfoDock(content);
}

const REAL_MISSIONS = [
  { id: 'landsat9', name: 'Landsat 9', body: 'Earth', launched: '2021', vehicle: 'Atlas V 401', launchMass: 2711, dryMass: 1512, powerW: 4300, instruments: 2, note: 'Sun-synchronous orbit at 705 km and 98.2° inclination; OLI-2 and TIRS-2 provide land imagery and thermal measurements.', source: 'CEOS EO Handbook; ESA eoPortal; NASA TIRS-2 presentation' },
  { id: 'lro', name: 'Lunar Reconnaissance Orbiter', body: 'Moon', launched: '2009', vehicle: 'Atlas V 401', launchMass: 1916, dryMass: 1018, powerW: 824, instruments: 6, note: 'A long-running lunar orbiter with six science instruments and high-rate communications.', source: 'ESA eoPortal; NASA LRO press kit' },
  { id: 'mro', name: 'Mars Reconnaissance Orbiter', body: 'Mars', launched: '2005', vehicle: 'Atlas V 401', launchMass: 2180, dryMass: 1031, powerW: null, instruments: 6, note: 'Carried substantial propellant to brake into Mars orbit; mass and power illustrate the cost of deep-space operations.', source: 'NASA PDS MRO host catalog' },
  { id: 'clipper', name: 'Europa Clipper', body: 'Europa', launched: '2024', vehicle: 'Falcon Heavy', launchMass: 6065, dryMass: 3241, powerW: 600, instruments: 9, note: 'Studies Europa with repeated flybys from orbit around Jupiter, reducing exposure to Europa’s intense radiation environment.', source: 'NASA/JPL Europa Clipper fact sheet' }
];

/* Make the sourced instruments selectable in the existing payload designer.
   Cost, development time, and the missing data rates remain labeled estimates. */
REAL_INSTRUMENTS.forEach(row => {
  const match = ({
    'Laser altimeter': 'lidar', 'Neutron spectrometer': 'neut', 'Thermal imager': 'tir',
    'High-resolution camera': 'hrc', 'Particle sensor': 'mag'
  })[row.equivalent];
  const analog = INSTR.find(i => i.id === match) || INSTR[0];
  const bodyKey = ({ Earth: 'e', Moon: 'm', Mars: 'r' })[row.body];
  const science = { e: 1, m: 1, r: 1 };
  science[bodyKey] = analog.sci[bodyKey];
  science[bodyKey === 'm' ? 'e' : 'm'] = Math.max(2, Math.round(analog.sci[bodyKey] * 0.3));
  science.r = bodyKey === 'r' ? analog.sci.r : Math.max(2, Math.round(analog.sci[bodyKey] * 0.35));
  const dataGbit = row.dataGB == null ? analog.data : row.dataGB * 8;
  INSTR.push({
    id: row.id, name: row.name + ' (real)', kind: analog.kind, mass: row.mass, power: row.power,
    cost: Math.round(analog.cost * row.mass / Math.max(1, analog.mass) * 10) / 10,
    data: dataGbit, dev: analog.dev, need: analog.need, tier: 1, sci: science,
    real: true,
    why: row.note + ' Published mass and power are shown; cost and any missing data rate use a generic instrument estimate. Source: ' + row.source + '.'
  });
});

const MISSION_GLOSSARY = [
  ['Mass and launch capacity', 'Every kilogram must fit within the launcher capacity for the chosen destination. Mass margin helps absorb late design growth.'],
  ['Budget and reliability', 'A mission budget pays for development, launch, and years of operations. Keeping a reserve makes it easier to handle delays and failures.'],
  ['Operations cost', 'Ground teams, antennas, and mission complexity all affect the cost of operating a spacecraft over time.'],
  ['Delta-v (Δv)', 'The change in speed a spacecraft needs for maneuvers such as orbit insertion and station keeping. More Δv generally means more propellant.'],
  ['Specific impulse (Isp)', 'A measure of propulsion efficiency. Higher Isp means an engine uses less propellant for the same change in speed, though it may add other constraints.'],
  ['Power and solar arrays', 'Solar arrays generate electricity, but their output drops farther from the Sun and may degrade during the mission.'],
  ['Eclipses and batteries', 'Batteries power the spacecraft while a planet blocks sunlight. Larger batteries add mass and cost.'],
  ['Data rate and downlink', 'Instruments create data, and the radio link must send it home. Distance, antenna size, ground contact time, and power all affect capacity.'],
  ['Radiation hardness', 'Electronics need protection from energetic particles. Deep-space missions often need more radiation-tolerant hardware.'],
  ['Redundancy', 'Backup components add cost and mass but can keep a mission operating after a component fails.'],
  ['Margins and reserves', 'Mass, power, and budget margins leave room for uncertainty and design changes.'],
  ['Random events', 'The simulation has random events: sudden events that might happen during the mission. Reserves, radiation-hardened parts, and autonomy help you recover from them.']
];

/* NASA reference dataset: learning-only, intentionally separate from game math. */
const NASA_REFERENCE_DATA = [
  { topic: 'Power systems', detail: 'Spacecraft power includes generation, energy storage, and power management/distribution. Array output varies with Sun distance and pointing; compare beginning-of-life and end-of-life power.', source: 'NASA Small Spacecraft State-of-the-Art, Power', url: 'https://www.nasa.gov/smallsat-institute/sst-soa/power-subsystems/' },
  { topic: 'Communications', detail: 'A communications system includes spacecraft and ground segments. RF and optical links trade data rate against power, mass, and pointing accuracy.', source: 'NASA Small Spacecraft State-of-the-Art, Communications', url: 'https://www.nasa.gov/smallsat-institute/sst-soa/soa-communications/' },
  { topic: 'Spacecraft subsystem references', detail: 'NASA’s annual SmallSat technology report includes chapters and summary tables covering platforms, propulsion, guidance and control, structures, thermal, avionics, communications, launch integration, and operations. Reported performance and technology maturity depend on mission conditions.', source: 'NASA Small Spacecraft State-of-the-Art', url: 'https://www.nasa.gov/smallsat-institute/sst-soa/' },
  { topic: 'Mission and investigation catalog', detail: 'NSSDCA’s Master Catalog indexes spacecraft, missions, investigations, and archived data, with records cross-linked to related catalog entries.', source: 'NASA NSSDCA Master Catalog', url: 'https://nssdc.gsfc.nasa.gov/about/about_nmc.html' },
  { topic: 'Launch vehicle performance', detail: 'Payload performance depends on the vehicle configuration and mission assumptions. Use performance data as a reference and retain those assumptions when comparing launch options.', source: 'NASA Launch Services Program Performance Website', url: 'https://elvperf.ksc.nasa.gov/Pages/Default.aspx' }
];

function realMissionComparison(m, scenario) {
  const body = ({ earth: 'Earth', moon: 'Moon', mars: 'Mars' })[scenario.body] || scenario.body;
  const real = REAL_MISSIONS.find(x => x.body === body);
  if (!real) return '';
  return '<section class="card" style="margin-top:14px"><h3>Compare with a real mission</h3>' +
    '<p class="small mute" style="margin-top:5px">A scale reference for ' + real.name + ' (' + real.launched + ', ' + real.vehicle + '). Your simulated design uses simplified game estimates.</p>' +
    '<div class="tablewrap" style="margin-top:10px"><table class="hof"><tr><th>Measure</th><th>Your design</th><th>' + real.name + '</th></tr>' +
    '<tr><td>Launch mass</td><td>' + fmt(m.wet) + ' kg</td><td>' + fmt(real.launchMass) + ' kg</td></tr>' +
    '<tr><td>Dry mass</td><td>' + fmt(m.dry) + ' kg</td><td>' + fmt(real.dryMass) + ' kg</td></tr>' +
    '<tr><td>Power</td><td>' + fmt(m.genW) + ' W generated</td><td>' + (real.powerW ? fmt(real.powerW) + ' W' : 'not listed') + '</td></tr>' +
    '<tr><td>Instruments</td><td>' + m.inst.length + '</td><td>' + real.instruments + '</td></tr></table></div>' +
    '<p class="small" style="margin-top:10px">' + real.note + '</p><p class="small mute" style="margin-top:5px">Reference: ' + real.source + '</p></section>';
}

function showLearningCenter() {
  if (document.getElementById('learning-overlay')) return;
  const overlay = document.createElement('div');
  overlay.id = 'learning-overlay';
  overlay.innerHTML = '<button class="primer-backdrop" aria-label="Close learning center"></button><section class="primer-panel" role="dialog" aria-modal="true" aria-labelledby="primer-title" tabindex="-1"><header class="primer-header"><div><span class="small">LEARNING CENTER</span><h2 id="primer-title">Mission design primer</h2><p class="small mute">Plain-language notes for the decisions in your mission.</p></div><button class="btn" id="primer-close" aria-label="Close primer">×</button></header><div class="primer-list">' +
    MISSION_GLOSSARY.map((g, i) => '<article class="primer-item"><div class="primer-icon">' + String(i + 1).padStart(2, '0') + '</div><div><h3>' + g[0] + '</h3><p>' + g[1] + '</p></div></article>').join('') +
    '<h3 style="margin-top:18px">NASA reference dataset</h3><p class="small mute" style="margin:5px 0 10px">Reference material for learning. These entries do not change the simulation calculations.</p>' + NASA_REFERENCE_DATA.map(r => '<article class="primer-item"><div class="primer-icon">NASA</div><div><h3>' + r.topic + '</h3><p>' + r.detail + '</p><p class="small mute"><a href="' + r.url + '" target="_blank" rel="noopener noreferrer">' + r.source + ' ↗</a></p></div></article>').join('') +
    '<h3 style="margin-top:18px">Real instrument data</h3>' + REAL_INSTRUMENTS.map(i => '<article class="primer-item"><div class="primer-icon">🔬</div><div><h3>' + i.name + ' · ' + i.mission + '</h3><p>' + i.note + ' ' + i.mass + ' kg · ' + i.power + ' W' + (i.dataGB == null ? ' · game data-rate estimate' : ' · ' + i.dataGB + ' GB/day') + '</p><p class="small mute">Selectable in the payload tab. Mass and power are published figures; game cost, science, and where unavailable data rate are estimates. Source: ' + i.source + '</p></div></article>').join('') +
    '</div></section>';
  document.body.appendChild(overlay);
  const dialog = overlay.querySelector('.primer-panel');
  const controls = MFUI.bindDialog(overlay, dialog, () => overlay.remove(), { initialFocus: '#primer-close' });
  overlay.querySelector('.primer-backdrop').onclick = controls.close;
  overlay.querySelector('#primer-close').onclick = controls.close;
}

function showComponentInfo(part) {
  const real = REAL_INSTRUMENTS.find(x => x.id === part.id);
  const installed = S.d.inst.includes(part.id), editable = canEdit('instruments'), full = S.d.inst.length >= 6;
  const action = !editable ? 'Switch seats to edit payload' : installed ? 'Remove from payload' : full ? 'Payload full (6/6)' : 'Add to payload';
  const disabled = !editable || (!installed && full);
  const content = '<header class="info-dock-header"><div><span class="eyebrow">PAYLOAD DETAILS</span><h2>' + part.name + '</h2></div><button class="info-close" aria-label="Close details">×</button></header>' +
    '<p class="info-description">' + part.why + '</p><div class="component-stats"><span>Mass <b>' + part.mass + ' kg</b></span><span>Power <b>' + part.power + ' W</b></span><span>Data <b>' + part.data + ' Gbit/day</b></span><span>Science <b>' + part.sci[BODIES[S.sc.body].key] + ' / yr</b></span></div>' +
    '<p class="small mute info-source">' + (real ? 'Published mass and power; game cost, science, and marked data values are estimates. Source: ' + real.source + '.' : 'Game component values are simplified estimates.') + '</p>' +
    '<button class="btn primary" id="component-action"' + (disabled ? ' disabled' : '') + '>' + action + '</button>';
  const view = showInfoDock(content);
  view.dock.querySelector('#component-action').onclick = () => { toggleInstrument(part.id); view.close(); };
}
