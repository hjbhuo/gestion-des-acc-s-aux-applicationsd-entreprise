import express from 'express';
import cors from 'cors';
import mysql from 'mysql2';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import jwt from 'jsonwebtoken';

const app = express();
const port = 3000;
const JWT_SECRET = 'secret'; // Replace with a secure key in production

app.use(cors());
app.use(express.json());

// Multer Configuration for File Uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'Uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalName));
  },
});

const fileFilter = (req, file, cb) => {
  if (!file) {
    return cb(null, true);
  }
  const filetypes = /pdf|doc|docx/;
  const extname = filetypes.test(path.extname(file.originalName).toLowerCase());
  const mimetype = filetypes.test(file.mimetype);
  if (extname && mimetype) {
    return cb(null, true);
  } else {
    cb(new Error('Seuls les fichiers PDF, DOC, et DOCX sont autorisés.'));
  }
};

const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: fileFilter,
});

// Create Uploads Folder if it Doesn't Exist
const uploadDir = path.join(process.cwd(), 'Uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

// Serve Uploaded Files Statically
app.use('/uploads', express.static(uploadDir));

// 📦 Connexion à la BDD MySQL
const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: '', // Update with your MySQL password
  database: 'gestion_utilisateurs',
});

db.connect((err) => {
  if (err) {
    console.error('❌ Erreur de connexion à MySQL :', err.message);
    process.exit(1);
  }
  console.log('✅ Connecté à MySQL');
});

// JWT Middleware for /demandes routes
app.use('/demandes', (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    console.error('❌ Aucun token fourni dans Authorization header');
    return res.status(401).json({ error: 'Veuillez vous connecter.' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    console.log('✅ Token décodé :', decoded);
    req.user = decoded;
    next();
  } catch (err) {
    console.error('❌ Erreur vérification token :', err.message, 'Token:', token);
    return res.status(401).json({
      error: err.name === 'TokenExpiredError' ? 'Session expirée, veuillez vous reconnecter.' : 'Token invalide.',
    });
  }
});

// ➕ Route POST : Ajouter un utilisateur (signup)
app.post('/api/users', async (req, res) => {
  console.log("📥 Données reçues :", req.body);

  const { name, email, password, role, telephone, poste, service, departement, RespDépartement, manager, photo } = req.body;

  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'Champs obligatoires manquants.' });
  }

  try {
    const checkEmailQuery = 'SELECT * FROM users WHERE email = ?';
    db.query(checkEmailQuery, [email], async (err, result) => {
      if (err) {
        console.error('❌ Erreur vérif email :', err.message);
        return res.status(500).json({ error: 'Erreur serveur lors de la vérification.' });
      }

      if (result.length > 0) {
        return res.status(400).json({ error: 'Cet email est déjà utilisé.' });
      }

      const hashedPassword = await bcrypt.hash(password, 10);

      const insertQuery = 'INSERT INTO users (name, email, password, role, telephone, poste, service, departement, RespDépartement, manager, photo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
      const values = [
        name, email, hashedPassword, role, telephone || '', poste || '', service || '', departement || '', RespDépartement || '', manager || '', photo || ''
      ];

      db.query(insertQuery, values, (err, result) => {
        if (err) {
          console.error('❌ Erreur insertion user :', err.message);
          return res.status(500).json({ error: 'Erreur lors de l\'insertion' });
        }

        res.status(201).json({ message: '✅ Utilisateur ajouté avec succès' });
      });
    });

  } catch (err) {
    console.error('❌ Erreur générale (ajout user) :', err.message);
    res.status(500).json({ error: 'Erreur serveur générale', details: err.message });
  }
});

// 🔐 Route POST : Connexion utilisateur (login)
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) return res.status(400).json({ error: 'Email et mot de passe requis.' });

  const query = 'SELECT * FROM users WHERE email = ?';
  db.query(query, [email], async (err, result) => {
    if (err) return res.status(500).json({ error: 'Erreur serveur' });

    if (result.length === 0) return res.status(400).json({ error: 'Email ou mot de passe incorrect' });

    const user = result[0];
    const match = await bcrypt.compare(password, user.password);

    if (!match) return res.status(400).json({ error: 'Email ou mot de passe incorrect' });

    const token = jwt.sign(
      { id: user.id, name: user.name, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    res.status(200).json({
      message: '✅ Connexion réussie',
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      token
    });
  });
});

// ✅ Route PUT : Mise à jour d’un utilisateur par email
app.put('/api/users/email/:email', (req, res) => {
  const { email } = req.params;
  const {
    name,
    role,
    telephone,
    poste,
    service,
    departement,
    RespDépartement,
    manager,
    photo,
    societe,
  } = req.body;

  const updateQuery = `
    UPDATE users SET
      name = ?, role = ?, telephone = ?, poste = ?, service = ?, departement = ?,
      RespDépartement = ?, manager = ?, photo = ?, societe = ?
    WHERE email = ?
  `;

  const values = [
    name,
    role,
    telephone,
    poste,
    service,
    departement,
    RespDépartement,
    manager,
    photo,
    societe,
    email,
  ];

  db.query(updateQuery, values, (err, result) => {
    if (err) {
      console.error('Erreur mise à jour utilisateur :', err.message);
      return res.status(500).json({ error: 'Erreur serveur' });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    db.query('SELECT * FROM users WHERE email = ?', [email], (selectErr, rows) => {
      if (selectErr) {
        console.error('Erreur récupération après update :', selectErr.message);
        return res.status(500).json({ error: 'Erreur de récupération' });
      }

      res.json(rows[0]);
    });
  });
});

// ✅ Route GET : Récupérer un utilisateur par email
app.get('/api/users/email/:email', (req, res) => {
  const { email } = req.params;
  db.query('SELECT * FROM users WHERE email = ?', [email], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Erreur serveur' });
    if (rows.length === 0) return res.status(404).json({ error: 'Utilisateur non trouvé' });
    res.json(rows[0]);
  });
});

