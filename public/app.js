// public/app.js

let currentUser = null;
let currentClub = null;
let currentTournament = null;

async function signup() {
  const name = document.getElementById('name').value;
  const email = document.getElementById('email').value;
  const password = document.getElementById('password').value;

  const res = await fetch('/api/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });
  const data = await res.json();
  if (res.ok) {
    currentUser = data;
    document.getElementById('userInfo').innerText = `Usuario: ${data.name} (rating: ${data.rating})`;
  } else {
    alert(data.error);
  }
}

async function login() {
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
    document.getElementById('userInfo').innerText = `Usuario: ${data.name} (rating: ${data.rating})`;
  } else {
    alert(data.error);
  }
}

async function createClub() {
  if (!currentUser) return alert('Loguéate primero');
  const name = document.getElementById('clubName').value;

  const res = await fetch('/api/clubs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ownerId: currentUser.id, name }),
  });
  const data = await res.json();
  if (res.ok) {
    currentClub = data;
    document.getElementById('clubInfo').innerText = `Club creado: ${data.name} (id: ${data.id})`;
  } else {
    alert(data.error);
  }
}

async function createTournament() {
  if (!currentClub) return alert('Crea un club primero');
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
    alert(data.error);
  }
}

async function reportMatch() {
  if (!currentTournament || !currentUser) {
    return alert('Necesitas usuario y torneo');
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
      `Match reportado: ${data.id} (pendiente de confirmación de jugador ${data.pendingFor})`;
  } else {
    alert(data.error);
  }
}

async function loadRanking() {
  const res = await fetch('/api/ranking');
  const data = await res.json();
  document.getElementById('ranking').innerText = JSON.stringify(data, null, 2);
}
