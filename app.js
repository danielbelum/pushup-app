// ---------- Storage ----------
const STORAGE_KEY = 'pushupApp.v1';

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) return JSON.parse(raw);
  return {
    maxReps: null,
    week: 1,
    day: 1,
    history: [],
    settings: { sensitivity: 1.2, restSeconds: 60 }
  };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

let state = loadState();

// ---------- Program generation ----------
const TOTAL_WEEKS = 6;
const DAYS_PER_WEEK = 3;
const SET_PERCENTAGES = [0.4, 0.5, 0.6, 0.5]; // last set is "max effort"

function weekMultiplier(week) {
  return 1 + (week - 1) * 0.1;
}

function isRetestDay(week, day) {
  return (week === 3 || week === 5) && day === 1;
}

function generateSets(maxReps, week) {
  const mult = weekMultiplier(week);
  const sets = SET_PERCENTAGES.map(p => Math.max(3, Math.round(maxReps * p * mult)));
  sets.push(null); // null target = max effort set
  return sets;
}

function advanceProgram() {
  state.day += 1;
  if (state.day > DAYS_PER_WEEK) {
    state.day = 1;
    state.week += 1;
    if (state.week > TOTAL_WEEKS) {
      state.week = TOTAL_WEEKS;
      state.day = DAYS_PER_WEEK;
    }
  }
  saveState();
}

// ---------- Rep counter (accelerometer peak/valley detection) ----------
class RepCounter {
  constructor({ onCount, sensitivity = 1.2, debounceMs = 500 }) {
    this.onCount = onCount;
    this.sensitivity = sensitivity;
    this.debounceMs = debounceMs;
    this.baseline = 9.8;
    this.state = 'idle';
    this.lastCountTime = 0;
    this.handler = this.handleMotion.bind(this);
  }

  start() {
    window.addEventListener('devicemotion', this.handler);
  }

  stop() {
    window.removeEventListener('devicemotion', this.handler);
  }

  handleMotion(e) {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x === null) return;
    const mag = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
    this.baseline += (mag - this.baseline) * 0.02;
    const filtered = mag - this.baseline;
    const threshold = this.sensitivity;
    const now = Date.now();

    if (this.state !== 'above' && filtered > threshold) {
      this.state = 'above';
    } else if (this.state === 'above' && filtered < -threshold) {
      this.state = 'below';
    } else if (this.state === 'below' && filtered > -threshold * 0.3) {
      if (now - this.lastCountTime > this.debounceMs) {
        this.lastCountTime = now;
        this.onCount();
      }
      this.state = 'idle';
    }
  }
}

async function requestMotionPermission() {
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    const result = await DeviceMotionEvent.requestPermission();
    return result === 'granted';
  }
  return true; // not iOS 13+, or already unrestricted
}

// ---------- View switching ----------
const views = ['home', 'maxtest', 'workout', 'history', 'settings'];

function showView(name) {
  views.forEach(v => {
    document.getElementById(`view-${v}`).classList.toggle('hidden', v !== name);
  });
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === name);
  });
}

document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.view === 'home') renderHome();
    if (btn.dataset.view === 'history') renderHistory();
    if (btn.dataset.view === 'settings') renderSettings();
    showView(btn.dataset.view);
  });
});

// ---------- Home ----------
function renderHome() {
  const el = document.getElementById('home-status');
  if (state.maxReps === null) {
    el.innerHTML = `<h2>Welcome</h2><p>Run a max test first to calibrate your program.</p>`;
    return;
  }
  const retest = isRetestDay(state.week, state.day);
  el.innerHTML = `
    <h2>Week ${state.week} / ${TOTAL_WEEKS} &middot; Day ${state.day} / ${DAYS_PER_WEEK}</h2>
    <p>Current max: ${state.maxReps} reps</p>
    ${retest ? '<p><strong>Today is a re-test day.</strong> Your first "set" will be a fresh max test to recalibrate.</p>' : ''}
  `;
}

