import fs from 'node:fs';
fs.appendFileSync('dist/styles.css','\n'+fs.readFileSync('src/redesign.css','utf8'));