// ✅ Route GET : Récupérer tous les utilisateurs
app.get('/api/users', (req, res) => {
  const query = 'SELECT id, name, email, role, created_at FROM users';

  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Erreur de récupération des utilisateurs :', err.message);
      return res.status(500).json({ error: 'Erreur serveur' });
    }

    res.json(results);
  });
});

// ✅ Route PUT : Mettre à jour le rôle d'un utilisateur
app.put('/api/users/:id/role', (req, res) => {
  const { id } = req.params;
  const { role } = req.body;

  const rolesAutorises = ['Employé', 'Responsable', 'Administrateur'];

  if (!role || !rolesAutorises.includes(role)) {
    return res.status(400).json({ error: 'Rôle invalide. Choisissez parmi Employé, Responsable, ou Administrateur.' });
  }

  const query = 'UPDATE users SET role = ? WHERE id = ?';
  db.query(query, [role, id], (err, result) => {
    if (err) {
      console.error('❌ Erreur mise à jour rôle :', err.message);
      return res.status(500).json({ error: 'Erreur serveur' });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    res.json({ message: 'Rôle mis à jour avec succès' });
  });
});

// ✅ Route DELETE : Supprimer un utilisateur
app.delete('/api/users/:id', (req, res) => {
  const { id } = req.params;

  const query = 'DELETE FROM users WHERE id = ?';
  db.query(query, [id], (err, result) => {
    if (err) {
      console.error('❌ Erreur suppression utilisateur :', err.message);
      return res.status(500).json({ error: 'Erreur serveur' });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Utilisateur non trouvé' });
    }

    res.json({ message: 'Utilisateur supprimé avec succès' });
  });
});

// ✅ Route GET : Récupérer tous les responsables
app.get('/api/responsables', (req, res) => {
  const query = 'SELECT id, name FROM users WHERE role = "Responsable"';

  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Erreur lors de la récupération des responsables :', err.message);
      return res.status(500).json({ error: 'Erreur serveur' });
    }
    res.json(results);
  });
});

// ✅ Routes Applications
app.get('/api/applications', (req, res) => {
  const query = 'SELECT id, nom, imageSrc, description, workflow_id FROM applications';

  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Erreur de récupération des applications :', err.message);
      return res.status(500).json({ error: 'Erreur serveur' });
    }

    res.json(results);
  });
});

app.post('/api/applications', (req, res) => {
  const { nom, imageSrc, description } = req.body;

  if (!nom) return res.status(400).json({ error: 'Nom de l\'application requis.' });

  const sql = 'INSERT INTO applications (nom, imageSrc, description) VALUES (?, ?, ?)';
  db.query(sql, [nom, imageSrc || '', description || ''], (err, result) => {
    if (err) return res.status(500).json({ error: 'Erreur serveur' });
    res.status(201).json({ message: 'Application ajoutée', id: result.insertId });
  });
});

app.delete('/api/applications/:id', (req, res) => {
  db.query('DELETE FROM applications WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: 'Erreur serveur' });
    res.json({ message: 'Application supprimée' });
  });
});

// ✅ Route PUT : Ajouter des rôles à une application
app.put('/api/applications/:id/roles', (req, res) => {
  const { id } = req.params;
  const { roles } = req.body;

  if (!Array.isArray(roles)) {
    return res.status(400).json({ error: 'Liste de rôles invalide' });
  }

  const insertPromises = roles.map((role) => {
    return new Promise((resolve, reject) => {
      db.query(
        'INSERT INTO roles (application_id, name) VALUES (?, ?)',
        [id, role.name],
        (err, result) => {
          if (err) return reject(err);
          resolve(result);
        }
      );
    });
  });

  Promise.all(insertPromises)
    .then(() => res.json({ message: 'Rôles ajoutés avec succès' }))
    .catch((err) => {
      console.error(err);
      res.status(500).json({ error: 'Erreur lors de l’ajout des rôles' });
    });
});

// ✅ Route PUT : Ajouter des fichiers à un rôle
app.put('/api/applications/:appId/roles/:roleId/files', (req, res) => {
  const { appId, roleId } = req.params;
  const { files } = req.body;

  console.log('Fichiers reçus:', files);

  if (!Array.isArray(files)) {
    return res.status(400).json({ error: 'Fichiers invalides' });
  }

  db.query(
    'SELECT id FROM roles WHERE application_id = ? AND id = ?',
    [appId, roleId],
    (err, results) => {
      if (err || results.length === 0) {
        console.error('Erreur lors de la recherche du rôle:', err);
        return res.status(404).json({ error: 'Rôle non trouvé' });
      }

      const roleId = results[0].id;
      console.log('Role ID trouvé:', roleId);

      const fileInserts = files.map((fileName) => {
        return new Promise((resolve, reject) => {
          db.query(
            'INSERT INTO fichiers (role_id, nom_fichier) VALUES (?, ?)',
            [roleId, fileName],
            (err, result) => {
              if (err) {
                console.error('Erreur d\'insertion dans la table fichiers:', err);
                return reject(err);
              }
              resolve(result);
            }
          );
        });
      });

      Promise.all(fileInserts)
        .then(() => res.json({ message: 'Fichiers ajoutés avec succès' }))
        .catch((err) => {
          console.error('Erreur lors de l’ajout des fichiers:', err);
          res.status(500).json({ error: 'Erreur lors de l’ajout des fichiers' });
        });
    }
  );
});

