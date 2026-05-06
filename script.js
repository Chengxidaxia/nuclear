import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// ========== DOM 元素 ==========
const container = document.getElementById('canvas-container');
const statusLight = document.getElementById('status-light');
const statusText = document.getElementById('status-text');
const runTimeDisplay = document.getElementById('run-time');
const scoreDisplay = document.getElementById('score');
const powerDisplay = document.getElementById('power-display');
const alarmLight = document.getElementById('alarm-light');
const shakeOverlay = document.getElementById('shake-overlay');
const meltdownOverlay = document.getElementById('meltdown-overlay');
const tempValue = document.getElementById('temp-value');
const pressureValue = document.getElementById('pressure-value');
const fluxValue = document.getElementById('flux-value');
const powerGaugeValue = document.getElementById('power-gauge-value');
const rodSlider = document.getElementById('rod-slider');
const rodIndicator = document.getElementById('rod-indicator');
const coolantSlider = document.getElementById('coolant-slider');
const coolantIndicator = document.getElementById('coolant-indicator');
const scramBtn = document.getElementById('scram-btn');
const resetBtn = document.getElementById('reset-btn');
const meltdownResetBtn = document.getElementById('meltdown-reset-btn');

// SVG 圆环
const tempRing = document.getElementById('temp-ring');
const pressRing = document.getElementById('press-ring');
const fluxRing = document.getElementById('flux-ring');
const powerRing = document.getElementById('power-ring');

const RING_CIRCUMFERENCE = 2 * Math.PI * 42; // ≈ 263.89

// ========== 游戏状态 ==========
const state = {
    rodPos: 0, targetRodPos: 0,
    coolantSpeed: 0.3,
    flux: 0.0001, temp: 25, pressure: 0.1,
    power: 0, score: 0, runTime: 0,
    isRunning: false, scram: false, meltdown: false, gameOver: false,
    lastTime: performance.now()
};

// ========== Three.js 变量 ==========
let scene, camera, renderer, controls;
let reactorGroup, coreMesh, innerGlow;
let rods = [];
let particles, particleSpeeds;
let pointLight, ambientGlow;
let vesselMesh;
const PARTICLE_COUNT = 200;

// ========== 初始化场景（不变） ==========
function initScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0d14);
    scene.fog = new THREE.Fog(0x0a0d14, 15, 60);

    camera = new THREE.PerspectiveCamera(45, container.clientWidth/container.clientHeight, 0.5, 80);
    camera.position.set(5, 2, 8);
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);
    controls.enableDamping = true;
    controls.minDistance = 3; controls.maxDistance = 20;
    controls.autoRotate = true; controls.autoRotateSpeed = 0.5;
    controls.update();

    scene.add(new THREE.AmbientLight(0x223344, 2));
    const dirLight = new THREE.DirectionalLight(0xffeedd, 5);
    dirLight.position.set(10, 15, 5);
    dirLight.castShadow = true; dirLight.shadow.mapSize.set(1024, 1024);
    scene.add(dirLight);
    pointLight = new THREE.PointLight(0x3366aa, 0, 20);
    pointLight.position.set(0,0,0); scene.add(pointLight);
    ambientGlow = new THREE.PointLight(0x224466, 2, 10);
    ambientGlow.position.set(0,0,0); scene.add(ambientGlow);

    buildReactor();
    buildParticles();

    window.addEventListener('resize', () => {
        camera.aspect = container.clientWidth / container.clientHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(container.clientWidth, container.clientHeight);
    });
}

