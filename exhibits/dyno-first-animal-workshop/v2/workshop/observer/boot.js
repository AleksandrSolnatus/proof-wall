import('./viewer.js').catch(error=>{
  const failure=document.getElementById('stageError');
  failure.hidden=false;
  failure.textContent='The 3D view could not start. Use a browser with WebGL 2 enabled. '+error.message;
  document.getElementById('status').textContent='3D view unavailable';
});
