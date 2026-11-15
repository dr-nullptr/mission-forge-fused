const fs = require('node:fs');
const path = require('node:path');
const source = ['data.js', 'model.js'].map(f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')).join('\n');
const search = fs.readFileSync(path.join(__dirname, 'search-balance-body.js'), 'utf8');
(0, eval)(source + '\n' + search);
