import express from 'express';
const router = express.Router();

// Exemple de route
router.get('/test', (req, res) => {
  res.send('User route test');
});
// GET /api/users/email/:email → récupère les infos de l'utilisateur par email
router.get('/email/:email', (req, res) => {
    const email = req.params.email;
  
    const query = 'SELECT * FROM users WHERE email = ?';
    db.query(query, [email], (err, results) => {
      if (err) return res.status(500).json({ error: 'Erreur serveur' });
      if (results.length === 0) return res.status(404).json({ error: 'Utilisateur non trouvé' });
  
      res.json(results[0]);
    });
  });
  
// Exporter par défaut !
export default router;
