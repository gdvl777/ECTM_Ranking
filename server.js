// server.js
const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const { calculateRatingsForTournament } = require('./ratingEngine');

const app = express();
const PORT = 3000;

app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// "Base de datos" en memoria
const db = {
  users: {},      // id -> { id, name, email, password, rating }
  clubs: {},      // id -> { id, name, ownerId, members: [userId] }
  tournaments: {},// id -> { id, clubId, name, matches: [matchId] }
  matches: {},    // id -> { id, tournamentId, playerAId, playerBId, winnerId, reportedBy, status, pendingFor }
};

let nextId = 1;
const genId = () => String(nextId++);

// === Autenticación super simple (no uses esto en producción) ===

// Registro
app.post('/api/signup', (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Faltan campos' });
  }
  const exists = Object.values(db.users).find(u => u.email === email);
  if (exists) {
    return res.status(400).json({ error: 'Email ya registrado' });
  }
  const id = genId();
  db.users[id] = {
    id,
    name,
    email,
    password,
    rating: 1200, // Rating inicial base
  };
  res.json({ id, name, email, rating: db.users[id].rating });
});

// Login
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  const user = Object.values(db.users).find(u => u.email === email && u.password === password);
  if (!user) return res.status(401).json({ error: 'Credenciales inválidas' });

  // En un sistema real usarías JWT; aquí devolvemos el userId "a lo bruto".
  res.json({ id: user.id, name: user.name, email: user.email, rating: user.rating });
});

// === Clubs ===
app.post('/api/clubs', (req, res) => {
  const { ownerId, name } = req.body;
  if (!db.users[ownerId]) return res.status(400).json({ error: 'Owner no existe' });

  const id = genId();
  db.clubs[id] = {
    id,
    name,
    ownerId,
    members: [ownerId],
  };
  res.json(db.clubs[id]);
});

app.post('/api/clubs/:clubId/join', (req, res) => {
  const { clubId } = req.params;
  const { userId } = req.body;
  const club = db.clubs[clubId];
  if (!club) return res.status(404).json({ error: 'Club no encontrado' });
  if (!db.users[userId]) return res.status(400).json({ error: 'Jugador no existe' });

  if (!club.members.includes(userId)) {
    club.members.push(userId);
  }
  res.json(club);
});

// === Torneos ===
app.post('/api/clubs/:clubId/tournaments', (req, res) => {
  const { clubId } = req.params;
  const { name } = req.body;
  const club = db.clubs[clubId];
  if (!club) return res.status(404).json({ error: 'Club no encontrado' });

  const id = genId();
  db.tournaments[id] = {
    id,
    name,
    clubId,
    matches: [],
  };
  res.json(db.tournaments[id]);
});

app.get('/api/clubs/:clubId/tournaments', (req, res) => {
  const { clubId } = req.params;
  const tournaments = Object.values(db.tournaments).filter(t => t.clubId === clubId);
  res.json(tournaments);
});

// === Reporte de partidos (jugador reporta, rival confirma) ===
app.post('/api/tournaments/:tournamentId/report-match', (req, res) => {
  const { tournamentId } = req.params;
  const { reporterId, playerAId, playerBId, winnerId } = req.body;

  const t = db.tournaments[tournamentId];
  if (!t) return res.status(404).json({ error: 'Torneo no encontrado' });

  if (!db.users[playerAId] || !db.users[playerBId]) {
    return res.status(400).json({ error: 'Jugadores no válidos' });
  }

  const opponentId = reporterId === playerAId ? playerBId : playerAId;

  const id = genId();
  db.matches[id] = {
    id,
    tournamentId,
    playerAId,
    playerBId,
    winnerId,
    reportedBy: reporterId,
    status: 'PENDING',   // PENDIENTE
    pendingFor: opponentId,
  };

  t.matches.push(id);
  res.json(db.matches[id]);
});

// El rival confirma el resultado
app.post('/api/matches/:matchId/confirm', (req, res) => {
  const { matchId } = req.params;
  const { confirmerId } = req.body;
  const m = db.matches[matchId];
  if (!m) return res.status(404).json({ error: 'Match no encontrado' });

  if (m.pendingFor !== confirmerId) {
    return res.status(403).json({ error: 'No estás autorizado a confirmar este partido' });
  }

  m.status = 'CONFIRMED';
  m.pendingFor = null;
  res.json(m);
});

// Ver partidos de un torneo
app.get('/api/tournaments/:tournamentId/matches', (req, res) => {
  const { tournamentId } = req.params;
  const t = db.tournaments[tournamentId];
  if (!t) return res.status(404).json({ error: 'Torneo no encontrado' });

  const matches = t.matches.map(id => db.matches[id]);
  res.json(matches);
});

// === Recalcular ratings de un torneo (solo con partidos confirmados) ===
app.post('/api/tournaments/:tournamentId/recalculate', (req, res) => {
  const { tournamentId } = req.params;
  const t = db.tournaments[tournamentId];
  if (!t) return res.status(404).json({ error: 'Torneo no encontrado' });

  const confirmedMatches = t.matches
    .map(id => db.matches[id])
    .filter(m => m.status === 'CONFIRMED');

  if (confirmedMatches.length === 0) {
    return res.status(400).json({ error: 'No hay partidos confirmados' });
  }

  // Construimos players del torneo con su rating actual como "initialRating"
  const playersInTournament = {};
  confirmedMatches.forEach(m => {
    [m.playerAId, m.playerBId].forEach(pid => {
      if (!playersInTournament[pid]) {
        playersInTournament[pid] = {
          id: pid,
          name: db.users[pid].name,
          initialRating: db.users[pid].rating,
        };
      }
    });
  });

  const result = calculateRatingsForTournament(playersInTournament, confirmedMatches);

  // Actualizamos rating final al jugador
  Object.entries(result.finalRating).forEach(([playerId, r]) => {
    if (r != null && db.users[playerId]) {
      db.users[playerId].rating = r;
    }
  });

  res.json({
    finalRating: result.finalRating,
  });
});

// Ranking global simple
app.get('/api/ranking', (req, res) => {
  const users = Object.values(db.users).sort((a, b) => (b.rating || 0) - (a.rating || 0));
  res.json(users);
});

app.listen(PORT, () => {
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
});
