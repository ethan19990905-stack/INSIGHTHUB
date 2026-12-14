console.log('process.type:', process.type);
console.log('process.versions.electron:', process.versions.electron);
console.log('resolve electron:', require.resolve('electron'));
const electron = require('electron');
console.log('typeof electron:', typeof electron);
console.log('electron.app:', electron && electron.app);
