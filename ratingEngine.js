// ratingEngine.js

// Tabla de intercambio de puntos (Pass 1 y 4)
const pointExchangeTable = [
  { min: 0,   max: 12,  expected: 8,  upset: 8  },
  { min: 13,  max: 37,  expected: 7,  upset: 10 },
  { min: 38,  max: 62,  expected: 6,  upset: 13 },
  { min: 63,  max: 87,  expected: 5,  upset: 16 },
  { min: 88,  max: 112, expected: 4,  upset: 20 },
  { min: 113, max: 137, expected: 3,  upset: 25 },
  { min: 138, max: 162, expected: 2,  upset: 30 },
  { min: 163, max: 187, expected: 2,  upset: 35 },
  { min: 188, max: 212, expected: 1,  upset: 40 },
  { min: 213, max: 237, expected: 1,  upset: 45 },
  { min: 238, max: Infinity, expected: 0, upset: 50 },
];

function getPointExchange(diff, isUpset) {
  const row = pointExchangeTable.find(r => diff >= r.min && diff <= r.max);
  if (!row) return 0;
  return isUpset ? row.upset : row.expected;
}

/**
 * players: {
 *   [id]: { id, name, initialRating: number | null }
 * }
 *
 * matches: [
 *   {
 *     playerAId,
 *     playerBId,
 *     winnerId,
 *   }
 * ]
 */
