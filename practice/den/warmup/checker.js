// GhostHourSec door check. Usage: node checker.js 'GHS{...}'
const c = [109,98,121,81,64,30,92,30,89,73,88,27,90,94,117,66,27,78,25,89,117,68,26,94,66,27,68,77,87];
const flag = c.map(b => String.fromCharCode(b ^ 0x2A)).join('');
console.log(process.argv[2] === flag ? 'accepted' : 'rejected');
