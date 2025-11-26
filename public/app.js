// public/app.js

let currentUser = null;
let currentClub = null;
let currentTournament = null;

function getSelectedRole() {
  const radios = document.querySelectorAll('input[name="role"]');
  for (const r of radios) {
    if (r.checked) return r.value;
  }
  return 'PLAYER';
}

// ===== Registro / Login LOCAL =====
async function signupManual() {
  const name = document.getElementById('name').value;
  const email = document.getElementById('email').value;
  const password = document.getElementById('password').value;
  const role = getSelectedRole();

  const res = await fetch('/api/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password, role }),
  });
  const data = await res.json();
  if (res.ok) {
    currentUser = data;
    document.getElementById('userInfo').innerText =
      `Usuario: ${data.name} (role: ${data.role}, rating: ${data.rating ?? 'unrated'}, id: ${data.id})`;
  } else {
    alert(data.error || 'Error en registro');
  }
}

async function loginLocal() {
  const email = document.getElementById('email').value;
  const password = document.getElementById('password').value;

  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (res.ok) {
    currentUser = data;
    document.getElementById('userInfo').innerText =
      `Logueado como: ${data.name} (role: ${data.role}, rating: ${data.rating ?? 'unrated'}, id: ${data.id})`;
  } else {
    alert(data.error || 'Error en login');
  }
}

// ===== Activación de cuenta =====
async function activateAccount() {
  const token = document.getElementById('activationToken').value;
  const name = document.getElementById('activationName').value;
  const password = document.getElementById('activationPassword').value;

  const res = await fetch('/api/activate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, name, password }),
  });
  const data = await res.json();
  if (res.ok) {
    document.getElementById('activationInfo').innerText =
      `Cuenta activada para: ${data.name} (email: ${data.email}, id: ${data.id})`;
  } else {
    alert(data.error || 'Error en activación');
  }
}

// ===== Clubs =====
async function createClub() {
  if (!currentUser) return alert('Loguéate primero');
  if (currentUser.role !== 'CLUB_OWNER') {
    return alert('Debes ser dueño de club para crear uno');
  }

  const name = document.getElementById('clubName').value;

  const res = await fetch('/api/clubs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ownerId: currentUser.id, name }),
  });
  const data = await res.json();
  if (res.ok) {
    currentClub = data;
    document.getElementById('clubInfo').innerText =
      `Club creado: ${data.name} (id: ${data.id})`;
  } else {
    alert(data.error || 'Error al crear club');
  }
}

async function invitePlayer() {
  if (!currentUser || !currentClub) {
    return alert('Necesitas estar logueado como dueño de club y tener club creado');
  }
  const email = document.getElementById('playerEmail').value;
  const name = document.getElementById('playerName').value;

  const res = await fetch(`/api/clubs/${currentClub.id}/players`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ownerId: currentUser.id,
      email,
      name,
    }),
  });
  const data = await res.json();
  if (res.ok) {
    document.getElementById('inviteInfo').innerText =
      `${data.message}. Jugador id: ${data.user.id}`;
  } else {
    alert(data.error || 'Error al invitar jugador');
  }
}

// ===== Torneos =====
async function createTournament() {
  if (!currentClub) return alert('Primero crea un club');
  const name = document.getElementById('tournamentName').value;

  const res = await fetch(`/api/clubs/${currentClub.id}/tournaments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const data = await res.json();
  if (res.ok) {
    currentTournament = data;
    document.getElementById('tournamentInfo').innerText =
      `Torneo: ${data.name} (id: ${data.id})`;
  } else {
    alert(data.error || 'Error al crear torneo');
  }
}

// ===== Matches =====
async function reportMatch() {
  if (!currentTournament || !currentUser) {
    return alert('Necesitas usuario logueado y torneo creado');
  }
  const playerAId = document.getElementById('playerAId').value;
  const playerBId = document.getElementById('playerBId').value;
  const winnerId = document.getElementById('winnerId').value;

  const res = await fetch(`/api/tournaments/${currentTournament.id}/report-match`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reporterId: currentUser.id,
      playerAId,
      playerBId,
      winnerId,
    }),
  });
  const data = await res.json();
  if (res.ok) {
    document.getElementById('matchInfo').innerText =
      `Match reportado: ${data.id} (pendiente de confirmación del jugador ${data.pendingFor})`;
  } else {
    alert(data.error || 'Error al reportar partido');
  }
}

async function confirmMatch() {
  const matchId = document.getElementById('matchIdConfirm').value;
  const confirmerId = document.getElementById('confirmerId').value;

  const res = await fetch(`/api/matches/${matchId}/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmerId }),
  });
  const data = await res.json();
  if (res.ok) {
    document.getElementById('confirmInfo').innerText =
      `Match ${data.id} confirmado. Estado: ${data.status}`;
  } else {
    alert(data.error || 'Error al confirmar partido');
  }
}

// ===== Recalcular ratings del torneo =====
async function recalculateTournament() {
  if (!currentTournament) {
    return alert('No hay torneo actual');
  }

  const res = await fetch(`/api/tournaments/${currentTournament.id}/recalculate`, {
    method: 'POST',
  });
  const data = await res.json();
  if (res.ok) {
    document.getElementById('recalcInfo').innerText =
      'Ratings finales del torneo:\n' + JSON.stringify(data.finalRating, null, 2);
  } else {
    alert(data.error || 'Error al recalcular ratings');
  }
}

// ===== Ranking global =====
async function loadRanking() {
  const res = await fetch('/api/ranking');
  const data = await res.json();
  document.getElementById('ranking').innerText = JSON.stringify(data, null, 2);
}

// ===== Google Sign-In (esqueleto) =====
async function signupWithGoogle(idToken) {
  // Esta función la llamas cuando obtengas el idToken desde el botón de Google
  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  const data = await res.json();
  if (res.ok) {
    currentUser = data;
    document.getElementById('userInfo').innerText =
      `Usuario Google: ${data.name} (id: ${data.id}, rating: ${data.rating ?? 'unrated'})`;
  } else {
    alert(data.error || 'Error en login con Google');
  }
}
