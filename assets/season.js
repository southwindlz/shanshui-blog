// Each visitor's clock drives the scroll. No location permission or remote service.
(() => {
  const seasons = {
    spring: ['春', '春水碧于天，画船听雨眠', '韦庄《菩萨蛮》'],
    summer: ['夏', '绿树村边合，青山郭外斜', '孟浩然《过故人庄》'],
    autumn: ['秋', '空山新雨后，天气晚来秋', '王维《山居秋暝》'],
    winter: ['冬', '晚来天欲雪，能饮一杯无', '白居易《问刘十九》']
  };
  const phases = {dawn:'清晨', day:'白昼', dusk:'黄昏', night:'夜晚'};
  const key = 'shanshui.landscape.v1';
  const root = document.documentElement;
  const find = s => document.querySelector(s);
  let prefs = {};
  function read() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
    prefs = {};
    if (Object.keys(seasons).includes(saved?.season)) prefs.season = saved.season;
    if (Object.keys(phases).includes(saved?.phase)) prefs.phase = saved.phase;
  }
  function pick(next) {
    prefs = next;
    try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
    apply();
  }
  function changeSeason(next) {
    const previous = root.dataset.season;
    if (previous === next) return;
    const canvas = find('.canvas');
    if (canvas && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Keep the old scene in place until the new watercolor has decoded.
      const layer = document.createElement('div');
      layer.className = 'previous';
      layer.dataset.paint = previous;
      canvas.querySelector('.previous')?.remove();
      layer.append(canvas.querySelector('.shutter').cloneNode(false));
      canvas.append(layer);
      const preload = new Image();
      preload.onload = preload.onerror = () => {
        layer.classList.add('fade');
        setTimeout(() => layer.remove(), 690);
      };
      preload.src = 'assets/img/'+next+'.webp';
    }
    root.dataset.season = next;
  }
  function apply() {
    const now = new Date(), h = now.getHours();
    const naturalSeason = Object.keys(seasons)[Math.floor(((now.getMonth() + 10) % 12) / 3)];
    const naturalPhase = h < 5 ? 'night' : h < 8 ? 'dawn' : h < 17 ? 'day' : h < 19 ? 'dusk' : 'night';
    const season = prefs.season || naturalSeason, phase = prefs.phase || naturalPhase;
    changeSeason(season);
    root.dataset.phase = phase;
    find('meta[name=theme-color]').content = {dawn:'#fcf6e9',day:'#faf8f1',dusk:'#fcf1e4',night:'#172937'}[phase];
    if (!find('#time-label')) return;
    find('#time-label').textContent = seasons[season][0] + ' · ' + phases[phase];
    const verse = find('#verse');
    if (verse) {
      verse.textContent = seasons[season][1];
      verse.title = seasons[season][2];
    }
    document.querySelectorAll('[data-season-key]').forEach(b => b.setAttribute('aria-pressed', b.dataset.seasonKey === season));
    document.querySelectorAll('[data-phase-key]').forEach(b => b.setAttribute('aria-pressed', b.dataset.phaseKey === phase));
    const tracking = (!prefs.season && !prefs.phase) ? '季节和时段跟随本地时间' :
      !prefs.phase ? '季节已固定，时段跟随本地时间' :
      !prefs.season ? '时段已固定，季节跟随本地时间' : '季节和时段已固定';
    find('#mode-line').textContent = tracking;
    find('#reset').disabled = !prefs.season && !prefs.phase;
    document.dispatchEvent(new CustomEvent('landscapechange', {
      detail: {now, season, phase, fixed: Boolean(prefs.phase)}
    }));
  }
  read();
  // A preview link changes this visit only. It never writes the viewer's preferences.
  const url = new URL(location.href);
  const scene = url.searchParams.get('scene');
  if (scene) {
    const [season, phase] = scene.split('-');
    if (Object.keys(seasons).includes(season) && Object.keys(phases).includes(phase)) {
      prefs = {season,phase};
      url.searchParams.delete('scene');
      if (url.protocol.startsWith('http')) history.replaceState(history.state, '', url);
    }
  }
  apply();
  window.addEventListener('DOMContentLoaded', () => {
    apply();
    document.querySelectorAll('[data-season-key]').forEach(b => b.onclick = () => pick({...prefs,season:b.dataset.seasonKey}));
    document.querySelectorAll('[data-phase-key]').forEach(b => b.onclick = () => pick({...prefs,phase:b.dataset.phaseKey}));
    document.querySelectorAll('[data-set]').forEach(b => b.onclick = () => {
      pick({...prefs,season:b.dataset.set});
      location.href = 'index.html';
    });
    find('#reset').onclick = () => pick({});
    setInterval(apply, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(); });
    window.addEventListener('storage', e => { if (e.key === key || !e.key) {read();apply();} });
    window.addEventListener('pageshow', e => { if (e.persisted) { read(); apply(); } });
  });
})();
