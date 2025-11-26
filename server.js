// server.js
const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');
const { calculateRatingsForTournament } = require('./ratingEngine');

const app = express();
const PORT = 3000;

app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// ===== "Base de datos" en memoria =====
const db = {
  users: {
    // [userId]: {
    //   id,
    //   name,
    //   email,
    //   password,
    //   role: 'PLAYER' | 'CLUB_OWNER',
    //   rating: number | null,
    //   authProvider: 'LOCAL' | 'GOOGLE',
    //   googleId: string | null,
    //   active: boolean,
    //   pendingActivationToken: string | null
    // }
  },
  clubs: {
    // [clubId]: { id, name, ownerId, members: [userId] }
  },
  tournaments: {
    // [tournamentId]: { id, name, clubId, matches: [matchId] }
  },
  matches: {
    // [matchId]: {
    //   id,
    //   tournamentId,
    //   playerAId,
    //   playerBId,
    //   winnerId,
    //   reportedBy,
    //   status: 'PENDING' | 'CONFIRMED',
    //   pendingFor: userId | null
    // }
  },
  activationTokens: {
    // [token]: userId
  },
};

let nextId = 1;
const genId = () => String(nextId++);

// ===== Utils =====
function generateActivationToken() {
  return `${genId()}_${Date.now()}`;
}

// Simulación de envío de email (conecta aquí SendGrid, etc.)
function sendInvitationEmail(email, token) {
  console.log(`(Simulado) Enviando invitación a ${email} con token: ${token}`);
  console.log(`URL de ejemplo: http://localhost:${PORT}/#activar?token=${token}`);
}

// Pseudocódigo de verificación Google (debes implementarlo con google-auth-library)
async function verifyGoogleToken(idToken) {
  // TODO: integrar google-auth-library en producción.
  console.log('(Simulado) Verificando idToken de Google:', idToken);
  // Devuelve un payload de ejemplo
  return {
    sub: 'google-user-id-demo',
    email: 'demo-google@example.com',
    name: 'Jugador Google Demo',
  };
}

// ===== Autenticación LOCAL (registro manual) =====

// Registro manual (jugador o dueño de club)
app.post('/api/signup', (req, res) => {
  const { name, email, password, role } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Faltan campos obligatorios' });
  }

  const userRole = role === 'CLUB_OWNER' ? 'CLUB_OWNER' : 'PLAYER';

  const exists = Object.values(db.users).find(u => u.email === email);
  if (exists) {
    return res.status(400).json({ error: 'Email ya registrado' });
  }

  const id = genId();
  db.users[id] = {
    id,
    name,
    email,
    password,        // en producción: hashear
    role: userRole,
    rating: null,    // unrated hasta que juegue
    authProvider: 'LOCAL',
    googleId: null,
    active: true,    // este flujo es registro directo
    pendingActivationToken: null,
  };

  res.json({
    id,
    name,
    email,
    role: userRole,
    rating: db.users[id].rating,
  });
});

// Login local
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  const user = Object.values(db.users).find(
    u => u.email === email && u.password === password && u.authProvider === 'LOCAL'
  );

  if (!user) {
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }

  if (!user.active) {
    return res.status(403).json({ error: 'Tu cuenta aún no está activada. Revisa el correo de invitación.' });
  }

  res.json({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    rating: user.rating,
  });
});

// ===== Login / registro vía Google =====
app.post('/api/auth/google', async (req, res) => {
  const { idToken } = req.body;
  if (!idToken) {
    return res.status(400).json({ error: 'Falta idToken' });
  }

  try {
    const payload = await verifyGoogleToken(idToken);
    const { sub, email, name } = payload;

    if (!email) {
      return res.status(400).json({ error: 'Google no devolvió un email válido' });
    }

    let user = Object.values(db.users).find(
      u => u.authProvider === 'GOOGLE' && u.googleId === sub
    );

    if (!user) {
      user = Object.values(db.users).find(u => u.email === email);
    }

    if (!user) {
      const id = genId();
      user = {
        id,
        name: name || '',
        email,
        password: null,
        role: 'PLAYER',
        rating: null,
        authProvider: 'GOOGLE',
        googleId: sub,
        active: true,
        pendingActivationToken: null,
      };
      db.users[id] = user;
    } else {
      user.authProvider = 'GOOGLE';
      user.googleId = sub;
      user.active = true;
    }

    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      rating: user.rating,
      provider: 'GOOGLE',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error verificando token de Google (simulado)' });
  }
});

// ===== Clubs =====

