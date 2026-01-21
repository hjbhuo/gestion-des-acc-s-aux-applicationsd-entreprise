const UserModel = require('../models/User'); // Ton modèle mongoose

exports.getUserByEmail = async (req, res) => {
  try {
    const { email } = req.query;
    if (!email) {
      return res.status(400).json({ message: 'Email manquant' });
    }

    const user = await UserModel.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: 'Utilisateur non trouvé' });
    }

    res.status(200).json(user);
  } catch (err) {
    console.error('Erreur get-user:', err);
    res.status(500).json({ message: 'Erreur serveur' });
  }
};