document.getElementById('btn-start-maxtest').addEventListener('click', () => {
  startMaxTest(false);
});

document.getElementById('btn-start-workout').addEventListener('click', () => {
  if (state.maxReps === null) {
    startMaxTest(true);
    return;
  }
  if (isRetestDay(state.week, state.day) && !maxTestConsumedForRetest) {
    startMaxTest(true);
    return;
  }
  startWorkout();
});

// ---------- Max test ----------
let maxTestCounter = null;
let maxTestValue = 0;
let maxTestIsForRetest = false;
let maxTestConsumedForRetest = false;

function startMaxTest(forRetest) {
  maxTestIsForRetest = forRetest;
  maxTestValue = 0;
  document.getElementById('maxtest-count').textContent = '0';
  document.getElementById('maxtest-sensor-status').textContent = 'off';
  document.getElementById('maxtest-sensor-status').classList.remove('on');
  showView('maxtest');
}

document.getElementById('btn-maxtest-plus').addEventListener('click', () => {
  maxTestValue++;
  document.getElementById('maxtest-count').textContent = maxTestValue;
});

document.getElementById('btn-maxtest-minus').addEventListener('click', () => {
  maxTestValue = Math.max(0, maxTestValue - 1);
  document.getElementById('maxtest-count').textContent = maxTestValue;
});

document.getElementById('btn-maxtest-sensor').addEventListener('click', async () => {
  const granted = await requestMotionPermission();
  const statusEl = document.getElementById('maxtest-sensor-status');
  if (!granted) {
    statusEl.textContent = 'permission denied';
    return;
  }
  if (maxTestCounter) maxTestCounter.stop();
  maxTestCounter = new RepCounter({
    sensitivity: state.settings.sensitivity,
    onCount: () => {
      maxTestValue++;
      document.getElementById('maxtest-count').textContent = maxTestValue;
    }
  });
  maxTestCounter.start();
  statusEl.textContent = 'on';
  statusEl.classList.add('on');
});

document.getElementById('btn-maxtest-cancel').addEventListener('click', () => {
  if (maxTestCounter) { maxTestCounter.stop(); maxTestCounter = null; }
  renderHome();
  showView('home');
});

document.getElementById('btn-maxtest-save').addEventListener('click', () => {
  if (maxTestCounter) { maxTestCounter.stop(); maxTestCounter = null; }
  state.maxReps = maxTestValue;
  state.history.push({
    date: new Date().toISOString(),
    type: 'max-test',
    reps: maxTestValue
  });
  saveState();

  if (maxTestIsForRetest) {
    maxTestConsumedForRetest = true;
    startWorkout();
  } else {
    renderHome();
    showView('home');
  }
});

// ---------- Workout ----------
let workoutSets = [];
let currentSetIndex = 0;
let setValue = 0;
let workoutCounter = null;
let restInterval = null;

function startWorkout() {
  workoutSets = generateSets(state.maxReps, state.week);
  currentSetIndex = 0;
  renderSet();
  showView('workout');
}

function renderSet() {
  document.getElementById('workout-rest').classList.add('hidden');
  document.getElementById('workout-active').classList.remove('hidden');

  const total = workoutSets.length;
  document.getElementById('workout-progress').innerHTML =
    `<h2>Set ${currentSetIndex + 1} / ${total}</h2>`;

  const target = workoutSets[currentSetIndex];
  document.getElementById('set-target').textContent =
    target === null ? 'Max effort — do as many as you can' : `Target: ${target} reps`;

  setValue = 0;
  document.getElementById('set-count').textContent = '0';
  document.getElementById('workout-sensor-status').textContent = 'off';
  document.getElementById('workout-sensor-status').classList.remove('on');
  if (workoutCounter) { workoutCounter.stop(); workoutCounter = null; }
}

document.getElementById('btn-set-plus').addEventListener('click', () => {
  setValue++;
  document.getElementById('set-count').textContent = setValue;
});

document.getElementById('btn-set-minus').addEventListener('click', () => {
  setValue = Math.max(0, setValue - 1);
  document.getElementById('set-count').textContent = setValue;
});

