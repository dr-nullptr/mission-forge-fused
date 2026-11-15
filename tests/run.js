// Loads the game scripts and runs the balance check: npm test
const fs = require('fs'), path = require('path');
const src = ['data.js', 'model.js'].map(f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')).join('\n');
const test = fs.readFileSync(path.join(__dirname, 'balance.js'), 'utf8');
(0, eval)(src + '\n' + test);