// ✅ Route DELETE : Supprimer un rôle
app.delete('/api/applications/:applicationId/roles/:roleId', (req, res) => {
  const { applicationId, roleId } = req.params;

  const deleteFiles = 'DELETE FROM fichiers WHERE role_id = ?';
  db.query(deleteFiles, [roleId], (err) => {
    if (err) {
      console.error('Erreur suppression fichiers :', err);
      return res.status(500).json({ message: 'Erreur suppression fichiers' });
    }

    const deleteRole = 'DELETE FROM roles WHERE id = ? AND application_id = ?';
    db.query(deleteRole, [roleId, applicationId], (err) => {
      if (err) {
        console.error('Erreur suppression rôle :', err);
        return res.status(500).json({ message: 'Erreur suppression rôle' });
      }

      res.json({ message: 'Rôle supprimé avec ses fichiers.' });
    });
  });
});

// ✅ Route DELETE : Supprimer un fichier d’un rôle
app.delete('/api/applications/:applicationId/roles/:roleId/files/:fileIndex', (req, res) => {
  const { roleId, fileIndex } = req.params;

  const getFile = 'SELECT id FROM fichiers WHERE role_id = ? LIMIT 1 OFFSET ?';
  db.query(getFile, [roleId, parseInt(fileIndex)], (err, results) => {
    if (err || results.length === 0) {
      return res.status(404).json({ message: 'Fichier non trouvé' });
    }

    const fileId = results[0].id;

    const deleteFile = 'DELETE FROM fichiers WHERE id = ?';
    db.query(deleteFile, [fileId], (err) => {
      if (err) {
        return res.status(500).json({ message: 'Erreur suppression fichier' });
      }

      res.json({ message: 'Fichier supprimé' });
    });
  });
});

// ✅ Route GET : Récupérer les rôles d’une application
app.get('/api/applications/:applicationId/roles', (req, res) => {
  const applicationId = req.params.applicationId;

  const queryRoles = 'SELECT * FROM roles WHERE application_id = ?';

  db.query(queryRoles, [applicationId], (err, rolesResults) => {
    if (err) {
      console.error('Erreur lors de la récupération des rôles :', err);
      return res.status(500).json({ message: 'Erreur lors du chargement des rôles' });
    }

    if (rolesResults.length === 0) {
      return res.status(404).json({ message: 'Aucun rôle trouvé pour cette application.' });
    }

    const rolesWithFiles = [];
    let rolesProcessed = 0;

    rolesResults.forEach((role) => {
      const queryFiles = 'SELECT nom_fichier FROM fichiers WHERE role_id = ?';

      db.query(queryFiles, [role.id], (err, filesResults) => {
        if (err) {
          console.error('Erreur lors de la récupération des fichiers :', err);
          return res.status(500).json({ message: 'Erreur lors du chargement des fichiers' });
        }

        role.files = filesResults;
        rolesWithFiles.push(role);
        rolesProcessed++;

        if (rolesProcessed === rolesResults.length) {
          res.json(rolesWithFiles);
        }
      });
    });
  });
});

// ✅ Route POST : Enregistrer une demande d'accès
app.post('/api/access_requests', upload.single('file_demande'), (req, res) => {
  console.log('📥 Données reçues pour demande d\'accès :', {
    body: req.body,
    file: req.file ? { filename: req.file.filename, size: req.file.size } : 'Aucun fichier'
  });

  const {
    application_id,
    utilisateur,
    nom,
    email,
    justification,
    date_debut,
    date_fin,
    date_fin_type,
    poste,
    service,
    directeur,
    societe,
    selected_rows,
    user_id,
  } = req.body;

  const requiredFields = { application_id, utilisateur, nom, email, justification, date_debut, date_fin_type };
  const missingFields = Object.keys(requiredFields).filter(key => !requiredFields[key]);
  if (missingFields.length > 0) {
    console.error('❌ Champs manquants :', missingFields);
    return res.status(400).json({ error: `Champs obligatoires manquants : ${missingFields.join(', ')}.` });
  }

  db.query('SELECT id, workflow_id FROM applications WHERE id = ?', [application_id], (err, appRows) => {
    if (err) {
      console.error('❌ Erreur vérif application :', err.message, err.stack);
      return res.status(500).json({ error: 'Erreur serveur lors de la vérification de l\'application.', details: err.message });
    }

    if (appRows.length === 0) {
      console.error('❌ Application invalide :', application_id);
      return res.status(400).json({ error: 'Application invalide.' });
    }

    const { workflow_id } = appRows[0];

    if (user_id) {
      db.query('SELECT id FROM users WHERE id = ?', [user_id], (err, userRows) => {
        if (err) {
          console.error('❌ Erreur vérif utilisateur :', err.message, err.stack);
          return res.status(500).json({ error: 'Erreur serveur lors de la vérification de l\'utilisateur.', details: err.message });
        }

        if (userRows.length === 0) {
          console.error('❌ Utilisateur invalide :', user_id);
          return res.status(400).json({ error: 'Utilisateur invalide.' });
        }

        insertRequest(workflow_id);
      });
    } else {
      insertRequest(workflow_id);
    }

    function insertRequest(workflow_id) {
      let parsedSelectedRows = null;
      if (selected_rows) {
        try {
          parsedSelectedRows = JSON.parse(selected_rows);
        } catch (err) {
          console.error('❌ Erreur JSON selected_rows :', err.message, selected_rows);
          return res.status(400).json({ error: 'Format JSON invalide pour selected_rows.', details: err.message });
        }
      }

      const fileDemandePath = req.file ? `/uploads/${req.file.filename}` : '';

      const insertQuery = `
        INSERT INTO access_requests (
          application_id, utilisateur, nom, email, justification, date_debut, date_fin, date_fin_type,
          poste, service, directeur, societe, file_demande, selected_rows, user_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
      `;
      const values = [
        application_id,
        utilisateur,
        nom,
        email,
        justification,
        date_debut,
        date_fin || null,
        date_fin_type,
        poste || '',
        service || '',
        directeur || '',
        societe || '',
        fileDemandePath,
        parsedSelectedRows ? JSON.stringify(parsedSelectedRows) : null,
        user_id || null,
      ];

      db.query(insertQuery, values, (err, result) => {
        if (err) {
          console.error('❌ Erreur insertion demande :', err.message, err.stack, { query: insertQuery, values });
          return res.status(500).json({ error: 'Erreur lors de l\'insertion de la demande.', details: err.message });
        }

        // Récupérer l'ordre de la première étape du workflow
        const getFirstStepQuery = `
          SELECT ordre, id
          FROM etapes
          WHERE workflow_id = ?
          ORDER BY ordre ASC
          LIMIT 1
        `;
        db.query(getFirstStepQuery, [workflow_id], (stepErr, stepResults) => {
          if (stepErr) {
            console.error('❌ Erreur récupération première étape :', stepErr.message);
            return res.status(500).json({ error: 'Erreur lors de la récupération de l\'étape.', details: stepErr.message });
          }

          const ordre = stepResults.length > 0 ? stepResults[0].ordre : 1;
          const current_step_id = stepResults.length > 0 ? stepResults[0].id : null;

          // Insérer l'état initial dans request_status
          const statusQuery = `
            INSERT INTO request_status (request_id, etat, ordre, responsable, commentaire_responsable, created_at)
            VALUES (?, ?, ?, ?, ?, NOW())
          `;
          db.query(statusQuery, [result.insertId, 'En attente', ordre, null, null], (statusErr) => {
            if (statusErr) {
              console.error('❌ Erreur insertion statut :', statusErr.message);
              return res.status(500).json({ error: 'Erreur lors de l\'insertion du statut.', details: statusErr.message });
            }

            // Mettre à jour current_step_id dans access_requests
            if (current_step_id) {
              db.query(
                'UPDATE access_requests SET current_step_id = ? WHERE id = ?',
                [current_step_id, result.insertId],
                (updateErr) => {
                  if (updateErr) {
                    console.error('❌ Erreur mise à jour current_step_id :', updateErr.message);
                  }
                }
              );
            }

            console.log('✅ Demande insérée, ID :', result.insertId);
            res.status(201).json({ message: '✅ Demande enregistrée avec succès', id: result.insertId });
          });
        });
      });
    }
  });
});

