// models/userModel.js
module.exports = {
    // Fonction pour obtenir les informations de l'utilisateur par ID
    getUserById: (userId, callback) => {
      const query = 'SELECT id, name, email, password, telephone, poste, service, departement, RespDépartement, manager, photo, secondEmail FROM users WHERE id = ?';
      db.query(query, [userId], (err, result) => {
        if (err) {
          return callback(err, null);
        }
        return callback(null, result[0]);  // On retourne le premier résultat car il doit être unique
      });
    },
    
    // Fonction de mise à jour du profil
    updateUserProfile: (userId, data, callback) => {
      let query = `
        UPDATE users 
        SET 
          name = ?, 
          email = ?, 
          telephone = ?, 
          poste = ?, 
          service = ?, 
          departement = ?, 
          RespDépartement = ?, 
          manager = ?, 
          photo = ?, 
          secondEmail = ?
      `;
      
      const values = [
        data.name, 
        data.email, 
        data.telephone, 
        data.poste, 
        data.service, 
        data.departement, 
        data.RespDépartement, 
        data.manager, 
        data.photo, 
        data.secondEmail
      ];
  
      // Si un mot de passe est fourni, ajouter la mise à jour du mot de passe
      if (data.password) {
        query += `, password = ?`;  
        values.push(data.password);
      }
  
      query += ` WHERE id = ?`;
      values.push(userId);
  
      db.query(query, values, (err, result) => {
        if (err) {
          return callback(err, null);
        }
        return callback(null, result);
      });
    },
  };
  