function buildReactor() {
    reactorGroup = new THREE.Group(); scene.add(reactorGroup);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(20,20), new THREE.MeshStandardMaterial({color:0x111820, roughness:0.9}));
    ground.rotation.x = -Math.PI/2; ground.position.y = -5; ground.receiveShadow = true; scene.add(ground);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.5,2.8,0.6,48), new THREE.MeshStandardMaterial({color:0x3a3a40, roughness:0.5, metalness:0.8}));
    base.position.y = -4.8; base.receiveShadow = base.castShadow = true; reactorGroup.add(base);

    const vesselGeo = new THREE.CylinderGeometry(1.4,1.5,7,48,1,true);
    const vesselMat = new THREE.MeshPhysicalMaterial({color:0xaaccdd, roughness:0.2, metalness:0.1, transparent:true, opacity:0.25, clearcoat:0.5, side:THREE.DoubleSide});
    vesselMesh = new THREE.Mesh(vesselGeo, vesselMat); vesselMesh.position.y = 0; reactorGroup.add(vesselMesh);

    const capGeo = new THREE.SphereGeometry(1.45,48,24,0,Math.PI*2,0,Math.PI/2);
    const capMat = new THREE.MeshStandardMaterial({color:0x8899aa, roughness:0.3, metalness:0.7, transparent:true, opacity:0.3});
    const topCap = new THREE.Mesh(capGeo, capMat); topCap.position.y=3.5; topCap.rotation.x=Math.PI; reactorGroup.add(topCap);
    reactorGroup.add(new THREE.Mesh(capGeo, capMat)).position.y=-3.5;

    coreMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.9,1.0,5.5,32), new THREE.MeshStandardMaterial({color:0x224488, emissive:0x112233, emissiveIntensity:0.3}));
    coreMesh.position.y=0; reactorGroup.add(coreMesh);
    innerGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.5,0.55,5,20), new THREE.MeshBasicMaterial({color:0x114466, transparent:true, opacity:0.5, depthWrite:false}));
    innerGlow.position.y=0; reactorGroup.add(innerGlow);

    for(let i=0;i<6;i++){
        const angle = (i/6)*Math.PI*2;
        const rodGroup = new THREE.Group();
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.2,0.2,6,16), new THREE.MeshStandardMaterial({color:0x333840, metalness:0.9, roughness:0.4}));
        rod.position.y=3; rod.castShadow=true; rodGroup.add(rod);
        rodGroup.position.set(Math.cos(angle)*0.8, 3, Math.sin(angle)*0.8);
        rodGroup.userData = { minY:-2.5, maxY:4.5 };
        reactorGroup.add(rodGroup); rods.push(rodGroup);
    }
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.3,0.3,2,12), new THREE.MeshStandardMaterial({color:0x667788, metalness:0.9}));
    pipe.rotation.z=Math.PI/2; pipe.position.set(2.2,-2,0); reactorGroup.add(pipe);
}

function buildParticles() {
    const pos = new Float32Array(PARTICLE_COUNT*3);
    particleSpeeds = new Float32Array(PARTICLE_COUNT*3);
    for(let i=0;i<PARTICLE_COUNT;i++) resetParticle(i, pos, true);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos,3));
    const mat = new THREE.PointsMaterial({color:0x88bbff, size:0.06, blending:THREE.AdditiveBlending, depthWrite:false, transparent:true, opacity:0.7});
    particles = new THREE.Points(geo, mat); reactorGroup.add(particles);
}

function resetParticle(i, arr, init=false) {
    const angle = Math.random()*Math.PI*2, r = Math.sqrt(Math.random())*0.9, h = (Math.random()-0.5)*5.5;
    arr[i*3]=Math.cos(angle)*r; arr[i*3+1]=h; arr[i*3+2]=Math.sin(angle)*r;
    if(init){ particleSpeeds[i*3]=(Math.random()-0.5)*0.04; particleSpeeds[i*3+1]=(Math.random()-0.5)*0.05; particleSpeeds[i*3+2]=(Math.random()-0.5)*0.04; }
}

// ========== 物理（修复启动逻辑） ==========
function updatePhysics(dt) {
    if(state.meltdown || state.gameOver) return;
    const speed = state.scram ? 4.0 : 1.8;
    if(Math.abs(state.targetRodPos-state.rodPos)>0.001){
        state.rodPos += (state.targetRodPos>state.rodPos?1:-1)*speed*dt;
        state.rodPos = Math.max(0,Math.min(1,state.rodPos));
    }
    if(state.scram && state.rodPos<0.01){ state.scram=false; state.isRunning=false; }

    const crit = 0.52;
    if(!state.isRunning && state.flux<0.001 && state.temp<30){
        let react = (state.rodPos-crit)*2.2 - (state.temp-280)*0.0008 + state.coolantSpeed*0.08;
        if(react>0 && state.rodPos>crit){ state.flux=0.002; state.isRunning=true; }
        else return;
    }
    let react = (state.rodPos-crit)*2.2 - (state.temp-280)*0.0008 + state.coolantSpeed*0.08;
    react = Math.max(-1.5, Math.min(2.0, react));
    const targetFlux = react>0 ? Math.min(1, state.flux*Math.exp(react*3*dt)) : Math.max(0.0001, state.flux*Math.exp(react*2.5*dt));
    state.flux += (targetFlux-state.flux)*Math.min(1,dt/0.3);
    state.flux = Math.max(0.0001, Math.min(1,state.flux));
    state.power = state.flux*1200;
    const heat = state.power*0.65, cool = state.coolantSpeed*550*(state.temp-25)/500, loss=(state.temp-25)*0.08;
    state.temp += (heat-cool-loss)*dt*0.15; state.temp = Math.max(20, state.temp);
    state.pressure = 0.1 + (state.temp/100)*0.7 + Math.max(0,(state.temp-400)/100)*1.2;
    if(state.temp>=1200) meltdown();
    if(state.temp>=1100 && !state.scram && state.rodPos>0.05) scram(true);
}