// Crear club (solo dueño de club)
app.post('/api/clubs', (req, res) => {
  const { ownerId, name } = req.body;

  const owner = db.users[ownerId];
  if (!owner) return res.status(400).json({ error: 'Owner no existe' });

  if (owner.role !== 'CLUB_OWNER') {
    return res.status(403).json({ error: 'Solo un dueño de club puede crear clubs' });
  }

  const id = genId();
  db.clubs[id] = {
    id,
    name,
    ownerId,
    members: [ownerId],
  };

  res.json(db.clubs[id]);
});

// Unirse a un club (si ya tiene cuenta)
app.post('/api/clubs/:clubId/join', (req, res) => {
  const { clubId } = req.params;
  const { userId } = req.body;

  const club = db.clubs[clubId];
  if (!club) return res.status(404).json({ error: 'Club no encontrado' });

  if (!db.users[userId]) {
    return res.status(400).json({ error: 'Jugador no existe' });
  }

  if (!club.members.includes(userId)) {
    club.members.push(userId);
  }

  res.json(club);
});

// Dueño de club crea “jugador” por email (invitación)
app.post('/api/clubs/:clubId/players', (req, res) => {
  const { clubId } = req.params;
  const { ownerId, email, name } = req.body;

  const club = db.clubs[clubId];
  if (!club) return res.status(404).json({ error: 'Club no encontrado' });

  if (club.ownerId !== ownerId) {
    return res.status(403).json({ error: 'Solo el dueño del club puede agregar jugadores' });
  }

  if (!email) {
    return res.status(400).json({ error: 'Email del jugador es obligatorio' });
  }

  let user = Object.values(db.users).find(u => u.email === email);

  if (user && user.active) {
    if (!club.members.includes(user.id)) {
      club.members.push(user.id);
    }
    return res.json({
      message: 'Jugador ya registrado y agregado al club',
      user,
      club,
    });
  }

  if (!user) {
    const id = genId();
    const token = generateActivationToken();
    user = {
      id,
      name: name || '',
      email,
      password: null,
      role: 'PLAYER',
      rating: null,
      authProvider: 'LOCAL',
      googleId: null,
      active: false,
      pendingActivationToken: token,
    };
    db.users[id] = user;
    db.activationTokens[token] = id;
    sendInvitationEmail(email, token);
  } else if (!user.active && !user.pendingActivationToken) {
    const token = generateActivationToken();
    user.pendingActivationToken = token;
    db.activationTokens[token] = user.id;
    sendInvitationEmail(email, token);
  }

  if (!club.members.includes(user.id)) {
    club.members.push(user.id);
  }

  res.json({
    message: 'Jugador creado/invitado y agregado al club',
    user,
    club,
  });
});

// ===== Activación de cuenta (jugador invitado) =====
app.post('/api/activate', (req, res) => {
  const { token, name, password } = req.body;

  if (!token || !password) {
    return res.status(400).json({ error: 'Token y password son obligatorios' });
  }

  const userId = db.activationTokens[token];
  if (!userId) {
    return res.status(400).json({ error: 'Token inválido o expirado' });
  }

  const user = db.users[userId];
  if (!user) {
    return res.status(400).json({ error: 'Usuario no encontrado' });
  }

  if (name) user.name = name;
  user.password = password;   // en prod: hash
  user.active = true;
  user.pendingActivationToken = null;

  delete db.activationTokens[token];

  res.json({
    message: 'Cuenta activada correctamente',
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  });
});

// ===== Torneos =====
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

// ===== Matches =====

// Reportar partido (jugador reporta, rival confirma)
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
    status: 'PENDING',
    pendingFor: opponentId,
  };

  t.matches.push(id);

  res.json(db.matches[id]);
});

// Confirmar resultado (rival)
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

// ===== Recalcular ratings de un torneo =====
app.post('/api/tournaments/:tournamentId/recalculate', (req, res) => {
  const { tournamentId } = req.params;
  const t = db.tournaments[tournamentId];
  if (!t) return res.status(404).json({ error: 'Torneo no encontrado' });

  const confirmedMatches = t.matches
    .map(id => db.matches[id])
    .filter(m => m.status === 'CONFIRMED');

  if (confirmedMatches.length === 0) {
    return res.status(400).json({ error: 'No hay partidos confirmados para este torneo' });
  }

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

  Object.entries(result.finalRating).forEach(([playerId, r]) => {
    if (r != null && db.users[playerId]) {
      db.users[playerId].rating = r;
    }
  });

  res.json({
    finalRating: result.finalRating,
  });
});

// ===== Ranking global =====
app.get('/api/ranking', (req, res) => {
  const users = Object.values(db.users)
    .sort((a, b) => (b.rating || 0) - (a.rating || 0));
  res.json(users);
});

app.listen(PORT, () => {
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
});
