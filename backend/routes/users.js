app.get("/access_requests/:application_id", async (req, res) => {
  const { application_id } = req.params;
  const { user_id } = req.query;

  // Vérifier la présence de user_id
  if (!user_id) {
    return res.status(400).json({ error: "user_id requis" });
  }

  try {
    // Nettoyer les doublons dans access_statut
    await new Promise((resolve, reject) => {
      db.query(
        `
        DELETE ast1 FROM access_statut ast1
        INNER JOIN access_statut ast2
        WHERE ast1.request_id = ast2.request_id
        AND ast1.ordre = ast2.ordre
        AND ast1.id > ast2.id
        `,
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });

    // Récupérer la première étape du workflow
    const firstStepQuery = `
      SELECT e.id, e.responsable, e.ordre
      FROM etapes e
      JOIN applications a ON a.workflow_id = e.workflow_id
      WHERE a.id = ? AND e.ordre = 1
      LIMIT 1
    `;
    const [firstStep] = await new Promise((resolve, reject) => {
      db.query(firstStepQuery, [application_id], (err, results) => {
        if (err) reject(err);
        else resolve(results);
      });
    });

    // Initialiser les nouvelles demandes dans access_statut
    if (firstStep) {
      // Supprimer les enregistrements incorrects pour les demandes en attente
      const cleanStatutQuery = `
        DELETE FROM access_statut
        WHERE request_id IN (
          SELECT id FROM access_requests
          WHERE application_id = ? AND user_id = ? AND etat = 'En attente'
        ) AND ordre = ? AND etat != 'En attente'
      `;
      await new Promise((resolve, reject) => {
        db.query(cleanStatutQuery, [application_id, user_id, firstStep.ordre], (err) => {
          if (err) reject(err);
          else resolve();
        });
      });

      // Insérer les enregistrements pour les demandes en attente
      const initStatutQuery = `
        INSERT IGNORE INTO access_statut (request_id, ordre, responsable, etat)
        SELECT ar.id, ?, ?, 'En attente'
        FROM access_requests ar
        LEFT JOIN access_statut ast ON ar.id = ast.request_id AND ast.ordre = ?
        WHERE ar.application_id = ? AND ar.user_id = ? AND ar.etat = 'En attente' AND ast.id IS NULL
      `;
      await new Promise((resolve, reject) => {
        db.query(
          initStatutQuery,
          [firstStep.ordre, firstStep.responsable, firstStep.ordre, application_id, user_id],
          (err, result) => {
            if (err) reject(err);
            console.log(`Initialisé ${result.affectedRows} demandes dans access_statut`);
            resolve();
          }
        );
      });

      // Mettre à jour current_step_id dans access_requests
      const updateStepQuery = `
        UPDATE access_requests ar
        LEFT JOIN access_statut ast ON ar.id = ast.request_id AND ast.ordre = ?
        SET ar.current_step_id = ?
        WHERE ar.application_id = ? AND ar.user_id = ? AND ar.etat = 'En attente' AND ast.id IS NOT NULL
      `;
      await new Promise((resolve, reject) => {
        db.query(
          updateStepQuery,
          [firstStep.ordre, firstStep.id, application_id, user_id],
          (err) => {
            if (err) reject(err);
            else resolve();
          }
        );
      });
    }

    // Requête SQL pour récupérer les demandes et leurs statuts
    const query = `
      SELECT 
        ar.id, ar.utilisateur, ar.nom, ar.email, 
        ar.justification, ar.date_debut, ar.date_fin, ar.file_demande, 
        ar.current_step_id, ar.etat AS request_etat, a.workflow_id,
        ast.ordre, ast.responsable, ast.etat AS statut_etat, 
        ast.file_reponse, ast.commentaire_responsable, a.nom AS application_name,
        ar.nom AS user_name
      FROM access_requests ar
      JOIN applications a ON ar.application_id = a.id
      LEFT JOIN access_statut ast ON ar.id = ast.request_id
      WHERE ar.application_id = ? AND ar.user_id = ?
      ORDER BY ar.id, ast.ordre ASC
    `;

    // Exécuter la requête
    const results = await new Promise((resolve, reject) => {
      db.query(query, [application_id, user_id], (err, results) => {
        if (err) reject(err);
        else resolve(results);
      });
    });

    console.log(`📊 Résultats de la requête : ${results.length} demandes trouvées`);

    if (results.length === 0) {
      return res.status(404).json({ error: "Aucune demande d'accès trouvée" });
    }

    // Formater les résultats
    const cleanedResults = results.map((req) => ({
      id: req.id,
      utilisateur: req.utilisateur,
      nom: req.nom,
      email: req.email,
      justification: req.justification,
      date_debut: req.date_debut ? new Date(req.date_debut).toISOString().split("T")[0] : null,
      date_fin: req.date_fin ? new Date(req.date_fin).toISOString().split("T")[0] : null,
      file_demande: req.file_demande,
      current_step_id: req.current_step_id,
      request_etat: req.request_etat,
      workflow_id: req.workflow_id,
      ordre: req.ordre || 1,
      responsable: req.responsable || null,
      statut_etat: req.statut_etat || "En attente",
      file_reponse: req.file_reponse || null,
      commentaire_responsable: req.commentaire_responsable || null,
      application_name: req.application_name,
      user_name: req.user_name,
    }));

    console.log(`📊 Résultats envoyés au frontend :`, cleanedResults);
    res.json(cleanedResults);
  } catch (err) {
    console.error("Erreur lors de la récupération des demandes :", err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// Route POST: Action sur une demande (valider/rejeter)
app.post("/access_requests/:requestId/action", async (req, res) => {
  const { requestId } = req.params;
  const { step_id, responsable, action, commentaire } = req.body;

  // Vérifier les paramètres
  if (!step_id || !responsable || !["valider", "rejeter"].includes(action)) {
    return res.status(400).json({ error: "step_id, responsable, et action requis" });
  }

  try {
    // Vérifier l'étape actuelle de la demande
    const requestQuery = `
      SELECT current_step_id, application_id, etat
      FROM access_requests
      WHERE id = ?
    `;
    const [request] = await new Promise((resolve, reject) => {
      db.query(requestQuery, [requestId], (err, results) => {
        if (err) reject(err);
        else resolve(results);
      });
    });

    if (!request) {
      return res.status(404).json({ error: "Demande non trouvée" });
    }

    const { current_step_id, application_id, etat } = request;

    // Vérifier si l'étape correspond et si la demande est en attente
    if (current_step_id !== parseInt(step_id) || etat !== "En attente") {
      return res.status(400).json({ error: "Étape incorrecte ou demande non en attente" });
    }

    // Obtenir les informations de l'étape actuelle
    const stepQuery = `
      SELECT ordre, workflow_id
      FROM etapes
      WHERE id = ?
    `;
    const [currentStep] = await new Promise((resolve, reject) => {
      db.query(stepQuery, [step_id], (err, results) => {
        if (err) reject(err);
        else resolve(results);
      });
    });

    if (!currentStep) {
      return res.status(404).json({ error: "Étape non trouvée" });
    }

    const { ordre, workflow_id } = currentStep;
    let nextStep = null;

    // Si l'action est "valider", trouver l'étape suivante
    if (action === "valider") {
      const nextStepQuery = `
        SELECT id, responsable, ordre
        FROM etapes
        WHERE workflow_id = ? AND ordre = ?
        LIMIT 1
      `;
      const [stepResult] = await new Promise((resolve, reject) => {
        db.query(nextStepQuery, [workflow_id, ordre + 1], (err, results) => {
          if (err) reject(err);
          else resolve(results);
        });
      });
      nextStep = stepResult || null;
    }

    // Mettre à jour l'état actuel dans access_statut
    const updateStatutQuery = `
      INSERT INTO access_statut (request_id, ordre, responsable, etat, commentaire_responsable)
      VALUES (?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        etat = VALUES(etat),
        responsable = VALUES(responsable),
        commentaire_responsable = VALUES(commentaire_responsable)
    `;
    await new Promise((resolve, reject) => {
      db.query(
        updateStatutQuery,
        [
          requestId,
          ordre,
          responsable,
          action === "valider" ? "Validée" : "Rejetée",
          commentaire || null,
        ],
        (err, result) => {
          if (err) reject(err);
          console.log(`Mis à jour access_statut pour request_id: ${requestId}, ordre: ${ordre}, etat: ${action === "valider" ? "Validée" : "Rejetée"}`);
          resolve();
        }
      );
    });

    // Si validée, insérer un enregistrement pour l'étape suivante
    if (action === "valider" && nextStep) {
      const insertNextStepQuery = `
        INSERT INTO access_statut (request_id, ordre, responsable, etat)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          etat = VALUES(etat),
          responsable = VALUES(responsable)
      `;
      await new Promise((resolve, reject) => {
        db.query(
          insertNextStepQuery,
          [requestId, nextStep.ordre, nextStep.responsable, "En attente"],
          (err, result) => {
            if (err) reject(err);
            console.log(`Inséré access_statut pour request_id: ${requestId}, ordre: ${nextStep.ordre}, etat: En attente`);
            resolve();
          }
        );
      });
    }

    // Mettre à jour access_requests
    const updateRequestQuery = `
      UPDATE access_requests
      SET current_step_id = ?, etat = ?
      WHERE id = ?
    `;
    const newEtat = action === "valider" ? (nextStep ? "En attente" : "Terminée") : "Rejetée";
    const newStepId = action === "valider" ? (nextStep ? nextStep.id : current_step_id) : current_step_id;
    await new Promise((resolve, reject) => {
      db.query(updateRequestQuery, [newStepId, newEtat, requestId], (err, result) => {
        if (err) reject(err);
        console.log(`Mis à jour access_requests pour request_id: ${requestId}, current_step_id: ${newStepId}, etat: ${newEtat}`);
        resolve();
      });
    });

    res.json({ message: `Demande ${action === "valider" ? "validée" : "rejetée"} avec succès` });
  } catch (err) {
    console.error("Erreur lors de l'action :", err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

// Route GET: Récupérer les étapes d’un workflow
app.get("/workflow/:id/etapes", (req, res) => {
  const workflowId = req.params.id;

  const query = `
    SELECT w.nom AS workflow, e.id, e.nom_etape, e.responsable, e.ordre
    FROM workflows w
    JOIN etapes e ON w.id = e.workflow_id
    WHERE w.id = ?
    ORDER BY e.ordre ASC
  `;

  db.query(query, [workflowId], (err, results) => {
    if (err) {
      console.error("Erreur lors de la récupération des étapes :", err);
      return res.status(500).json({ error: "Erreur serveur" });
    }

    if (results.length === 0) {
      return res.status(404).json({ error: "Aucune étape trouvée" });
    }

    const workflow = results[0].workflow;
    const etapes = results.map((row) => ({
      id: row.id,
      nom_etape: row.nom_etape,
      responsable: row.responsable,
      ordre: row.ordre,
    }));

    res.json({ workflow, etapes });
  });
});

// Route GET: Récupérer les applications
app.get("/applications", (req, res) => {
  const { user_id } = req.query;

  if (!user_id) {
    return res.status(400).json({ error: "user_id requis" });
  }

  const query = `
    SELECT a.id, a.nom, a.workflow_id
    FROM applications a
    JOIN access_requests ar ON ar.application_id = a.id
    WHERE ar.user_id = ?
    GROUP BY a.id
  `;

  db.query(query, [user_id], (err, results) => {
    if (err) {
      console.error("Erreur lors de la récupération des applications :", err);
      return res.status(500).json({ error: "Erreur serveur" });
    }

    res.json(results);
  });
});
// ... other routes and server start ...
import React, { useEffect, useState } from "react";
import axios from "axios";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronDown,
  ChevronUp,
  Search,
  FileText,
  Download,
  CheckCircle,
  XCircle,
  User,
  Mail,
  Calendar,
  List,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

const UserSuivi = () => {
  const [applications, setApplications] = useState([]);
  const [selectedApp, setSelectedApp] = useState(null);
  const [etapes, setEtapes] = useState([]);
  const [workflowName, setWorkflowName] = useState("");
  const [expandedSteps, setExpandedSteps] = useState({});
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });
  const [currentPage, setCurrentPage] = useState(1);
  const [comments, setComments] = useState({});
  const [error, setError] = useState(null);
  const itemsPerPage = 5;

  // Récupérer l'utilisateur connecté depuis localStorage
  const currentUser = JSON.parse(localStorage.getItem("user")) || {
    email: "user@example.com",
    id: null,
  };

  // Charger les applications associées à l'utilisateur
  useEffect(() => {
    const fetchApplications = async () => {
      setLoading(true);
      try {
        const res = await axios.get("http://localhost:3000/applications", {
          params: { user_id: currentUser.id },
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        });
        setApplications(res.data);
        setError(null);
      } catch (err) {
        setError(err.response?.data?.error || "Erreur lors du chargement des applications");
      } finally {
        setLoading(false);
      }
    };
    if (currentUser.id) {
      fetchApplications();
    }
  }, [currentUser.id]);

  // Charger les étapes du workflow et les demandes d'accès
  useEffect(() => {
    const fetchData = async () => {
      if (selectedApp?.workflow_id) {
        setLoading(true);
        try {
          const workflowRes = await axios.get(
            `http://localhost:3000/workflow/${selectedApp.workflow_id}/etapes`,
            {
              headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
            }
          );
          console.log("Réponse du workflow :", workflowRes.data);

          if (workflowRes.data) {
            setWorkflowName(workflowRes.data.workflow);
            const accessRes = await axios.get(
              `http://localhost:3000/access_requests/${selectedApp.id}`,
              {
                params: { user_id: currentUser.id },
                headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
              }
            );
            const accessRequests = accessRes.data;
            console.log("Demandes d'accès reçues :", accessRequests);

            const etapesAvecItems = workflowRes.data.etapes.map((etape) => {
              const items = accessRequests
                .filter((req) => {
                  return (
                    req.current_step_id === etape.id ||
                    (req.statut_etat === "Rejetée" && req.ordre === etape.ordre)
                  );
                })
                .map((req) => ({
                  id: req.id,
                  utilisateur: req.utilisateur,
                  nom: req.nom,
                  email: req.email,
                  ordre: req.ordre || 1,
                  responsable: req.responsable || etape.responsable || "",
                  justification: req.justification,
                  dateDebut: req.date_debut,
                  dateFin: req.date_fin || "",
                  application: selectedApp.nom,
                  fichierDemande: req.file_demande,
                  fichierReponse: req.file_reponse || null,
                  etat: req.statut_etat || req.request_etat || "En attente",
                  commentaire: req.commentaire_responsable || "",
                }));
              return { ...etape, items };
            });
            console.log("Étapes avec items :", etapesAvecItems);
            setEtapes(etapesAvecItems);
            setError(null);
          }
        } catch (err) {
          setError(err.response?.data?.error || "Erreur lors du chargement des données");
        } finally {
          setLoading(false);
        }
      } else {
        setEtapes([]);
        setWorkflowName("");
      }
    };
    fetchData();
  }, [selectedApp, currentUser.id]);

  // Basculer l'affichage d'une étape (expand/collapse)
  const toggleStep = (stepIndex) => {
    setExpandedSteps((prev) => ({
      ...prev,
      [stepIndex]: !prev[stepIndex],
    }));
  };

  // Gérer l'action de validation ou rejet d'une demande
  const handleAction = async (requestId, formData) => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.post(
        `http://localhost:3000/access_requests/${requestId}/action`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("token")}`,
            "Content-Type": "multipart/form-data",
          },
        }
      );
      // Recharger les données pour refléter les changements
      const accessRes = await axios.get(
        `http://localhost:3000/access_requests/${selectedApp.id}`,
        {
          params: { user_id: currentUser.id },
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        }
      );
      const accessRequests = accessRes.data;
      const workflowRes = await axios.get(
        `http://localhost:3000/workflow/${selectedApp.workflow_id}/etapes`,
        {
          headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
        }
      );
      const etapesAvecItems = workflowRes.data.etapes.map((etape) => {
        const items = accessRequests
          .filter((req) => {
            return (
              req.current_step_id === etape.id ||
              (req.statut_etat === "Rejetée" && req.ordre === etape.ordre)
            );
          })
          .map((req) => ({
            id: req.id,
            utilisateur: req.utilisateur,
            nom: req.nom,
            email: req.email,
            ordre: req.ordre || 1,
            responsable: req.responsable || etape.responsable || "",
            justification: req.justification,
            dateDebut: req.date_debut,
            dateFin: req.date_fin || "",
            application: selectedApp.nom,
            fichierDemande: req.file_demande,
            fichierReponse: req.file_reponse || null,
            etat: req.statut_etat || req.request_etat || "En attente",
            commentaire: req.commentaire_responsable || "",
          }));
        return { ...etape, items };
      });
      setEtapes(etapesAvecItems);
      setComments((prev) => {
        const newComments = { ...prev };
        delete newComments[requestId];
        delete newComments[`file_${requestId}`];
        return newComments;
      });
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || "Erreur lors de l'action");
    } finally {
      setLoading(false);
    }
  };

  // Gérer le tri des demandes
  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc",
    }));
  };

  // Filtrer et trier les demandes pour l'affichage
  const filteredAndSortedItems = (items) => {
    let filtered = [...items];
    if (searchQuery) {
      filtered = filtered.filter(
        (item) =>
          item.utilisateur.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.nom.toLowerCase().includes(searchQuery.toLowerCase()) ||
          item.email.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }
    if (sortConfig.key) {
      filtered.sort((a, b) => {
        if (a[sortConfig.key] < b[sortConfig.key])
          return sortConfig.direction === "asc" ? -1 : 1;
        if (a[sortConfig.key] > b[sortConfig.key])
          return sortConfig.direction === "asc" ? 1 : -1;
        return 0;
      });
    }
    return filtered;
  };

  // Pagination des demandes
  const paginatedItems = (items) => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredAndSortedItems(items).slice(startIndex, startIndex + itemsPerPage);
  };

  // Calculer le nombre total de pages
  const totalPages = (items) =>
    Math.ceil(filteredAndSortedItems(items).length / itemsPerPage);

  // Rendu de l'interface
  return (
    <div className="w-full max-w-7xl text-black mx-auto p-4 sm:p-6 bg-white min-h-screen font-sans">
      {error && (
        <div className="mb-6 p-4 bg-red-100 border border-red-200 text-red-700 rounded-lg">
          {error}
        </div>
      )}
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">
          <List className="inline mr-2" size={24} />
          Suivi des demandes d'accès
        </h1>
        <p className="text-gray-600">Gérer et suivre les demandes d'accès aux applications</p>
      </div>

      <div className="mb-8 bg-gray-50 p-4 rounded-lg border border-gray-200">
        <h2 className="text-lg font-semibold text-gray-700 mb-3">Sélectionner une application</h2>
        <select
          className="w-full p-3 border border-gray-300 rounded-lg bg-white text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
          onChange={(e) => {
            const app = applications.find((a) => a.id === parseInt(e.target.value));
            setSelectedApp(app || null);
            setCurrentPage(1);
            setExpandedSteps({});
            setError(null);
          }}
          value={selectedApp?.id || ""}
          disabled={loading}
        >
          <option value="">Choisir une application</option>
          {applications.map((app) => (
            <option key={app.id} value={app.id}>
              {app.nom}
            </option>
          ))}
        </select>
      </div>

      {selectedApp && (
        <>
          <div className="mb-6 bg-blue-50 p-4 rounded-lg border border-blue-100">
            <h2 className="text-xl font-bold text-blue-800 mb-1">
              Workflow: {workflowName}
            </h2>
            <p className="text-blue-600">Application: {selectedApp.nom}</p>
          </div>

          <div className="mb-6 flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search
                className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400"
                size={20}
              />
              <input
                type="text"
                placeholder="Rechercher des demandes..."
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center items-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
            </div>
          ) : (
            <div className="space-y-4">
              {etapes.map((etape, index) => {
                const isExpanded = expandedSteps[index];
                const hasItems = filteredAndSortedItems(etape.items).length > 0;

                return (
                  <div
                    key={index}
                    className="border border-gray-200 rounded-lg overflow-hidden"
                  >
                    <button
                      onClick={() => toggleStep(index)}
                      className={`flex items-center justify-between w-full p-4 text-left transition-colors ${
                        isExpanded ? "bg-blue-50" : "bg-white hover:bg-gray-50"
                      }`}
                    >
                      <div className="flex items-center">
                        <div className="mr-4 flex items-center justify-center w-8 h-8 rounded-full bg-blue-100 text-blue-600 font-bold">
                          {index + 1}
                        </div>
                        <div>
                          <h3 className="font-semibold text-gray-800">
                            {etape.nom_etape}
                          </h3>
                          <p className="text-sm text-gray-500 flex items-center">
                            <User size={14} className="mr-1" /> Responsable:{" "}
                            {etape.responsable}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center">
                        {hasItems && (
                          <span className="mr-3 px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded-full">
                            {filteredAndSortedItems(etape.items).length} demande(s)
                          </span>
                        )}
                        {isExpanded ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                      </div>
                    </button>

                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.3 }}
                        >
                          <div className="border-t border-gray-200 p-4 bg-white">
                            {hasItems ? (
                              <>
                                <div className="overflow-x-auto">
                                  <table className="min-w-full divide-y divide-gray-200">
                                    <thead className="bg-gray-50">
                                      <tr>
                                        <th
                                          className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer"
                                          onClick={() => handleSort("utilisateur")}
                                        >
                                          <div className="flex items-center">
                                            Utilisateur
                                            {sortConfig.key === "utilisateur" && (
                                              <span className="ml-1">
                                                {sortConfig.direction === "asc"
                                                  ? "↑"
                                                  : "↓"}
                                              </span>
                                            )}
                                          </div>
                                        </th>
                                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                          Détails
                                        </th>
                                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                          Dates
                                        </th>
                                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                          Fichiers
                                        </th>
                                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                          État
                                        </th>
                                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                          Commentaire
                                        </th>
                                        <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                          Actions
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="bg-white divide-y divide-gray-200">
                                      {paginatedItems(etape.items).map((item, i) => (
                                        <tr key={i} className="hover:bg-gray-50">
                                          <td className="px-4 py-4 whitespace-nowrap">
                                            <div className="font-medium text-gray-900">
                                              {item.utilisateur}
                                            </div>
                                            <div className="text-sm text-gray-500 flex items-center">
                                              <Mail size={14} className="mr-1" />
                                              {item.email}
                                            </div>
                                          </td>
                                          <td className="px-4 py-4">
                                            <div className="text-sm text-gray-900">
                                              {item.nom}
                                            </div>
                                            <div className="text-sm text-gray-500">
                                              {item.justification}
                                            </div>
                                          </td>
                                          <td className="px-4 py-4 whitespace-nowrap">
                                            <div className="text-sm text-gray-900 flex items-center">
                                              <Calendar size={14} className="mr-1" />
                                              {item.dateDebut}
                                            </div>
                                            {item.dateFin && (
                                              <div className="text-sm text-gray-500 flex items-center">
                                                <Calendar size={14} className="mr-1" />
                                                {item.dateFin}
                                              </div>
                                            )}
                                          </td>
                                          <td className="px-4 py-4 whitespace-nowrap">
                                            <div className="flex flex-col space-y-2">
                                              {item.fichierDemande ? (
                                                <a
                                                  href={item.fichierDemande}
                                                  download
                                                  className="inline-flex items-center text-blue-600 hover:text-blue-800 text-sm"
                                                >
                                                  <Download size={14} className="mr-1" />
                                                  Demande
                                                </a>
                                              ) : (
                                                <span className="text-sm text-gray-500">
                                                  Aucun fichier
                                                </span>
                                              )}
                                              {item.fichierReponse ? (
                                                <a
                                                  href={item.fichierReponse}
                                                  download
                                                  className="inline-flex items-center text-blue-600 hover:text-blue-800 text-sm"
                                                >
                                                  <Download size={14} className="mr-1" />
                                                  Réponse
                                                </a>
                                              ) : (
                                                <span className="text-sm text-gray-500">
                                                  Aucun fichier de réponse
                                                </span>
                                              )}
                                            </div>
                                          </td>
                                          <td className="px-4 py-4 whitespace-nowrap">
                                            <span
                                              className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${
                                                item.etat === "Validée"
                                                  ? "bg-green-100 text-green-800"
                                                  : item.etat === "Rejetée"
                                                  ? "bg-red-100 text-red-800"
                                                  : item.etat === "Terminée"
                                                  ? "bg-blue-100 text-blue-800"
                                                  : "bg-yellow-100 text-yellow-800"
                                              }`}
                                            >
                                              {item.etat}
                                            </span>
                                          </td>
                                          <td className="px-4 py-4">
                                            <div className="text-sm text-gray-500">
                                              {item.commentaire || "Aucun commentaire"}
                                            </div>
                                          </td>
                                          <td className="px-4 py-4 whitespace-nowrap text-right text-sm font-medium">
                                            {item.responsable === currentUser.email &&
                                              item.etat === "En attente" && (
                                                <div className="flex flex-col space-y-2">
                                                  <textarea
                                                    placeholder="Ajouter un commentaire..."
                                                    className="w-full p-2 border border-gray-300 rounded-lg"
                                                    value={comments[item.id] || ""}
                                                    onChange={(e) =>
                                                      setComments({
                                                        ...comments,
                                                        [item.id]: e.target.value,
                                                      })
                                                    }
                                                  />
                                                  <input
                                                    type="file"
                                                    className="w-full p-2 border border-gray-300 rounded-lg"
                                                    onChange={(e) =>
                                                      setComments({
                                                        ...comments,
                                                        [`file_${item.id}`]: e.target.files[0],
                                                      })
                                                    }
                                                  />
                                                  <div className="flex space-x-2">
                                                    <button
                                                      onClick={() => {
                                                        const formData = new FormData();
                                                        formData.append("step_id", etape.id);
                                                        formData.append("responsable", currentUser.email);
                                                        formData.append("action", "valider");
                                                        formData.append("commentaire", comments[item.id] || "");
                                                        if (comments[`file_${item.id}`]) {
                                                          formData.append("file_reponse", comments[`file_${item.id}`]);
                                                        }
                                                        handleAction(item.id, formData);
                                                      }}
                                                      className="text-green-600 hover:text-green-900 p-1 rounded-full hover:bg-green-50"
                                                      title="Valider"
                                                    >
                                                      <CheckCircle size={18} />
                                                    </button>
                                                    <button
                                                      onClick={() => {
                                                        const formData = new FormData();
                                                        formData.append("step_id", etape.id);
                                                        formData.append("responsable", currentUser.email);
                                                        formData.append("action", "rejeter");
                                                        formData.append("commentaire", comments[item.id] || "");
                                                        if (comments[`file_${item.id}`]) {
                                                          formData.append("file_reponse", comments[`file_${item.id}`]);
                                                        }
                                                        handleAction(item.id, formData);
                                                      }}
                                                      className="text-red-600 hover:text-red-900 p-1 rounded-full hover:bg-red-50"
                                                      title="Rejeter"
                                                    >
                                                      <XCircle size={18} />
                                                    </button>
                                                  </div>
                                                </div>
                                              )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>

                                {totalPages(etape.items) > 1 && (
                                  <div className="flex items-center justify-between mt-4 px-4 py-3 bg-gray-50 sm:px-6">
                                    <div className="hidden sm:flex-1 sm:flex sm:items-center sm:justify-between">
                                      <div>
                                        <p className="text-sm text-gray-700">
                                          Affichage{" "}
                                          <span className="font-medium">
                                            {(currentPage - 1) * itemsPerPage + 1}
                                          </span>{" "}
                                          à{" "}
                                          <span className="font-medium">
                                            {Math.min(
                                              currentPage * itemsPerPage,
                                              filteredAndSortedItems(etape.items).length
                                            )}
                                          </span>{" "}
                                          sur{" "}
                                          <span className="font-medium">
                                            {filteredAndSortedItems(etape.items).length}
                                          </span>{" "}
                                          résultats
                                        </p>
                                      </div>
                                      <div>
                                        <nav
                                          className="relative z-0 inline-flex rounded-md shadow-sm -space-x-px"
                                          aria-label="Pagination"
                                        >
                                          <button
                                            onClick={() =>
                                              setCurrentPage((prev) => Math.max(prev - 1, 1))
                                            }
                                            disabled={currentPage === 1}
                                            className="relative inline-flex items-center px-2 py-2 rounded-l-md border border-gray-300 bg-white text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                                          >
                                            <span className="sr-only">Précédent</span>
                                            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                                          </button>
                                          {Array.from(
                                            { length: totalPages(etape.items) },
                                            (_, i) => i + 1
                                          ).map((page) => (
                                            <button
                                              key={page}
                                              onClick={() => setCurrentPage(page)}
                                              className={`relative inline-flex items-center px-4 py-2 border text-sm font-medium ${
                                                currentPage === page
                                                  ? "z-10 bg-blue-50 border-blue-500 text-blue-600"
                                                  : "bg-white border-gray-300 text-gray-500 hover:bg-gray-50"
                                              }`}
                                            >
                                              {page}
                                            </button>
                                          ))}
                                          <button
                                            onClick={() =>
                                              setCurrentPage((prev) =>
                                                Math.min(prev + 1, totalPages(etape.items))
                                              )
                                            }
                                            disabled={currentPage === totalPages(etape.items)}
                                            className="relative inline-flex items-center px-2 py-2 rounded-r-md border border-gray-300 bg-white text-sm font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                                          >
                                            <span className="sr-only">Suivant</span>
                                            <ChevronRight className="h-5 w-5" aria-hidden="true" />
                                          </button>
                                        </nav>
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </>
                            ) : (
                              <div className="text-center py-6 text-gray-500">
                                <FileText className="mx-auto h-12 w-12 text-gray-400" />
                                <h3 className="mt-2 text-sm font-medium text-gray-900">
                                  Aucune demande
                                </h3>
                                <p className="mt-1 text-sm text-gray-500">
                                  Aucune demande trouvée pour cette étape.
                                </p>
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default UserSuivi;
  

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