// ✅ Route GET : Récupérer les demandes d’accès pour une application
app.get('/access_requests/:application_id', (req, res) => {
  const applicationId = req.params.application_id;

  const query = `
    SELECT 
      ar.id, ar.application_id, ar.utilisateur, ar.nom, ar.email, ar.justification, 
      ar.date_debut, ar.date_fin, ar.file_demande,
      ar.current_step_id, ar.last_responsable, ar.commentaire_responsable,
      COALESCE(rs.etat, 'En attente') AS etat, 
      COALESCE(rs.ordre, (SELECT MIN(ordre) FROM etapes WHERE workflow_id = a.workflow_id)) AS ordre,
      rs.responsable AS status_responsable, 
      rs.commentaire_responsable AS status_commentaire
    FROM access_requests ar
    LEFT JOIN request_status rs ON ar.id = rs.request_id
    JOIN applications a ON ar.application_id = a.id
    WHERE ar.application_id = ?
    ORDER BY COALESCE(rs.created_at, ar.created_at) DESC
  `;

  db.query(query, [applicationId], (err, results) => {
    if (err) {
      console.error('❌ Erreur lors de la récupération des demandes d\'accès :', err.message, err.stack);
      return res.status(500).json({ error: 'Erreur serveur', details: err.message });
    }

    console.log('✅ Demandes récupérées:', results.length);
    res.json(results);
  });
});

// ✅ Route PUT : Mettre à jour une demande d'accès
app.put('/api/access_requests/:id', (req, res) => {
  const { id } = req.params;
  const { current_step_id, last_responsable, commentaire_responsable, etat, ordre } = req.body;

  // Validation des états autorisés
  if (etat && !['En attente', 'Validée', 'Rejetée'].includes(etat)) {
    return res.status(400).json({ error: 'État invalide. Les états autorisés sont : En attente, Validée, Rejetée.' });
  }

  // Vérifier si l'étape existe (si current_step_id est fourni)
  if (current_step_id) {
    db.query('SELECT id FROM etapes WHERE id = ?', [current_step_id], (err, results) => {
      if (err) {
        console.error('❌ Erreur vérification étape :', err.message);
        return res.status(500).json({ error: 'Erreur serveur lors de la vérification de l\'étape.' });
      }
      if (results.length === 0) {
        return res.status(400).json({ error: 'Étape invalide.' });
      }
      updateRequest();
    });
  } else {
    updateRequest();
  }

  function updateRequest() {
    // Mettre à jour access_requests
    const updateAccessQuery = `
      UPDATE access_requests
      SET 
        current_step_id = COALESCE(?, current_step_id),
        last_responsable = COALESCE(?, last_responsable),
        commentaire_responsable = COALESCE(?, commentaire_responsable)
      WHERE id = ?
    `;
    const accessValues = [
      current_step_id ? parseInt(current_step_id) : null,
      last_responsable || null,
      commentaire_responsable || null,
      id,
    ];

    db.query(updateAccessQuery, accessValues, (err, result) => {
      if (err) {
        console.error('❌ Erreur mise à jour demande :', err.message, err.stack);
        return res.status(500).json({ error: 'Erreur lors de la mise à jour de la demande.', details: err.message });
      }
      if (result.affectedRows === 0) {
        return res.status(404).json({ error: 'Demande non trouvée.' });
      }

      // Mettre à jour ou insérer dans request_status
      if (etat || ordre) {
        const statusQuery = `
          INSERT INTO request_status (request_id, etat, ordre, responsable, commentaire_responsable, created_at)
          VALUES (?, ?, ?, ?, ?, NOW())
          ON DUPLICATE KEY UPDATE 
            etat = VALUES(etat),
            ordre = VALUES(ordre),
            responsable = VALUES(responsable),
            commentaire_responsable = VALUES(commentaire_responsable),
            created_at = CURRENT_TIMESTAMP
        `;
        const statusValues = [
          id,
          etat || 'En attente',
          ordre ? parseInt(ordre) : 1,
          last_responsable || null,
          commentaire_responsable || null,
        ];

        db.query(statusQuery, statusValues, (statusErr) => {
          if (statusErr) {
            console.error('❌ Erreur mise à jour statut :', statusErr.message);
            return res.status(500).json({ error: 'Erreur lors de la mise à jour du statut.', details: statusErr.message });
          }
          res.json({ message: '✅ Demande mise à jour avec succès' });
        });
      } else {
        res.json({ message: '✅ Demande mise à jour avec succès' });
      }
    });
  }
});

