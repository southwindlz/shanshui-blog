// Motion lives on the homepage painting only. Coordinates follow the shared scroll.
(() => {
  const canvas = document.querySelector('#particles');
  const ctx = canvas.getContext('2d');
  const toggle = document.querySelector('#motion-toggle');
  const label = document.querySelector('#effect-name');
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'shanshui.motion.v1';
  const names = {snow:'细雪', peach:'桃花', maple:'枫叶', rain:'湖上细雨', firefly:'流萤'};
  const tau = Math.PI * 2;
  const range = (a,b) => a + Math.random() * (b-a);
  const clamp = n => Math.max(0, Math.min(n,1));
  const {sin, cos, abs, PI} = Math;
  let w = 0, h = 0, scale = 1, effect, items = [], text;
  let onscreen = true, enabled = true, elapsed = 0, last = 0, frame = 0;

  // Small ink washes and veins are drawn once, then turned in the wind.
  function stamp(draw) {
    const img = document.createElement('canvas');
    img.width = img.height = 48;
    const brush = img.getContext('2d');
    brush.translate(24,24);
    draw(brush);
    return img;
  }
  function glow(brush, stops) {
    const color = brush.createRadialGradient(0,0,0,0,0,24);
    stops.forEach(([at, tint]) => color.addColorStop(at,tint));
    brush.fillStyle = color;
    brush.fillRect(-24,-24,48,48);
  }
  const glowBug = stamp(b => glow(b, [[0,'#ffffe0'],[.16,'#fffdb3'],[.25,'#e5fc83ac'],[.48,'#c8e96a43'],[1,'#ecf88c00']]));
  const flake = stamp(b => {
    glow(b, [[0,'white'],[.49,'#fffffffa'],[.61,'#f7fefff2'],[.76,'#7292ac79'],[1,'#7696b000']]);
    b.strokeStyle='#fff'; b.lineWidth=1.8;
    for (let i=0; i<6; i++) {
      b.rotate(PI/3);
      b.beginPath(); b.moveTo(0,0); b.lineTo(0,21);
      b.moveTo(-4,16); b.lineTo(0,12); b.lineTo(4,16); b.stroke();
    }
  });
  const petal = 'M-3 20C-23 8-19-21-2-19L1-14Q7-23 13-13C22-1 9 15-3 20Z';
  const leaf = 'M0-22L4-12L7-15L5-4L16-15L14-7L21-8L11 3L20 2L16 7L21 9L7 11L9 15L0 10L-9 16L-8 11L-21 9L-16 6L-19 1L-8 3L-19-9L-12-7L-15-15L-4-6L-6-15L-3-12Z';
  function foliage(shape, colors, veins) {
    return colors.map(([a,b]) => stamp(brush => {
      const wash = brush.createLinearGradient(-16,-12,12,15);
      wash.addColorStop(0,a); wash.addColorStop(1,b);
      brush.fillStyle = wash;
      brush.fill(new Path2D(shape));
      brush.strokeStyle = b; brush.lineWidth = 1.1;
      brush.stroke(new Path2D(shape));
      brush.strokeStyle = shape===leaf ? '#923b25c9' : '#fff6edb5';
      brush.stroke(new Path2D(veins));
    }));
  }
  const sprites = {
    snow:[flake],
    peach:foliage(petal, [['#fff0ec','#e4888b'],['#ffdcdc','#ca5a6d'],['#fff7ef','#f2a19f']], 'M-3 19Q-8 6-5-8M-3 19Q5 8 7-4'),
    maple:foliage(leaf, [['#ef8539','#ae3526'],['#f1b653','#cc552d'],['#d55126','#90271c']], 'M-4 22Q1 14 0 8L0-17M0 8L-12-8M0 8L12-8M0 8L14 6M0 8L-14 6')
  };

  function seed(i, count) {
    const depth = range(.25,1);
    const snow = effect === 'snow';
    const left = i % 3 !== 0;
    const images = sprites[effect];
    return {depth, left, spin:range(0,tau), angle:range(0,tau), rate:range(.65,1.32),
      progress:(i+Math.random())/count,
      startY:snow ? 0 : left ? range(.13,.36) : range(.26,.51),
      startX:snow ? range(-.07,1) : effect==='firefly' ? (left ? range(.076,.30) : range(.69,.925)) :
        (left ? range(.018,.227) : range(.75,1.03)),
      drift:snow ? range(.04,.125) : (left?1:-1)*range(.075,.28),
      size:scale*(snow ? 1.7+4.6*depth : (effect==='peach'?5:7)+depth*(effect==='peach'?9:13)),
      image:images?.[i % images.length]};
  }
  function populate() {
    const area = w*h;
    if (effect==='rain') {
      const drops=Math.min(225,Math.max(48,Math.round(area/4300)));
      const impacts=Math.max(5,Math.round(w/140));
      items=Array.from({length:drops},(_,i)=>{
        const depth=range(.2,1);
        const hit=i<impacts;
        const fallTime=h/(scale*(hit ? 181 : 120+115*depth));
        const period=fallTime+(hit ? rippleLife : 0);
        // Stagger water contacts. Each ring grows from the position of its own drop.
        const age=period*(hit ? (i+range(.32,.68))/impacts : Math.random());
        const drop={depth,hit,fallTime,period,age};
        placeDrop(drop);
        return drop;
      });
      return;
    }
    const count = effect==='snow' ? Math.min(185,Math.max(42, Math.round(area/4650))) :
      Math.min(52, Math.max(14,Math.round(Math.sqrt(area)/(effect==='maple'?30:23))));
    items = Array.from({length:count}, (_,i) => seed(i,count));
  }

  // Keep the inscription and the fixed landmarks legible, including in narrow layouts.
  function visibility(x,y) {
    const dx = Math.max(text.left-x, x-text.right);
    const dy = Math.max(text.top-y, y-text.bottom);
    let alpha = clamp((Math.max(dx,dy)-7)/34);
    const u = x/w, v = y/h;
    if (v>.48) {
      for (const [cx,cy,rx,ry] of landmarks) {
        const d = ((u-cx)/rx)**2 + ((v-cy)/ry)**2;
        if (d<2) alpha *= clamp(d-.54);
      }
    }
    return alpha;
  }
  const landmarks = [[.154,.657,.09,.14],[.329,.71,.033,.085],[.567,.79,.056,.071]];
  function fall(p,dt,t,breeze) {
    const snow = effect==='snow';
    const speed = (snow ? 9+19*p.depth : 15+23*p.depth)*scale;
    const cycle = t*p.rate+p.spin;
    p.progress += speed*dt/(h*(.965-p.startY))*(1+.17*cos(cycle*2));
    if (p.progress>=1) {
      p.progress -= 1;
      if (snow) p.startX=range(-.07,1);
    }
    const f=p.progress;
    const y=h*(p.startY+f*(.965-p.startY));
    const sway = snow ? 6+9*p.depth : 13+19*p.depth;
    const x=w*(p.startX+p.drift*f) + scale*(sway*sin(cycle)+breeze*p.depth);
    const alpha=visibility(x,y)*clamp(f*9)*clamp((1-f)*7);
    if (alpha<=0 || x< -p.size || x>w+p.size) return;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(p.angle + (snow ? .24*t : .65*cycle + .85*sin(cycle)));
    if (!snow) ctx.scale(.26+.74*abs(cos(cycle*1.3)),1);
    ctx.globalAlpha=alpha*(.44+.53*p.depth);
    ctx.drawImage(p.image,-p.size/2,-p.size/2,p.size,p.size);
    ctx.restore();
  }
  function firefly(p,t) {
    const phase=t*p.rate+p.spin;
    const x=w*p.startX+scale*(21*sin(.68*phase)+9*sin(1.31*phase));
    const y=h*(.44+.36*p.progress)+scale*(15*cos(.87*phase)+7*sin(phase*1.64));
    const pulse=(.5+.5*sin(phase*2.4))**1.8;
    const size=scale*(8+11*p.depth+5*pulse);
    ctx.globalAlpha = visibility(x,y)*(.12+.88*pulse);
    ctx.drawImage(glowBug,x-size/2,y-size/2,size,size);
  }
  const rippleLife=1.32;
  function placeDrop(p) {
    if (p.hit) {
      // Only open water, on either side of the boat and below the rocky banks.
      p.x=w*(Math.random()<.5 ? range(.253,.49) : range(.647,.888));
      p.y=h*range(p.x<w*.388 ? .835 : .78,.89);
    } else {
      p.x=w*range(-.12,1);
      p.y=h*range(.68,.96);
    }
  }

  function rain(p,dt,t) {
    p.age+=dt;
    if (p.age>=p.period) {
      p.age-=p.period;
      placeDrop(p);
    }
    const f=p.age/p.fallTime;
    if (f>=1) {
      const age=(p.age-p.fallTime)/rippleLife;
      const radius=scale*(12+9*p.depth)*Math.sqrt(age);
      ctx.globalAlpha=.65*(1-age*age)*clamp(age*12);
      ctx.lineWidth=Math.max(.86,.95*scale);
      for (const offset of [0,1.22*scale]) {
        ctx.strokeStyle=offset ? '#fffdf3' : '#417d7a';
        ctx.beginPath();
        ctx.ellipse(p.x,p.y+offset,radius,radius*.196,0,0,tau);
        ctx.stroke();
      }
      return;
    }
    const y=p.y*f;
    const slope=.19+.035*sin(t*.73)+.035*p.depth;
    const x=p.x+(p.y-y)*slope;
    const length=(4.2+7.6*p.depth)*scale;
    const fade=visibility(x,y)*clamp(f*6)*(p.hit ? 1 : clamp((1-f)*6));
    if (!fade || x<0 || x>w) return;
    // Mist takes a faint blue-grey stroke, wooded slopes catch a silver glint.
    const overTrees=y>h*.39 && (x<w*.285 || x>w*.744);
    ctx.strokeStyle=overTrees ? '#f8ffff' : '#648f99';
    ctx.lineWidth=(.58+.54*p.depth)*scale;
    ctx.globalAlpha=fade*(overTrees ? .31 : .17)*(.55+.68*p.depth);
    ctx.beginPath();
    ctx.moveTo(x+slope*length,y-length);
    ctx.lineTo(x,y);
    ctx.stroke();
  }

  function draw(now) {
    frame=requestAnimationFrame(draw);
    if (last && now-last<31) return;
    const dt = last ? Math.min((now-last)/1000,.08) : 0;
    last=now;
    elapsed+=dt;
    const breeze=9*sin(elapsed*.66)+12*sin(elapsed*.27);
    ctx.clearRect(0,0,w,h);
    for(let i=0;i<items.length;i++) {
      if(effect==='rain') rain(items[i],dt,elapsed);
      else if(effect==='firefly') firefly(items[i],elapsed);
      else fall(items[i],dt,elapsed,breeze);
    }
    ctx.globalAlpha=1;
  }

  function sync() {
    const {season,phase} = root.dataset;
    const next = season==='summer' ? (['dusk','night'].includes(phase)?'firefly':'rain') :
      ({spring:'peach', autumn:'maple', winter:'snow'})[season];
    if (next!==effect) {
      effect=next;
      canvas.dataset.effect=effect;
      elapsed=0;
      populate();
    }
    const on=enabled && !reduced.matches;
    toggle.disabled=reduced.matches;
    toggle.setAttribute('aria-pressed',String(on));
    label.textContent=reduced.matches?'系统已减少动态效果':on?names[effect]:'已关闭';
    cancelAnimationFrame(frame);
    last=0;
    if (!on) ctx.clearRect(0,0,w,h);
    else if (w && h && onscreen && !document.hidden) draw(performance.now());
  }
  function resize() {
    const bounds=canvas.getBoundingClientRect();
    const block=document.querySelector('.inscription').getBoundingClientRect();
    text={left:block.left-bounds.left, right:block.right-bounds.left+25, top:block.top-bounds.top, bottom:block.bottom-bounds.top};
    w=bounds.width; h=bounds.height;
    if(!w || !h) return;
    scale=Math.max(.77,Math.min(1.2,Math.sqrt(w/1250)));
    const dpr=Math.min(devicePixelRatio||1,2,Math.sqrt(2300000/(w*h)));
    canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr);
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    if (effect) populate();
    sync();
  }

  function read() { try { enabled=localStorage.getItem(key)!=='off'; } catch {} }
  read();
  toggle.onclick=()=>{
    enabled=!enabled;
    try { localStorage.setItem(key,enabled?'on':'off'); } catch {}
    sync();
  };
  window.addEventListener('storage',e=>{ if(!e.key || e.key===key) { read(); sync(); } });
  reduced.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['data-season','data-phase']});
  new IntersectionObserver(([entry])=>{onscreen=entry.isIntersecting;sync();}).observe(canvas);
  const dimensions=new ResizeObserver(resize);
  dimensions.observe(canvas);
  dimensions.observe(document.querySelector('.inscription'));
  resize();
})();
