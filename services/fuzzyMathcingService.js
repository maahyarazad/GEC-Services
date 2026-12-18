const KEYWORDS = ['unsubscribe', 'abbestellen'];
const MAX_DISTANCE = 2;


function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,        // deletion
        d[i][j - 1] + 1,        // insertion
        d[i - 1][j - 1] + cost  // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // transposition
      }
    }
  }
  return d[a.length][b.length];
}

function isUnsubscribeRequest(body = '') {
  const tokens = body
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // strip accents
    .split(/[^a-z]+/)
    .filter(Boolean);

  // Also try neighbouring words joined, to catch "un subscribe" / "ab bestellen"
  const candidates = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) {
    candidates.push(tokens[i] + tokens[i + 1]);
  }

  return candidates.some(word =>
    word !== 'subscribe' && // 2 edits away from "unsubscribe", but means the opposite
    KEYWORDS.some(k => editDistance(word, k) <= MAX_DISTANCE)
  );
}

module.exports = {
    isUnsubscribeRequest,
    editDistance
}

