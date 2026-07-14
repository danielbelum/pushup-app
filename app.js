// ---------- Storage ----------
const STORAGE_KEY = 'pushupApp.v1';
const BASE_MAX = 16;

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) return JSON.parse(raw);
  return {
    week: 1,
    day: 1,
    history: [],
    settings: { restSeconds: 60 }
  };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

let state = loadState();

// ---------- Program generation ----------
const TOTAL_WEEKS = 6;
const DAYS_PER_WEEK = 3;
const SET_PERCENTAGES = [0.4, 0.5, 0.6, 0.5, 0.7];

function weekMultiplier(week) {
  return 1 + (week - 1) * 0.1;
}

function generateSets(week) {
  const mult = weekMultiplier(week);
  return SET_PERCENTAGES.map(p => Math.max(3, Math.round(BASE_MAX * p * mult)));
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

// ---------- View switching ----------
const views = ['home', 'workout', 'history', 'settings'];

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
  el.innerHTML = `
    <h2>Week ${state.week} / ${TOTAL_WEEKS} &middot; Day ${state.day} / ${DAYS_PER_WEEK}</h2>
  `;
}

document.getElementById('btn-start-workout').addEventListener('click', () => {
  startWorkout();
});

// ---------- Workout ----------
let workoutSets = [];
let currentSetIndex = 0;
let restInterval = null;

function startWorkout() {
  workoutSets = generateSets(state.week);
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
  document.getElementById('set-instruction').textContent = `Do ${target}`;
}

document.getElementById('btn-set-done').addEventListener('click', () => {
  finishSet();
});

function finishSet() {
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
  clearInterval(restInterval);
  renderHome();
  showView('home');
});

function completeWorkout() {
  document.getElementById('workout-active').classList.remove('hidden');
  document.getElementById('set-instruction').textContent = "You're done for today.";
  document.getElementById('btn-set-done').classList.add('hidden');

  state.history.push({
    date: new Date().toISOString(),
    type: 'workout',
    week: state.week,
    day: state.day,
    sets: workoutSets.slice()
  });
  advanceProgram();
  saveState();

  setTimeout(() => {
    document.getElementById('btn-set-done').classList.remove('hidden');
    renderHome();
    showView('home');
  }, 2000);
}

// ---------- History ----------
function renderHistory() {
  const el = document.getElementById('history-list');
  const entries = state.history.slice().reverse();
  if (entries.length === 0) {
    el.innerHTML = '<p>No workouts logged yet.</p>';
    return;
  }
  el.innerHTML = entries.map(entry => {
    const date = new Date(entry.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    return `<div class="history-item"><div class="date">${date}</div><div class="sets">Week ${entry.week} Day ${entry.day} — sets: ${entry.sets.join(', ')}</div></div>`;
  }).join('');
}

// ---------- Settings ----------
function renderSettings() {
  document.getElementById('setting-rest').value = state.settings.restSeconds;
}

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