// ✅ Route DELETE : Supprimer une demande d'accès
app.delete('/api/access_requests/:id', (req, res) => {
  const { id } = req.params;

  db.query('SELECT file_demande FROM access_requests WHERE id = ?', [id], (err, results) => {
    if (err) {
      console.error('❌ Erreur récupération fichiers :', err.message, err.stack);
      return res.status(500).json({ error: 'Erreur serveur lors de la récupération des fichiers.', details: err.message });
    }

    if (results.length === 0) {
      return res.status(404).json({ error: 'Demande non trouvée.' });
    }

    const { file_demande } = results[0];
    const deleteQuery = 'DELETE FROM access_requests WHERE id = ?';
    db.query(deleteQuery, [id], (err, result) => {
      if (err) {
        console.error('❌ Erreur suppression demande :', err.message, err.stack);
        return res.status(500).json({ error: 'Erreur lors de la suppression de la demande.', details: err.message });
      }

      // La suppression en cascade dans request_status est gérée par FOREIGN KEY
      if (file_demande) {
        const filePath = path.join(process.cwd(), file_demande.replace(/^\/Uploads\//, 'uploads/'));
        fs.unlink(filePath, err => {
          if (err) console.error('❌ Erreur suppression fichier :', err.message);
        });
      }

      res.json({ message: '✅ Demande supprimée avec succès' });
    });
  });
});

// ✅ Route DELETE : Supprimer un workflow
app.delete('/api/workflows/:id', (req, res) => {
  const workflowId = req.params.id;

  const deleteEtapesQuery = 'DELETE FROM etapes WHERE workflow_id = ?';
  db.query(deleteEtapesQuery, [workflowId], (err) => {
    if (err) {
      console.error('Erreur lors de la suppression des étapes:', err);
      return res.status(500).json({ message: 'Erreur lors de la suppression des étapes.' });
    }

    const deleteWorkflowQuery = 'DELETE FROM workflows WHERE id = ?';
    db.query(deleteWorkflowQuery, [workflowId], (err) => {
      if (err) {
        console.error('Erreur lors de la suppression du workflow:', err);
        return res.status(500).json({ message: 'Erreur lors de la suppression du workflow.' });
      }

      return res.status(200).json({ message: 'Workflow et ses étapes supprimés avec succès.' });
    });
  });
});

// ✅ Route POST : Ajouter un workflow
app.post('/api/workflows', (req, res) => {
  const { nom } = req.body;

  if (!nom) {
    return res.status(400).json({ message: 'Le nom du workflow est requis.' });
  }

  const query = 'INSERT INTO workflows (nom) VALUES (?)';
  db.query(query, [nom], (err, result) => {
    if (err) {
      console.error('Erreur lors de l\'ajout du workflow :', err);
      return res.status(500).json({ message: 'Erreur serveur' });
    }
    res.status(201).json({ id: result.insertId, nom });
  });
});

// ✅ Route GET : Récupérer tous les workflows
app.get('/api/workflows', (req, res) => {
  const query = 'SELECT id, nom FROM workflows';
  db.query(query, (err, results) => {
    if (err) {
      console.error('❌ Erreur lors de la récupération des workflows :', err.message);
      return res.status(500).json({ error: 'Erreur serveur' });
    }
    res.json(results);
  });
});

// ✅ Route POST : Ajouter une étape à un workflow
app.post('/api/workflows/add-etape', (req, res) => {
  const { workflow_id, nomEtape, responsable, ordre } = req.body;

  if (!workflow_id || !nomEtape || !responsable || !ordre) {
    return res.status(400).json({ message: 'Tous les champs sont requis.' });
  }

  const query = 'INSERT INTO etapes (workflow_id, nom_etape, responsable, ordre) VALUES (?, ?, ?, ?)';
  db.query(query, [workflow_id, nomEtape, responsable, ordre], (err, result) => {
    if (err) {
      console.error('Erreur lors de l\'ajout de l\'étape :', err.message);
      return res.status(500).json({ message: 'Erreur serveur' });
    }
    res.status(201).json({ id: result.insertId, workflow_id, nomEtape, responsable, ordre });
  });
});

// ✅ Route DELETE : Supprimer une étape
app.delete('/api/workflows/delete-etape/:id', (req, res) => {
  const etapeId = req.params.id;

  const query = 'DELETE FROM etapes WHERE id = ?';
  db.query(query, [etapeId], (err, result) => {
    if (err) {
      console.error('Erreur lors de la suppression de l\'étape :', err.message);
      return res.status(500).json({ message: 'Erreur serveur' });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Étape non trouvée.' });
    }

    res.status(200).json({ message: 'Étape supprimée avec succès.' });
  });
});

// ✅ Route GET : Récupérer les étapes d’un workflow
app.get('/workflow/:id/etapes', (req, res) => {
  const workflowId = req.params.id;

  const query = `
    SELECT w.id AS workflow_id, w.nom AS workflow, e.id, e.nom_etape, e.responsable, e.ordre
    FROM workflows w
    LEFT JOIN etapes e ON w.id = e.workflow_id
    WHERE w.id = ?
    ORDER BY e.ordre ASC
  `;

  db.query(query, [workflowId], (err, results) => {
    if (err) {
      console.error('❌ Erreur lors de la récupération des étapes :', err.message, err.stack);
      return res.status(500).json({ error: 'Erreur serveur', details: err.message });
    }

    if (results.length === 0) {
      return res.status(404).json({ error: 'Workflow non trouvé' });
    }

    const workflow = results[0].workflow;
    const workflow_id = results[0].workflow_id;
    const etapes = results
      .filter(row => row.id !== null) // Exclure les lignes sans étapes
      .map(row => ({
        id: row.id,
        nom_etape: row.nom_etape,
        responsable: row.responsable,
        ordre: row.ordre,
      }));

    res.json({ workflow_id, workflow, etapes });
  });
});

// ✅ Route POST : Ajouter un workflow à une application
app.post('/api/applications/add-workflow', (req, res) => {
  const { appId, workflowNom } = req.body;

  const getWorkflowIdQuery = 'SELECT id FROM workflows WHERE nom = ?';
  db.query(getWorkflowIdQuery, [workflowNom], (err, results) => {
    if (err) {
      console.error('❌ Erreur lors de la récupération du workflow :', err.message);
      return res.status(500).json({ error: 'Erreur serveur lors de la récupération du workflow' });
    }

    if (results.length === 0) {
      return res.status(404).json({ error: 'Workflow non trouvé' });
    }

    const workflowId = results[0].id;

    const updateAppQuery = 'UPDATE applications SET workflow_id = ? WHERE id = ?';
    db.query(updateAppQuery, [workflowId, appId], (err, updateResult) => {
      if (err) {
        console.error('❌ Erreur lors de la mise à jour de l\'application :', err.message);
        return res.status(500).json({ error: 'Erreur serveur lors de la mise à jour' });
      }

      res.json({ message: 'Workflow ajouté à l\'application avec succès', workflowId });
    });
  });
});

// ✅ Route DELETE : Supprimer le workflow d’une application
app.delete('/api/applications/:appId/remove-workflow', (req, res) => {
  const { appId } = req.params;

  const updateAppQuery = 'UPDATE applications SET workflow_id = NULL WHERE id = ?';
  db.query(updateAppQuery, [appId], (err, result) => {
    if (err) {
      console.error('❌ Erreur lors de la suppression du workflow :', err.message);
      return res.status(500).json({ error: 'Erreur serveur lors de la suppression du workflow' });
    }

    res.json({ message: 'Workflow supprimé de l\'application avec succès' });
  });
});

// ✅ Route POST : Mettre à jour les statistiques (utilisateurs)
app.post('/api/statistiques/update-total', (req, res) => {
  const { total_utilisateurs } = req.body;

  const updateQuery = `
    UPDATE statistiques
    SET total_utilisateurs = ?
    WHERE id = 1
  `;

  db.query(updateQuery, [total_utilisateurs], (err, result) => {
    if (err) {
      console.error('❌ Erreur mise à jour statistique :', err.message);
      return res.status(500).json({ error: 'Erreur serveur mise à jour statistique' });
    }

    res.status(200).json({ message: '✅ Total des utilisateurs mis à jour avec succès' });
  });
});

// ✅ Route GET : Récupérer les statistiques
app.get('/api/statistics', (req, res) => {
  const query = 'SELECT total_utilisateurs, total_applications FROM statistiques LIMIT 1';

  db.query(query, (err, result) => {
    if (err) {
      console.error('Erreur de récupération des données:', err);
      return res.status(500).json({ error: 'Erreur interne du serveur' });
    }

    const data = result[0];
    res.json({
      total_utilisateurs: data.total_utilisateurs || 0,
      total_applications: data.total_applications || 0,
    });
  });
});

// ✅ Route POST : Mettre à jour les statistiques (applications)
app.post('/api/statistiques/update-total-applications', (req, res) => {
  const { total_applications } = req.body;

  const updateQuery = `
    UPDATE statistiques
    SET total_applications = ?
    WHERE id = 1
  `;

  db.query(updateQuery, [total_applications], (err, result) => {
    if (err) {
      console.error('❌ Erreur mise à jour statistique applications :', err.message);
      return res.status(500).json({ error: 'Erreur serveur mise à jour statistique' });
    }

    res.status(200).json({ message: '✅ Total des applications mis à jour avec succès' });
  });
});

// ✅ Route GET : Récupérer toutes les applications
app.get("/applications", (req, res) => {
  const query = `
    SELECT id, nom, imageSrc, description, workflow_id
    FROM applications
  `;

  db.query(query, (err, results) => {
    if (err) {
      console.error("Erreur lors de la récupération des applications :", err);
      return res.status(500).json({ error: "Erreur serveur" });
    }

    if (results.length === 0) {
      return res.status(404).json({ error: "Aucune application trouvée" });
    }

    res.json(results);
  });
});

// ✅ Route GET : Récupérer les demandes pour le responsable connecté
app.get('/demandes/responsable', (req, res) => {
  const responsable = req.user.name;
  console.log('📥 Récupération des demandes pour responsable :', responsable);

  const query = `
    SELECT 
      ar.id, ar.application_id, ar.utilisateur, ar.nom, ar.email, 
      ar.justification, ar.date_debut, ar.date_fin, ar.date_fin_type, 
      ar.poste, ar.service, ar.directeur, ar.societe, ar.file_demande, 
      ar.selected_rows, ar.user_id, ar.created_at,
      COALESCE(rs.etat, 'En attente') AS etat, 
      COALESCE(rs.ordre, (SELECT MIN(ordre) FROM etapes WHERE workflow_id = a.workflow_id)) AS ordre,
      rs.responsable AS status_responsable, 
      rs.commentaire_responsable AS status_commentaire
    FROM access_requests ar
    JOIN applications a ON ar.application_id = a.id
    JOIN etapes e ON a.workflow_id = e.workflow_id
    LEFT JOIN request_status rs ON ar.id = rs.request_id
    WHERE e.responsable = ?
    ORDER BY COALESCE(rs.created_at, ar.created_at) DESC
  `;

  db.query(query, [responsable], (err, results) => {
    if (err) {
      console.error('❌ Erreur lors de la récupération des demandes :', err.message, err.stack);
      return res.status(500).json({ error: 'Erreur serveur', details: err.message });
    }
    console.log('📊 Résultats de la requête :', results.length, 'demandes trouvées');
    res.json(results);
  });
});

// ✅ Route PUT : Mettre à jour l’état d’une demande
app.put('/demandes/:id', (req, res) => {
  const { id } = req.params;
  const { etat, ordre, responsable, commentaire_responsable } = req.body;
  if (!['En attente', 'Validée', 'Rejetée'].includes(etat)) {
    return res.status(400).json({ error: 'État invalide.' });
  }

  const statusQuery = `
    INSERT INTO request_status (request_id, etat, ordre, responsable, commentaire_responsable, created_at)
    VALUES (?, ?, ?, ?, ?, NOW())
    ON DUPLICATE KEY UPDATE 
      etat = VALUES(etat),
      ordre = VALUES(ordre),
      responsable = VALUES(responsable),
      commentaire_responsable = VALUES(commentaire_responsable),
      created_at = CURRENT_TIMESTAMP
  `;
  db.query(statusQuery, [id, etat, ordre, responsable, commentaire_responsable], (err, result) => {
    if (err) {
      console.error('❌ Erreur mise à jour statut :', err.message, err.stack);
      return res.status(500).json({ error: 'Erreur serveur', details: err.message });
    }
    res.json({ message: 'Demande mise à jour' });
  });
});



// ✅ Route PUT : Mettre à jour l’état d’une demande
app.put('/demandes/:id', (req, res) => {
  const { id } = req.params;
  const { etat, ordre, commentaire_responsable } = req.body;
  const responsable = req.user.name; // Nom du responsable connecté

  // Validation de l'état
  if (!['En attente', 'Validée', 'Rejetée'].includes(etat)) {
    return res.status(400).json({ error: 'État invalide.' });
  }

  // Vérifier si la demande existe et récupérer les informations nécessaires
  db.query(
    `SELECT ar.application_id, ar.current_step_id, a.workflow_id
     FROM access_requests ar
     JOIN applications a ON ar.application_id = a.id
     WHERE ar.id = ?`,
    [id],
    (err, results) => {
      if (err) {
        console.error('❌ Erreur vérification demande :', err.message, err.stack);
        return res.status(500).json({ error: 'Erreur serveur', details: err.message });
      }
      if (results.length === 0) {
        return res.status(404).json({ error: 'Demande non trouvée.' });
      }

      const { application_id, current_step_id, workflow_id } = results[0];

      // Mettre à jour ou insérer le statut de la demande courante
      const statusQuery = `
        INSERT INTO request_status (request_id, etat, ordre, responsable, commentaire_responsable, created_at)
        VALUES (?, ?, ?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE 
          etat = VALUES(etat),
          responsable = VALUES(responsable),
          commentaire_responsable = VALUES(commentaire_responsable),
          created_at = CURRENT_TIMESTAMP
      `;
      db.query(statusQuery, [id, etat, ordre, responsable, commentaire_responsable], (err) => {
        if (err) {
          console.error('❌ Erreur mise à jour statut :', err.message, err.stack);
          return res.status(500).json({ error: 'Erreur serveur', details: err.message });
        }

        // Mettre à jour last_responsable et commentaire_responsable dans access_requests
        db.query(
          `UPDATE access_requests 
           SET last_responsable = ?, commentaire_responsable = ?
           WHERE id = ?`,
          [responsable, commentaire_responsable, id],
          (err) => {
            if (err) {
              console.error('❌ Erreur mise à jour access_requests :', err.message);
              return res.status(500).json({ error: 'Erreur serveur', details: err.message });
            }

            // Si la demande est validée, passer à l'étape suivante
            if (etat === 'Validée') {
              // Récupérer l'étape suivante
              db.query(
                `SELECT id, ordre, responsable
                 FROM etapes
                 WHERE workflow_id = ? AND ordre > ?
                 ORDER BY ordre ASC
                 LIMIT 1`,
                [workflow_id, ordre],
                (err, nextStepResults) => {
                  if (err) {
                    console.error('❌ Erreur récupération étape suivante :', err.message);
                    return res.status(500).json({ error: 'Erreur serveur', details: err.message });
                  }

                  if (nextStepResults.length > 0) {
                    const nextStep = nextStepResults[0];
                    // Mettre à jour current_step_id dans access_requests
                    db.query(
                      `UPDATE access_requests 
                       SET current_step_id = ?
                       WHERE id = ?`,
                      [nextStep.id, id],
                      (err) => {
                        if (err) {
                          console.error('❌ Erreur mise à jour current_step_id :', err.message);
                          return res.status(500).json({ error: 'Erreur serveur', details: err.message });
                        }

                        // Insérer le statut "En attente" pour l'étape suivante
                        db.query(
                          `INSERT INTO request_status (request_id, etat, ordre, responsable, created_at)
                           VALUES (?, ?, ?, ?, NOW())`,
                          [id, 'En attente', nextStep.ordre, null, nextStep.responsable],
                          (err) => {
                            if (err) {
                              console.error('❌ Erreur insertion statut étape suivante :', err.message);
                              return res.status(500).json({ error: 'Erreur serveur', details: err.message });
                            }
                            res.json({ message: 'Demande validée et passée à l’étape suivante.' });
                          }
                        );
                      }
                    );
                  } else {
                    // Aucune étape suivante : la demande est complètement validée
                    res.json({ message: 'Demande validée (workflow terminé).' });
                  }
                }
              );
            } else {
              // Pour "Rejetée" ou "En attente", simplement retourner la réponse
              res.json({ message: `Demande mise à jour avec l'état ${etat}.` });
            }
          }
        );
      });
    }
  );
});
// Route PUT: Update request status
app.put('/demandes/:id', upload.single('file_reponse'), (req, res) => {
  const { id } = req.params;
  const { etat, ordre, commentaire_responsable } = req.body;
  const responsable = req.user.name;
  const file_reponse = req.file ? `/Uploads/${req.file.filename}` : null;

  // Validation de l'état
  if (!['En attente', 'Validée', 'Rejetée'].includes(etat)) {
    return res.status(400).json({ error: 'État invalide.' });
  }

  if (!commentaire_responsable) {
    return res.status(400).json({ error: 'Un commentaire est requis.' });
  }

  // Vérifier si la demande existe et récupérer les informations nécessaires
  db.query(
    `SELECT ar.application_id, ar.current_step_id, a.workflow_id
     FROM access_requests ar
     JOIN applications a ON ar.application_id = a.id
     WHERE ar.id = ?`,
    [id],
    (err, results) => {
      if (err) {
        console.error('❌ Erreur vérification demande :', err.message, err.stack);
        return res.status(500).json({ error: 'Erreur serveur', details: err.message });
      }
      if (results.length === 0) {
        return res.status(404).json({ error: 'Demande non trouvée.' });
      }

      const { application_id, current_step_id, workflow_id } = results[0];

      // Mettre à jour ou insérer le statut de la demande courante
      const statusQuery = `
        INSERT INTO request_status (request_id, etat, ordre, responsable, commentaire_responsable, created_at)
        VALUES (?, ?, ?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE 
          etat = VALUES(etat),
          responsable = VALUES(responsable),
          commentaire_responsable = VALUES(commentaire_responsable),
          created_at = CURRENT_TIMESTAMP
      `;
      db.query(statusQuery, [id, etat, ordre, responsable, commentaire_responsable], (err) => {
        if (err) {
          console.error('❌ Erreur mise à jour statut :', err.message, err.stack);
          return res.status(500).json({ error: 'Erreur serveur', details: err.message });
        }

        // Mettre à jour access_requests avec last_responsable, commentaire_responsable, et file_reponse
        const updateAccessQuery = `
          UPDATE access_requests 
          SET last_responsable = ?, commentaire_responsable = ?, file_reponse = COALESCE(?, file_reponse)
          WHERE id = ?
        `;
        db.query(updateAccessQuery, [responsable, commentaire_responsable, file_reponse, id], (err) => {
          if (err) {
            console.error('❌ Erreur mise à jour access_requests :', err.message);
            return res.status(500).json({ error: 'Erreur serveur', details: err.message });
          }

          // Si la demande est validée, passer à l'étape suivante
          if (etat === 'Validée') {
            // Récupérer l'étape suivante
            db.query(
              `SELECT id, ordre, responsable
               FROM etapes
               WHERE workflow_id = ? AND ordre > ?
               ORDER BY ordre ASC
               LIMIT 1`,
              [workflow_id, ordre],
              (err, nextStepResults) => {
                if (err) {
                  console.error('❌ Erreur récupération étape suivante :', err.message);
                  return res.status(500).json({ error: 'Erreur serveur', details: err.message });
                }

                if (nextStepResults.length > 0) {
                  const nextStep = nextStepResults[0];
                  // Mettre à jour current_step_id dans access_requests
                  db.query(
                    `UPDATE access_requests 
                     SET current_step_id = ?
                     WHERE id = ?`,
                    [nextStep.id, id],
                    (err) => {
                      if (err) {
                        console.error('❌ Erreur mise à jour current_step_id :', err.message);
                        return res.status(500).json({ error: 'Erreur serveur', details: err.message });
                      }

                      // Insérer le statut "En attente" pour l'étape suivante
                      db.query(
                        `INSERT INTO request_status (request_id, etat, ordre, responsable, created_at)
                         VALUES (?, ?, ?, ?, NOW())`,
                        [id, 'En attente', nextStep.ordre, null],
                        (err) => {
                          if (err) {
                            console.error('❌ Erreur insertion statut étape suivante :', err.message);
                            return res.status(500).json({ error: 'Erreur serveur', details: err.message });
                          }
                          res.json({ message: 'Demande validée et passée à l’étape suivante.' });
                        }
                      );
                    }
                  );
                } else {
                  // Aucune étape suivante : la demande est complètement validée
                  res.json({ message: 'Demande validée (workflow terminé).' });
                }
              }
            );
          } else {
            // Pour "Rejetée" ou "En attente"
            res.json({ message: `Demande mise à jour avec l'état ${etat}.` });
          }
        });
      });
    }
  );
});


// 🚀 Lancer le serveur
app.listen(port, () => {
  console.log(`🚀 Serveur lancé : http://localhost:${port}`);
});




