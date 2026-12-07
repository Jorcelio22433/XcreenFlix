const { proxyList } = require('./_smartplay_catalog');

module.exports = function handler(req, res) {
  const query = Object.assign({}, req.query || {}, { kind: 'episodes' });
  return proxyList(Object.assign({}, req, { query }), res);
};