function scram(auto=false){ state.scram=true; state.targetRodPos=0; if(!auto)state.score+=Math.floor(state.power*0.5); }
function meltdown(){
    state.meltdown=true; state.gameOver=true; state.isRunning=false;
    meltdownOverlay.classList.add('active');
    coreMesh.material.emissive.set(0xffffff); coreMesh.material.emissiveIntensity=4;
    pointLight.color.set(0xffffff); pointLight.intensity=30;
}
function reset(){
    state.rodPos=state.targetRodPos=0; state.coolantSpeed=0.3; state.flux=0.0001; state.temp=25; state.pressure=0.1; state.power=0;
    state.score=state.runTime=0; state.isRunning=state.scram=state.meltdown=state.gameOver=false;
    rodSlider.value=0; coolantSlider.value=30;
    meltdownOverlay.classList.remove('active');
    coreMesh.material.emissive.set(0x112233); coreMesh.material.emissiveIntensity=0.3;
    pointLight.color.set(0x3366aa); pointLight.intensity=0;
}

// ========== UI 更新（适配新仪表） ==========
function setRingOffset(ring, percent) {
    ring.style.strokeDashoffset = RING_CIRCUMFERENCE * (1 - percent);
}
function updateUI(dt) {
    if(state.isRunning && !state.meltdown){ state.runTime+=dt; state.score+=state.power*dt*0.1; }
    const t=Math.floor(state.runTime);
    runTimeDisplay.textContent = `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;
    scoreDisplay.textContent = Math.floor(state.score);
    powerDisplay.textContent = Math.floor(state.power);

    // 圆形仪表
    const tempPercent = Math.min(1, state.temp/1200);
    setRingOffset(tempRing, tempPercent);
    tempValue.textContent = `${Math.floor(state.temp)}°C`;
    if(state.temp>1000) tempRing.style.stroke = '#ff3333';
    else if(state.temp>700) tempRing.style.stroke = '#ffaa00';
    else tempRing.style.stroke = 'var(--accent)';

    const pressPercent = Math.min(1, state.pressure/20);
    setRingOffset(pressRing, pressPercent);
    pressureValue.textContent = `${state.pressure.toFixed(1)} MPa`;

    const fluxPercent = state.flux;
    setRingOffset(fluxRing, fluxPercent);
    fluxValue.textContent = `${(state.flux*100).toFixed(1)}%`;

    const powerPercent = Math.min(1, state.power/1200);
    setRingOffset(powerRing, powerPercent);
    powerGaugeValue.textContent = `${Math.floor(state.power)} MW`;

    rodIndicator.textContent = `${Math.floor(state.targetRodPos*100)}%`;
    coolantIndicator.textContent = `${Math.floor(state.coolantSpeed*100)}%`;

    statusLight.className = 'alert-indicator';
    if(state.meltdown){ statusLight.classList.add('danger'); statusText.textContent='堆芯熔毁!'; }
    else if(state.scram){ statusLight.classList.add('warning'); statusText.textContent='紧急停堆'; }
    else if(state.temp>=1000){ statusLight.classList.add('danger'); statusText.textContent='极度危险'; }
    else if(state.temp>=800){ statusLight.classList.add('warning'); statusText.textContent='警告'; }
    else if(state.isRunning){ statusLight.classList.add('safe'); statusText.textContent='运行中'; }
    else { statusLight.classList.add('offline'); statusText.textContent='停堆中'; }

    alarmLight.classList.toggle('active', state.temp>=900 && !state.meltdown);
    shakeOverlay.classList.toggle('shaking', state.temp>=1000 && !state.meltdown);
}

function updateVisuals(){
    rods.forEach(r=>{ r.position.y = r.userData.minY + state.rodPos*(r.userData.maxY-r.userData.minY); });
    let col = new THREE.Color(0x114466);
    if(state.meltdown) col.set(0xffffff);
    else if(state.temp>800) col.lerpColors(new THREE.Color(0xff6600), new THREE.Color(0xff2200), (state.temp-800)/300);
    else if(state.temp>400) col.lerpColors(new THREE.Color(0x3388cc), new THREE.Color(0xff6600), (state.temp-400)/400);
    coreMesh.material.color.copy(col); coreMesh.material.emissive.copy(col).multiplyScalar(0.5);
    pointLight.color.copy(col); pointLight.intensity = state.flux*15;
}

function updateParticles(dt){
    const pos = particles.geometry.attributes.position.array;
    for(let i=0; i<PARTICLE_COUNT; i++){
        if(i < Math.floor(PARTICLE_COUNT*(0.05+state.flux*0.95))){
            pos[i*3] += particleSpeeds[i*3]*(0.5+state.flux*2.5);
            pos[i*3+1] += particleSpeeds[i*3+1]*(0.5+state.flux*2.5);
            pos[i*3+2] += particleSpeeds[i*3+2]*(0.5+state.flux*2.5);
            if(Math.sqrt(pos[i*3]**2+pos[i*3+2]**2)>0.95 || Math.abs(pos[i*3+1])>2.8) resetParticle(i, pos);
        } else pos[i*3+1] = -10;
    }
    particles.geometry.attributes.position.needsUpdate = true;
}

function loop(now){
    requestAnimationFrame(loop);
    const dt = Math.min(0.2, (now-state.lastTime)/1000);
    state.lastTime = now;
    if(dt>0){ updatePhysics(dt); updateUI(dt); updateVisuals(); updateParticles(dt); }
    controls.update(); renderer.render(scene, camera);
}

// 事件
rodSlider.addEventListener('input', ()=>{ if(!state.gameOver){ state.targetRodPos=+rodSlider.value/100; state.scram=false; } });
coolantSlider.addEventListener('input', ()=>{ if(!state.gameOver) state.coolantSpeed=+coolantSlider.value/100; });
scramBtn.addEventListener('click', ()=>{ if(!state.gameOver){ scram(); rodSlider.value=0; } });
resetBtn.addEventListener('click', reset);
meltdownResetBtn.addEventListener('click', reset);
window.addEventListener('keydown', e => {
    if(e.key==='ArrowUp'){ e.preventDefault(); if(!state.gameOver){ state.targetRodPos=Math.min(1,state.targetRodPos+0.05); rodSlider.value=Math.floor(state.targetRodPos*100); } }
    if(e.key==='ArrowDown'){ e.preventDefault(); if(!state.gameOver){ state.targetRodPos=Math.max(0,state.targetRodPos-0.05); rodSlider.value=Math.floor(state.targetRodPos*100); } }
    if(e.key==='ArrowRight'){ e.preventDefault(); if(!state.gameOver){ state.coolantSpeed=Math.min(1,state.coolantSpeed+0.05); coolantSlider.value=Math.floor(state.coolantSpeed*100); } }
    if(e.key==='ArrowLeft'){ e.preventDefault(); if(!state.gameOver){ state.coolantSpeed=Math.max(0.1,state.coolantSpeed-0.05); coolantSlider.value=Math.floor(state.coolantSpeed*100); } }
    if(e.key===' '){ e.preventDefault(); if(!state.gameOver){ scram(); rodSlider.value=0; } }
    if(e.key==='t'||e.key==='T'){ e.preventDefault(); if(vesselMesh) vesselMesh.material.opacity = vesselMesh.material.opacity>0.3?0.08:0.45; }
    if(e.key==='r'||e.key==='R'){ if(state.gameOver||state.meltdown){ e.preventDefault(); reset(); } else { controls.target.set(0,0,0); camera.position.set(5,2,8); controls.update(); } }
});

initScene();
requestAnimationFrame(loop);