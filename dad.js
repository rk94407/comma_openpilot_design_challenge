(() => {
  "use strict";

  // ---- virtual device coordinate space (comma 3X is 2160x1080) ----
  const W = 2160, H = 1080;
  const canvas = document.getElementById("scene");
  const ctx = canvas.getContext("2d");

  // ---- palette ----
  const C = {
    cyan:[43,217,210], yellow:[245,197,24], red:[255,69,58],
    green:[31,224,95], grey:[90,95,97], bg:[11,14,15],
  };
  const rgb = (c,a=1)=>`rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const lerp = (a,b,t)=>a+(b-a)*t;
  const clamp = (x,a,b)=>x<a?a:(x>b?b:x);
  const mix = (c1,c2,t)=>[lerp(c1[0],c2[0],t),lerp(c1[1],c2[1],t),lerp(c1[2],c2[2],t)];

  // confidence color along the dial radius (smooth but banded)
  const STOPS = [[0,C.cyan],[0.50,C.cyan],[0.62,C.yellow],[0.82,C.yellow],[0.94,C.red],[1,C.red]];
  function colorAt(t){
    t = clamp(t,0,1);
    for(let i=0;i<STOPS.length-1;i++){
      const [t0,c0]=STOPS[i], [t1,c1]=STOPS[i+1];
      if(t<=t1) return mix(c0,c1,(t-t0)/(t1-t0||1));
    }
    return STOPS[STOPS.length-1][1];
  }

  // ---- live inputs (0..1 confidence, -1..1 steering & longitudinal) ----
  const inputs = { confidence:1, steering:0, longitudinal:0, engaged:true };
  //  steering: +1 = running out of RIGHT torque (ball pushed right)
  //  longitudinal: +1 = running out of BRAKING (ball pushed UP), -1 = out of ACCEL (ball DOWN)

  // ---- dial geometry (bottom-left), in virtual coords ----
  const dial = { cx:255, cy:H-255, R:190, ballR:34 };

  // ---- ball physics state (relative to dial center) ----
  const ball = { x:0, y:0, vx:0, vy:0 };
  let driftAngle = 0;
  let pulsePhase = 0;
  let critPhase = 0;
  let showLegend = true;

  // ---------- scenario system ----------
  // each scenario = list of keyframes {t, c, s, l, e}; first key is auto-snapshot
  const SCENARIOS = {
    cruise:       { name:"1 · Highway cruise",        tail:s=>[ {t:1.4, c:0.97, s:0, l:0, e:true} ] },
    curve:        { name:"2 · Sharp curve, low torque", tail:s=>[ {t:0.5, c:0.85, s:0.55, l:0, e:true},{t:1.6, c:0.72, s:0.82, l:0.05, e:true} ] },
    brake:        { name:"3 · Sudden stop, brake limit", tail:s=>[ {t:0.45, c:0.55, s:0, l:1.0, e:true} ] },
    construction: { name:"4 · Construction, low confidence", tail:s=>[ {t:1.5, c:0.22, s:0.08, l:-0.05, e:true} ] },
    disengage:    { name:"5 · Disengaged",            tail:s=>[ {t:0.45, c:0.5, s:0, l:0, e:true},{t:0.46, c:0.5, s:0, l:0, e:false} ] },
  };
  const SCN_KEYS = Object.keys(SCENARIOS);
  let scenario = null; // {start, keys, id}

  function startScenario(id){
    const snap = { c:inputs.confidence, s:inputs.steering, l:inputs.longitudinal, e:inputs.engaged };
    const keys = [{t:0, ...snap}].concat(SCENARIOS[id].tail(snap));
    scenario = { start: performance.now(), keys, id };
    document.querySelectorAll("button.scn").forEach(b=>b.classList.toggle("active", b.dataset.id===id));
  }
  function clearScenario(){
    scenario = null;
    document.querySelectorAll("button.scn").forEach(b=>b.classList.remove("active"));
  }
  function applyScenario(){
    const keys = scenario.keys;
    let now = (performance.now()-scenario.start)/1000;
    const end = keys[keys.length-1].t;
    if(now>=end) now=end;
    let i=0; while(i<keys.length-1 && now>=keys[i+1].t) i++;
    const a=keys[i], b=keys[Math.min(i+1,keys.length-1)];
    const span=(b.t-a.t)||1, f=clamp((now-a.t)/span,0,1);
    inputs.confidence = lerp(a.c,b.c,f);
    inputs.steering   = lerp(a.s,b.s,f);
    inputs.longitudinal = lerp(a.l,b.l,f);
    inputs.engaged    = (now>=b.t)? b.e : a.e;
    syncSlidersFromInputs();
  }

  // ---------- controls wiring ----------
  const sConf=document.getElementById("sConf"), sSteer=document.getElementById("sSteer"), sLong=document.getElementById("sLong");
  const vConf=document.getElementById("vConf"), vSteer=document.getElementById("vSteer"), vLong=document.getElementById("vLong");
  const engageBtn=document.getElementById("engageBtn"), controlsEl=document.getElementById("controls");

  function syncSlidersFromInputs(){
    sConf.value = Math.round(inputs.confidence*100);
    sSteer.value = Math.round(inputs.steering*100);
    sLong.value = Math.round(inputs.longitudinal*100);
    refreshReadouts();
    setEngageBtn();
  }
  function refreshReadouts(){
    vConf.textContent = Math.round(inputs.confidence*100)+"%";
    vSteer.textContent = (inputs.steering>0?"+":"")+Math.round(inputs.steering*100);
    vLong.textContent = (inputs.longitudinal>0?"+":"")+Math.round(inputs.longitudinal*100);
  }
  function setEngageBtn(){
    engageBtn.dataset.on = String(inputs.engaged);
    engageBtn.textContent = inputs.engaged ? "openpilot ENGAGED" : "openpilot DISENGAGED";
  }
  function onSlider(){
    clearScenario();
    inputs.confidence = (+sConf.value)/100;
    inputs.steering = (+sSteer.value)/100;
    inputs.longitudinal = (+sLong.value)/100;
    refreshReadouts();
  }
  [sConf,sSteer,sLong].forEach(s=>s.addEventListener("input", onSlider));
  engageBtn.addEventListener("click", ()=>{ clearScenario(); inputs.engaged=!inputs.engaged; setEngageBtn(); });

  // scenario buttons
  const scnWrap=document.getElementById("scenarios");
  SCN_KEYS.forEach(id=>{
    const b=document.createElement("button");
    b.className="scn"; b.dataset.id=id; b.textContent=SCENARIOS[id].name;
    b.addEventListener("click",()=>startScenario(id));
    scnWrap.appendChild(b);
  });

  window.addEventListener("keydown",(e)=>{
    if(e.key>="1" && e.key<="5"){ const id=SCN_KEYS[+e.key-1]; if(id) startScenario(id); }
    else if(e.key===" "){ e.preventDefault(); clearScenario(); inputs.engaged=!inputs.engaged; setEngageBtn(); }
    else if(e.key.toLowerCase()==="h"){ controlsEl.classList.toggle("hidden"); resize(); }
    else if(e.key.toLowerCase()==="l"){ showLegend=!showLegend; }
  });

  // ---------- canvas sizing ----------
  let sx=1, sy=1;
  function resize(){
    const dpr = Math.min(window.devicePixelRatio||1, 2.5);
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(2, Math.round(rect.width*dpr));
    canvas.height = Math.max(1, Math.round(rect.height*dpr));
    sx = canvas.width / W; sy = canvas.height / H;
  }
  window.addEventListener("resize", resize);
  new ResizeObserver(resize).observe(document.getElementById("stage"));

  // ---------- helpers ----------
  function roundRect(x,y,w,h,r){
    ctx.beginPath();
    ctx.moveTo(x+r,y);
    ctx.arcTo(x+w,y,x+w,y+h,r);
    ctx.arcTo(x+w,y+h,x,y+h,r);
    ctx.arcTo(x,y+h,x,y,r);
    ctx.arcTo(x,y,x+w,y,r);
    ctx.closePath();
  }
  function bump(x,c,w){ const d=x-c; return Math.exp(-(d*d)/(2*w*w)); }
  function heartbeat(p){ // lub-dub, p in 0..1
    return Math.min(1, bump(p,0.0,0.05)+bump(p,1.0,0.05)+0.55*bump(p,0.17,0.045));
  }

  // ---------- scene ----------
  function drawScene(engaged){
    // sky / road bands (flat)
    ctx.fillStyle = rgb(C.bg); ctx.fillRect(0,0,W,H);
    const horizon = H*0.40;
    ctx.fillStyle = "#0e1316"; ctx.fillRect(0,horizon,W,H-horizon);

    // road trapezoid
    const vpx = W*0.5, vpy = horizon+8;
    const roadBL = W*0.16, roadBR = W*0.84, roadTL = W*0.46, roadTR = W*0.54;
    ctx.fillStyle = "#15191c";
    ctx.beginPath();
    ctx.moveTo(roadBL,H); ctx.lineTo(roadTL,vpy); ctx.lineTo(roadTR,vpy); ctx.lineTo(roadBR,H);
    ctx.closePath(); ctx.fill();

    // lane lines (dashed, converging)
    ctx.strokeStyle = "rgba(225,232,235,0.55)";
    ctx.lineWidth = 6; ctx.setLineDash([34,30]);
    ctx.beginPath(); ctx.moveTo(roadBL+90,H); ctx.lineTo(lerp(roadTL,vpx,0.18),vpy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(roadBR-90,H); ctx.lineTo(lerp(roadTR,vpx,0.18),vpy); ctx.stroke();
    ctx.setLineDash([]);

    // openpilot-style driving path (bends slightly with steering)
    const bend = inputs.steering * 120; // px lateral push near horizon
    const pBL=W*0.40, pBR=W*0.60, pTL=vpx-26+bend, pTR=vpx+26+bend;
    const g = ctx.createLinearGradient(0,H,0,vpy);
    const pc = engaged ? C.green : C.grey;
    g.addColorStop(0, rgb(pc,0.42));
    g.addColorStop(1, rgb(pc,0.02));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(pBL,H);
    ctx.quadraticCurveTo(W*0.42+bend*0.4, H*0.72, pTL, vpy+4);
    ctx.lineTo(pTR, vpy+4);
    ctx.quadraticCurveTo(W*0.58+bend*0.4, H*0.72, pBR, H);
    ctx.closePath(); ctx.fill();

    // lead-car chevron
    const lx=vpx+bend*0.7, ly=horizon+150;
    ctx.fillStyle = engaged ? rgb(C.green,0.95) : rgb(C.grey,0.9);
    ctx.beginPath(); ctx.moveTo(lx,ly-26); ctx.lineTo(lx+34,ly+22); ctx.lineTo(lx-34,ly+22); ctx.closePath(); ctx.fill();

    drawHud(engaged);
    drawEngagementBorder(engaged);
  }

  function drawHud(engaged){
    // set-speed pill (top-left)
    ctx.globalAlpha = engaged?1:0.55;
    roundRect(70,60,150,150,24); ctx.fillStyle="rgba(0,0,0,0.45)"; ctx.fill();
    ctx.fillStyle="#9aa3a8"; ctx.font="600 26px sans-serif"; ctx.textAlign="center";
    ctx.fillText("SET", 145, 110);
    ctx.fillStyle="#fff"; ctx.font="700 70px sans-serif"; ctx.fillText("65", 145, 180);
    // current speed (top-center)
    ctx.fillStyle="#fff"; ctx.font="700 150px sans-serif"; ctx.textAlign="center";
    ctx.fillText("64", W/2, 170);
    ctx.fillStyle="#9aa3a8"; ctx.font="600 30px sans-serif";
    ctx.fillText("mph", W/2, 215);
    ctx.globalAlpha=1; ctx.textAlign="left";
  }

  function drawEngagementBorder(engaged){
    const inset=26, t=18;
    ctx.lineWidth=t;
    ctx.strokeStyle = engaged ? rgb(C.green,0.95) : rgb(C.grey,0.85);
    roundRect(inset,inset,W-inset*2,H-inset*2,30); ctx.stroke();
  }

  // ---------- dial ----------
  function drawDial(engaged, beat, dist){
    const {cx,cy,R}=dial;
    ctx.save(); ctx.translate(cx,cy);

    // base disc
    ctx.beginPath(); ctx.arc(0,0,R+22,0,7); ctx.fillStyle="rgba(0,0,0,0.45)"; ctx.fill();

    if(!engaged){
      // muted, no ball
      drawZone(R, rgb(C.grey,0.10), rgb(C.grey,0.07), "#141719", rgb(C.grey,0.5));
      ctx.fillStyle=rgb(C.grey,0.5); ctx.textAlign="center"; ctx.font="600 26px sans-serif";
      ctx.fillText("STANDBY", 0, 8);
      ctx.restore(); drawDialCaption(false); return;
    }

    drawZone(R, rgb(C.cyan,0.13), rgb(C.yellow,0.12), "#1A0B0B", "rgba(255,255,255,0.16)");

    // directional micro-labels + legend
    if(showLegend) drawDialGuides(R);

    // center home mark
    ctx.strokeStyle="rgba(255,255,255,0.22)"; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(-9,0); ctx.lineTo(9,0); ctx.moveTo(0,-9); ctx.lineTo(0,9); ctx.stroke();

    // ----- ball -----
    const col = colorAt(dist/R);
    const bx=ball.x, by=ball.y;
    const glowR = dial.ballR*(2.0 + beat*1.7);
    const gg = ctx.createRadialGradient(bx,by,dial.ballR*0.3, bx,by,glowR);
    gg.addColorStop(0, rgb(col,0.55));
    gg.addColorStop(1, rgb(col,0));
    ctx.fillStyle=gg; ctx.beginPath(); ctx.arc(bx,by,glowR,0,7); ctx.fill();

    ctx.beginPath(); ctx.arc(bx,by,dial.ballR,0,7);
    ctx.fillStyle=rgb(col,1); ctx.fill();
    // liquid highlight
    ctx.beginPath(); ctx.arc(bx-dial.ballR*0.3, by-dial.ballR*0.35, dial.ballR*0.55,0,7);
    ctx.fillStyle="rgba(255,255,255,0.18)"; ctx.fill();

    // critical: rim flash + label (placed to the RIGHT of the dial so it never
    // clips against the screen's bottom edge)
    if(dist >= R - dial.ballR*0.6){
      const f = 0.45+0.55*Math.abs(Math.sin(critPhase*Math.PI*2));
      ctx.lineWidth=10; ctx.strokeStyle=rgb(C.red,f);
      ctx.beginPath(); ctx.arc(0,0,R-2,0,7); ctx.stroke();
      const lx=R+38, ly=44;
      ctx.textAlign="left"; ctx.font="700 30px sans-serif";
      const tw=ctx.measureText("TAKE CONTROL").width;
      roundRect(lx-16, ly-32, tw+32, 50, 11);
      ctx.fillStyle=rgb(C.red, 0.16+0.16*f); ctx.fill();
      ctx.strokeStyle=rgb(C.red, 0.55+0.45*f); ctx.lineWidth=2; ctx.stroke();
      ctx.fillStyle=rgb(C.red, 0.92+0.08*f);
      ctx.fillText("TAKE CONTROL", lx, ly+2);
    }

    ctx.restore();
    drawDialCaption(true);
  }

  function drawZone(R, cyanFill, yellowFill, redDark, ringStroke){
    // outer red zone (dark fill)
    ctx.beginPath(); ctx.arc(0,0,R,0,7); ctx.fillStyle=redDark; ctx.fill();
    // yellow annulus
    ctx.beginPath(); ctx.arc(0,0,R*0.82,0,7); ctx.fillStyle="#121518"; ctx.fill();
    ctx.beginPath(); ctx.arc(0,0,R*0.82,0,7); ctx.fillStyle=yellowFill; ctx.fill();
    // cyan inner
    ctx.beginPath(); ctx.arc(0,0,R*0.50,0,7); ctx.fillStyle="#0f1316"; ctx.fill();
    ctx.beginPath(); ctx.arc(0,0,R*0.50,0,7); ctx.fillStyle=cyanFill; ctx.fill();
    // dividers
    ctx.strokeStyle="rgba(255,255,255,0.07)"; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(0,0,R*0.50,0,7); ctx.stroke();
    ctx.beginPath(); ctx.arc(0,0,R*0.82,0,7); ctx.stroke();
    // outer ring
    ctx.strokeStyle=ringStroke; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(0,0,R,0,7); ctx.stroke();
  }

  function drawDialGuides(R){
    ctx.font="600 17px sans-serif"; ctx.textAlign="center"; ctx.fillStyle="rgba(255,255,255,0.34)";
    ctx.fillText("▲ BRAKE", 0, -R+26);
    ctx.fillText("▼ ACCEL", 0, R-16);
    ctx.save(); ctx.translate(-R+30,0); ctx.fillText("◄", 0,6); ctx.restore();
    ctx.save(); ctx.translate(R-30,0); ctx.fillText("►", 0,6); ctx.restore();
  }

  function drawDialCaption(engaged){
    // tiny 3-class legend to the upper-right of the dial
    if(!showLegend) return;
    const x = dial.cx + dial.R + 40, y = dial.cy - dial.R + 6;
    const rows = [
      [C.cyan,  "Reliable",  "disengage < 1× / 10 min"],
      [C.yellow,"Uncertain", "disengage every few min"],
      [C.red,   "Failing",   "disengage within seconds"],
    ];
    ctx.textAlign="left";
    rows.forEach((r,i)=>{
      const yy=y+i*46;
      ctx.beginPath(); ctx.arc(x+9,yy+10,9,0,7); ctx.fillStyle=rgb(engaged?r[0]:C.grey, engaged?0.95:0.5); ctx.fill();
      ctx.fillStyle="rgba(255,255,255,0.82)"; ctx.font="600 22px sans-serif"; ctx.fillText(r[1], x+30, yy+12);
      ctx.fillStyle="rgba(255,255,255,0.42)"; ctx.font="400 17px sans-serif"; ctx.fillText(r[2], x+30, yy+34);
    });
  }

  // ---------- main loop ----------
  let lastT = performance.now();
  function frame(now){
    let dt = (now-lastT)/1000; lastT=now;
    dt = clamp(dt, 0, 0.033);

    if(scenario) applyScenario();

    // ---- compute ball target (relative to dial center) ----
    const R = dial.R, k = 0.92;
    const unc = 1 - inputs.confidence;
    driftAngle += dt*0.7;
    let tx = inputs.steering * R * k;
    let ty = -inputs.longitudinal * R * k; // +long => up (negative y)
    // restlessness when uncertain (wander outward, stronger the lower the confidence)
    const driftMag = unc*unc * 0.62 * R;
    tx += Math.sin(driftAngle*1.0+0.5)*driftMag*0.7 + (Math.random()-0.5)*unc*8;
    ty += Math.cos(driftAngle*1.27)*driftMag*0.7 + (Math.random()-0.5)*unc*8;
    // clamp to dial so the ball can touch but not exit the rim
    const m=Math.hypot(tx,ty), max=R-dial.ballR*0.4;
    if(m>max){ tx*=max/m; ty*=max/m; }

    // ---- spring/slosh integration ----
    const stiff=130, damp=13;
    ball.vx += (stiff*(tx-ball.x) - damp*ball.vx)*dt;
    ball.vy += (stiff*(ty-ball.y) - damp*ball.vy)*dt;
    ball.x += ball.vx*dt; ball.y += ball.vy*dt;

    const dist = Math.hypot(ball.x,ball.y);
    const risk = clamp(dist/R,0,1);

    // ---- heartbeat: slow when safe, fast near red ----
    const period = lerp(2.0, 0.5, risk);
    pulsePhase += dt/period; if(pulsePhase>1) pulsePhase-=1;
    const beat = inputs.engaged ? heartbeat(pulsePhase) : 0;
    critPhase += dt/0.35; if(critPhase>1) critPhase-=1;

    // ---- render ----
    ctx.setTransform(sx,0,0,sy,0,0);
    ctx.clearRect(0,0,W,H);
    drawScene(inputs.engaged);
    drawDial(inputs.engaged, beat, dist);

    requestAnimationFrame(frame);
  }

  // ---------- boot ----------
  resize();
  syncSlidersFromInputs();
  requestAnimationFrame(frame);
})();