function calculateRatingsForTournament(players, matches) {
  // Clonar rating inicial
  const initialRating = {};
  Object.values(players).forEach(p => {
    initialRating[p.id] = p.initialRating ?? null;
  });

  // ==== PASS 1 (sobre ratings iniciales ya existentes) ====
  const pass1Rating = { ...initialRating };

  // stats para Pass 2 (best win / worst loss)
  const stats = {};
  Object.values(players).forEach(p => {
    stats[p.id] = {
      wins: [],   // { opponentId, opponentInitial }
      losses: [],
    };
  });

  for (const match of matches) {
    const { playerAId, playerBId, winnerId } = match;
    const aInit = initialRating[playerAId];
    const bInit = initialRating[playerBId];

    // Si alguno es unrated, no se usa en Pass 1
    if (aInit == null || bInit == null) continue;

    const diff = Math.abs(aInit - bInit);
    const aIsHigher = aInit > bInit;
    const higherId = aIsHigher ? playerAId : playerBId;
    const lowerId = aIsHigher ? playerBId : playerAId;

    const higherWins = winnerId === higherId;
    const isUpset = !higherWins;
    const delta = getPointExchange(diff, isUpset);

    if (higherWins) {
      pass1Rating[higherId] += delta;
      pass1Rating[lowerId] -= delta;
    } else {
      pass1Rating[higherId] -= delta;
      pass1Rating[lowerId] += delta;
    }

    // Guardar wins/losses para Pass 2
    if (winnerId === playerAId) {
      stats[playerAId].wins.push({ opponentId: playerBId, opponentInitial: bInit });
      stats[playerBId].losses.push({ opponentId: playerAId, opponentInitial: aInit });
    } else {
      stats[playerBId].wins.push({ opponentId: playerAId, opponentInitial: aInit });
      stats[playerAId].losses.push({ opponentId: playerBId, opponentInitial: bInit });
    }
  }

  // ==== PASS 2: ajuste jugadores ya calificados + cálculo para unrated ====
  const pass2AdjustmentRated = {};
  Object.values(players).forEach(p => {
    const id = p.id;
    const init = initialRating[id];
    if (init == null) return; // solo jugadores con rating inicial

    const p1 = pass1Rating[id];
    const gained = p1 - init;

    // <50 puntos => se queda con inicial
    if (gained < 50) {
      pass2AdjustmentRated[id] = init;
      return;
    }

    // 50–74 => se queda con Pass1
    if (gained >= 50 && gained <= 74) {
      pass2AdjustmentRated[id] = p1;
      return;
    }

    const playerStats = stats[id];
    const hasWin = playerStats.wins.length > 0;
    const hasLoss = playerStats.losses.length > 0;

    if (hasWin && hasLoss) {
      const bestWin = Math.max(...playerStats.wins.map(w => w.opponentInitial));
      const worstLoss = Math.min(...playerStats.losses.map(l => l.opponentInitial));
      const avgOpp = (bestWin + worstLoss) / 2;
      pass2AdjustmentRated[id] = Math.floor((p1 + avgOpp) / 2);
    } else if (hasWin && !hasLoss) {
      // Invicto: mediana de los oponentes
      const oppRatings = playerStats.wins.map(w => w.opponentInitial).sort((a, b) => a - b);
      const mid = Math.floor(oppRatings.length / 2);
      const median = oppRatings.length % 2 === 0
        ? Math.floor((oppRatings[mid - 1] + oppRatings[mid]) / 2)
        : oppRatings[mid];
      pass2AdjustmentRated[id] = median;
    } else {
      // Todo perdido; para simplificar: p1
      pass2AdjustmentRated[id] = p1;
    }
  });

  const pass2Rating = {};

  // Jugadores rated
  Object.values(players).forEach(p => {
    const id = p.id;
    if (initialRating[id] != null) {
      pass2Rating[id] = pass2AdjustmentRated[id] ?? pass1Rating[id];
    }
  });

  // Jugadores unrated
  Object.values(players).forEach(p => {
    const id = p.id;
    if (initialRating[id] != null) return;

    const playerStats = stats[id];
    const hasWin = playerStats.wins.length > 0;
    const hasLoss = playerStats.losses.length > 0;
    const oppHaveRating = [...playerStats.wins, ...playerStats.losses]
      .some(o => initialRating[o.opponentId] != null);

    if (!hasWin && !hasLoss) {
      pass2Rating[id] = null;
    } else if (!oppHaveRating) {
      pass2Rating[id] = 1200; // todos los rivales también unrated
    } else if (hasWin && hasLoss) {
      const winsRated = playerStats.wins
        .filter(w => pass2AdjustmentRated[w.opponentId] != null)
        .map(w => pass2AdjustmentRated[w.opponentId]);
      const lossesRated = playerStats.losses
        .filter(l => pass2AdjustmentRated[l.opponentId] != null)
        .map(l => pass2AdjustmentRated[l.opponentId]);

      if (winsRated.length && lossesRated.length) {
        const bestWin = Math.max(...winsRated);
        const worstLoss = Math.min(...lossesRated);
        pass2Rating[id] = Math.floor((bestWin + worstLoss) / 2);
      } else {
        pass2Rating[id] = 1200;
      }
    } else if (hasWin && !hasLoss) {
      const winsRated = playerStats.wins
        .filter(w => pass2AdjustmentRated[w.opponentId] != null)
        .map(w => pass2AdjustmentRated[w.opponentId]);
      const bestWin = Math.max(...winsRated);
      pass2Rating[id] = bestWin + 50; // aproximación
    } else if (!hasWin && hasLoss) {
      const lossesRated = playerStats.losses
        .filter(l => pass2AdjustmentRated[l.opponentId] != null)
        .map(l => pass2AdjustmentRated[l.opponentId]);
      const worstLoss = Math.min(...lossesRated);
      pass2Rating[id] = worstLoss - 50; // aproximación
    }
  });

  // ==== PASS 3: aquí solo copiamos Pass2 (podrías expandir luego) ====
  const pass3Rating = { ...pass2Rating };

  // ==== PASS 4: aplicar tabla una vez más con los ratings ya ajustados ====
  const finalRating = { ...pass3Rating };

  for (const match of matches) {
    const { playerAId, playerBId, winnerId } = match;
    const aR = finalRating[playerAId];
    const bR = finalRating[playerBId];
    if (aR == null || bR == null) continue;

    const diff = Math.abs(aR - bR);
    const aIsHigher = aR > bR;
    const higherId = aIsHigher ? playerAId : playerBId;
    const lowerId = aIsHigher ? playerBId : playerAId;

    const higherWins = winnerId === higherId;
    const isUpset = !higherWins;
    const delta = getPointExchange(diff, isUpset);

    if (higherWins) {
      finalRating[higherId] += delta;
      finalRating[lowerId] -= delta;
    } else {
      finalRating[higherId] -= delta;
      finalRating[lowerId] += delta;
    }
  }

  return {
    initialRating,
    pass1Rating,
    pass2Rating,
    pass3Rating,
    finalRating,
  };
}

module.exports = {
  calculateRatingsForTournament,
};
