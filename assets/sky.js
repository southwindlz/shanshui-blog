// On the home page only. The position is composed for the scroll; phase uses the real instant.
(() => {
  const find = id => document.getElementById(id);
  const sky = find('sky'), field = find('moon-field'), picker = find('moon-date');
  const disk = find('disk'), mist = find('mist'), lake = find('glimmer');
  const {cos, sin, PI, sqrt, floor, exp, abs, min, max} = Math;
  const clamp = v => max(0, min(1,v));
  const radians = degrees => (degrees % 360) * PI/180;
  const pad = n => String(n).padStart(2,'0');
  const dateKey = d => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());

  // Meeus, Astronomical Algorithms, ch. 48. Retain waxing/waning for the terminator.
  function lunar(date) {
    const t = (date.getTime()/86400000 - 10957.5)/36525;
    const D = radians(297.8501921 + t*(445267.1114034 - .0018819*t));
    const M = radians(357.5291092 + t*(35999.0502909 - .0001536*t));
    const N = radians(134.9633964 + t*(477198.8675055 + .0087414*t));
    const angle = D + radians(6.289*sin(N) - 2.100*sin(M) + 1.274*sin(2*D-N) +
        .658*sin(2*D) + .214*sin(2*N) + .110*sin(D));
    const fraction = (1-cos(angle))/2, waxing = sin(angle)>0;
    // Give each principal phase a similar angular window (about 11 degrees).
    const name = fraction < .01 ? '新月' : fraction > .99 ? '满月' :
      abs(fraction-.5)<.095 ? (waxing?'上弦月':'下弦月') :
      fraction < .5 ? (waxing?'蛾眉月':'残月') : (waxing?'盈凸月':'亏凸月');
    return {fraction,waxing,name};
  }

  // The same paper grain is used on every redraw so the moon never twinkles.
  let seed=7921;
  function random() {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/4294967296;
  }
  const values=Float32Array.from({length:65536},random);
  const at=(x,y)=>values[(x&255)+((y&255)<<8)];
  function noise(x,y) {
    const i=floor(x),j=floor(y);
    const a=x-i, b=y-j, u=a*a*(3-2*a), v=b*b*(3-2*b);
    return (1-v)*((1-u)*at(i,j)+u*at(i+1,j))+v*((1-u)*at(i,j+1)+u*at(i+1,j+1));
  }
  function texture(x,y) {
    return .5*noise(x,y)+.28*noise(2*x,2*y)+.14*noise(4*x,4*y)+.08*noise(8*x,8*y);
  }
  const palette = {
    dawn: {top:[218,85,51], base:[251,173,119], glow:'255 174 117', cloud:[255,239,219], alpha:.81},
    day:  {top:[237,160,78],base:[255,203,122],glow:'255 210 115', cloud:[255,247,228], alpha:.65},
    dusk: {top:[208,68,40], base:[255,148,73], glow:'255 139 69', cloud:[255,228,202], alpha:.87},
    night:{top:[255,251,221],base:[248,231,193],glow:'255 237 191',cloud:[123,146,161],alpha:.98}
  };

  // Make an irregular, feathered bank of vapour. Its thin upper wisps pass over the disk.
  const cloudAlpha = new Uint8ClampedArray(mist.width*mist.height);
  for(let j=0,idx=0; j<mist.height; j++) {
    for(let i=0; i<mist.width; i++,idx++) {
      const x=i/mist.width, y=j/mist.height;
      const n=texture(8*x,9*y);
      const k=texture(4*x,22*y);
      const v=y+.062*sin(5*x)+.088*(n-.5)+.06*(k-.5);
      const main=exp(-(((v-.747)/.113)**2));
      const veil=exp(-(((v-.53-.018*sin(12*x))/.031)**2));
      const strand=exp(-(((v-.394+.034*cos(x*7))/.032)**2));
      const edge=clamp(1-((x-.51)*2.04)**2);
      cloudAlpha[idx]=255*edge*clamp((n*.94+k*.55-.16)*(main+.66*veil+.42*strand));
    }
  }
  function paintMist(colors,rain) {
    const ctx=mist.getContext('2d'), data=ctx.createImageData(mist.width,mist.height);
    for(let i=0; i<cloudAlpha.length; i++) {
      const a=i*4;
      for(let c=0;c<3;c++) data.data[a+c]=colors.cloud[c];
      data.data[a+3]=cloudAlpha[i]*(rain?1.34:1);
    }
    ctx.putImageData(data,0,0);
  }
  function paintBody(colors,moon,rain) {
    const ctx=disk.getContext('2d'), data=ctx.createImageData(disk.width,disk.height);
    const r=disk.width/2;
    for(let j=0; j<disk.height; j++) {
      const y=(j+.5)/r-1, span=sqrt(1-y*y);
      for(let i=0; i<disk.width; i++) {
        const x=(i+.5)/r-1, a=4*(j*disk.width+i);
        const d=sqrt(x*x+y*y);
        if(d>1.02) continue;
        const n=texture(3.7*x+19,3.7*y+23)-.5;
        const grain=values[i+disk.width*j]-.5;
        const rim=clamp((.99-d+.026*n+.01*grain)*66);
        const wash=n*(moon?54:33)+grain*12;
        for(let c=0;c<3;c++){
          data.data[a+c]=colors.top[c]+(colors.base[c]-colors.top[c])*(y+1)/2+wash;
        }
        // Cross-sections of the terminator form an ellipse within the circular limb.
        const lit=moon ? clamp(((moon.waxing?x:-x) - (1-2*moon.fraction)*span)*r+.5) : 1;
        data.data[a+3]=255*rim*colors.alpha*(rain ? .66 : 1)*(lit*.95+.05);
      }
    }
    ctx.putImageData(data,0,0);
    disk.style.transform=moon?'rotate(-12deg)':'none';
    // On small screens the open panel covers the sky, so echo the current shape here.
    if(moon) {
      const sample=find('moon-sample'), small=sample.getContext('2d');
      small.clearRect(0,0,sample.width,sample.height);
      small.drawImage(disk,0,0,sample.width,sample.height);
    }
  }

  // Narrow horizontal brush marks, broken as if the light were catching ripples.
  const strokes=Array.from({length:78},()=>[random(),random(),random(),random()]);
  function paintLake(moon) {
    const ctx=lake.getContext('2d'), w=lake.width, h=lake.height;
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle=moon?'#fff8d9':'#fff5bf';
    for(const [u,v,size,opacity] of strokes) {
      const half=(.018+.096*size)*w;
      const cx=w*(.5+(u-.5)*(.35+.58*v));
      const y=h*v;
      ctx.globalAlpha=(.18+.58*opacity)*sin(v*PI)**.55;
      ctx.beginPath();
      ctx.ellipse(cx,y,half,.6+1.65*size,0,0,2*PI);
      ctx.fill();
    }
  }

  let state, chosen='', appearance='';
  // Date previews belong to this tab only.
  const url=new URL(location.href);
  const query=url.searchParams.get('moon');
  if(query && /^\d{4}-\d\d-\d\d$/.test(query)){
    picker.value=query;
    chosen=picker.value;
    url.searchParams.delete('moon');
    if(url.protocol.startsWith('http')) history.replaceState(history.state,'',url);
  }
  function render() {
    if(!state) return;
    const {phase,season,now,fixed}=state;
    const night=phase==='night';
    const rain=season==='summer' && (phase==='day'||phase==='dawn');
    const moon=night ? lunar(chosen ? new Date(chosen+'T21:00:00') : now) : null;
    field.hidden=!night;
    sky.dataset.body=moon?'moon':'sun';
    if(moon) {
      sky.dataset.illumination=moon.fraction.toFixed(5);
      sky.dataset.phaseName=moon.name;
      if(find('moon-name').textContent!==moon.name) find('moon-name').textContent=moon.name;
      find('moon-name').title='亮面约 '+Math.round(moon.fraction*100)+'%';
      find('moon-today').disabled=!chosen;
      if(document.activeElement!==picker) picker.value=chosen||dateKey(now);
    } else {
      delete sky.dataset.illumination;
      delete sky.dataset.phaseName;
    }
    const paletteKey=[phase,rain,moon?.waxing,moon?.fraction.toFixed(4)].join('/');
    if(paletteKey!==appearance) {
      const colors=palette[phase];
      paintMist(colors,rain);
      paintBody(colors,moon,rain);
      paintLake(moon);
      sky.style.setProperty('--shine',colors.glow);
      sky.style.setProperty('--radiance',moon ? .06+.94*sqrt(moon.fraction) : rain ? .49 : 1);
      appearance=paletteKey;
    }

    // A short painted arc in the clearing above the distant ridge. No geolocation.
    const hour=fixed ? {dawn:6.25,day:12,dusk:18,night:22.5}[phase] : now.getHours()+now.getMinutes()/60;
    const travel=clamp(night ? ((hour+5)%24)/10 : (hour-5)/14);
    const elevation=sin(PI*travel);
    const bounds=sky.getBoundingClientRect(), w=bounds.width, h=bounds.height;
    if(!w||!h) return;
    const compact=innerWidth<=580;
    const diameter=min(92,max(compact?26:34,w*(night ? .043 : .039)*(1.1-.16*elevation)),h*.152);
    const title=document.querySelector('.inscription').getBoundingClientRect();
    const stamp=document.querySelector('.seal').getBoundingClientRect();
    const gap=(max(title.right,stamp.right)-bounds.left+diameter*.52+max(12,w*.014))/w;
    const x=compact ? .592+.069*travel : max(gap,.698+.035*travel);
    // Leave room for the masthead and for the steepest part of the painted ridge.
    const header=document.querySelector('.header').getBoundingClientRect();
    const clearance=(header.bottom-bounds.top+diameter*.6+8)/h;
    const ridge=.434-max(0,x-.67)*1.56;
    const y=compact ? .39-.122*elevation :
      max(clearance,min(.374-.188*elevation,ridge-diameter/(2*h)-.015));
    sky.style.setProperty('--diameter',diameter+'px');
    sky.style.setProperty('--orbit-x',x*100+'%');
    sky.style.setProperty('--orbit-y',y*100+'%');
  }
  picker.addEventListener('change',()=>{chosen=picker.value;render();});
  picker.addEventListener('blur',render);
  find('moon-today').onclick=()=>{chosen='';render();};
  find('reset').addEventListener('click',()=>{chosen='';render();});
  document.addEventListener('landscapechange', e=>{state=e.detail;render();});
  const layout=new ResizeObserver(render);
  layout.observe(sky);
  layout.observe(document.querySelector('.inscription'));
  new IntersectionObserver(([entry])=>sky.toggleAttribute('data-still',!entry.isIntersecting)).observe(sky);
})();