document.getElementById('btn-workout-sensor').addEventListener('click', async () => {
  const granted = await requestMotionPermission();
  const statusEl = document.getElementById('workout-sensor-status');
  if (!granted) {
    statusEl.textContent = 'permission denied';
    return;
  }
  if (workoutCounter) workoutCounter.stop();
  workoutCounter = new RepCounter({
    sensitivity: state.settings.sensitivity,
    onCount: () => {
      setValue++;
      document.getElementById('set-count').textContent = setValue;
    }
  });
  workoutCounter.start();
  statusEl.textContent = 'on';
  statusEl.classList.add('on');
});

document.getElementById('btn-set-done').addEventListener('click', () => {
  if (workoutCounter) { workoutCounter.stop(); workoutCounter = null; }
  finishSet(setValue);
});

let currentWorkoutLog = [];

function finishSet(reps) {
  currentWorkoutLog.push(reps);

  const isLastSet = currentSetIndex >= workoutSets.length - 1;
  if (isLastSet) {
    completeWorkout();
    return;
  }

  currentSetIndex++;
  startRest();
}

function startRest() {
  document.getElementById('workout-active').classList.add('hidden');
  document.getElementById('workout-rest').classList.remove('hidden');
  let remaining = state.settings.restSeconds;
  document.getElementById('rest-time').textContent = remaining;

  clearInterval(restInterval);
  restInterval = setInterval(() => {
    remaining--;
    document.getElementById('rest-time').textContent = Math.max(remaining, 0);
    if (remaining <= 0) {
      clearInterval(restInterval);
      renderSet();
    }
  }, 1000);
}

document.getElementById('btn-skip-rest').addEventListener('click', () => {
  clearInterval(restInterval);
  renderSet();
});

document.getElementById('btn-workout-quit').addEventListener('click', () => {
  if (workoutCounter) { workoutCounter.stop(); workoutCounter = null; }
  clearInterval(restInterval);
  currentWorkoutLog = [];
  renderHome();
  showView('home');
});

function completeWorkout() {
  state.history.push({
    date: new Date().toISOString(),
    type: 'workout',
    week: state.week,
    day: state.day,
    sets: currentWorkoutLog.slice()
  });
  currentWorkoutLog = [];
  maxTestConsumedForRetest = false;
  advanceProgram();
  renderHome();
  showView('home');
}

// ---------- History ----------
function renderHistory() {
  const el = document.getElementById('history-list');
  const entries = state.history.filter(h => h.type).slice().reverse();
  if (entries.length === 0) {
    el.innerHTML = '<p>No workouts logged yet.</p>';
    return;
  }
  el.innerHTML = entries.map(entry => {
    const date = new Date(entry.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    if (entry.type === 'max-test') {
      return `<div class="history-item"><div class="date">${date}</div><div class="sets">Max test: ${entry.reps} reps</div></div>`;
    }
    return `<div class="history-item"><div class="date">${date}</div><div class="sets">Week ${entry.week} Day ${entry.day} — sets: ${entry.sets.join(', ')}</div></div>`;
  }).join('');
}

// ---------- Settings ----------
function renderSettings() {
  document.getElementById('setting-sensitivity').value = state.settings.sensitivity;
  document.getElementById('setting-rest').value = state.settings.restSeconds;
}

document.getElementById('setting-sensitivity').addEventListener('input', (e) => {
  state.settings.sensitivity = parseFloat(e.target.value);
  saveState();
});

document.getElementById('setting-rest').addEventListener('change', (e) => {
  state.settings.restSeconds = Math.max(10, parseInt(e.target.value, 10) || 60);
  saveState();
});

document.getElementById('btn-reset-program').addEventListener('click', () => {
  if (!confirm('Reset all progress and history? This cannot be undone.')) return;
  localStorage.removeItem(STORAGE_KEY);
  state = loadState();
  renderHome();
  showView('home');
});

// ---------- Init ----------
renderHome();
showView('home');

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
