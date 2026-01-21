import React, { useEffect, useState } from "react";
import axios from "axios";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ChevronUp, Search } from "lucide-react";

const UserSuivi = () => {
  const [applications, setApplications] = useState([]);
  const [selectedApp, setSelectedApp] = useState(null);
  const [etapes, setEtapes] = useState([]);
  const [workflowName, setWorkflowName] = useState("");
  const [step, setStep] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  // Fetch applications on component mount
  useEffect(() => {
    const fetchApplications = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await axios.get("http://localhost:3000/applications");
        console.log("Applications récupérées :", res.data);
        setApplications(res.data);
      } catch (err) {
        console.error("Erreur lors du chargement des applications :", err);
        setError("Impossible de charger les applications.");
      } finally {
        setLoading(false);
      }
    };
    fetchApplications();
  }, []);

  // Fetch workflow steps and access requests when selectedApp changes
  useEffect(() => {
    const fetchData = async () => {
      if (selectedApp?.workflow_id) {
        setLoading(true);
        setError(null);
        try {
          const workflowRes = await axios.get(`http://localhost:3000/workflow/${selectedApp.workflow_id}/etapes`);
          const accessRes = await axios.get(`http://localhost:3000/access_requests/${selectedApp.id}`);
          console.log("Workflow récupéré :", workflowRes.data);
          console.log("Demandes récupérées :", accessRes.data);
          const accessRequests = accessRes.data;

          if (workflowRes.data) {
            setWorkflowName(workflowRes.data.workflow);
            const etapesAvecItems = workflowRes.data.etapes.map((etape) => {
              const relatedRequests = accessRequests.filter((req) => {
                return (
                  req.application_id === selectedApp.id &&
                  req.ordre === etape.ordre
                );
              });

              const items = relatedRequests.map((req) => ({
                id: req.id,
                utilisateur: req.utilisateur,
                nom: req.nom,
                email: req.email,
                responsable: etape.responsable, // Utiliser le responsable de l'étape
                justification: req.justification,
                dateDebut: req.date_debut,
                dateFin: req.date_fin || "",
                application: selectedApp.nom,
                fichierDemande: req.file_demande,
                fichierReponse: req.file_reponse,
                etat: req.etat,
                commentaire_responsable: req.status_commentaire || "",
                last_responsable: req.last_responsable || "",
                ordre: req.ordre,
              }));

              return { ...etape, items };
            });

            setEtapes(etapesAvecItems);
          }
        } catch (err) {
          console.error("Erreur lors du chargement des données :", err);
          setError("Impossible de charger les données du workflow ou des demandes.");
        } finally {
          setLoading(false);
        }
      } else {
        setEtapes([]);
        setWorkflowName("");
      }
    };
    fetchData();
  }, [selectedApp]);

  const handleSort = (key) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc",
    }));
  };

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
        if (a[sortConfig.key] < b[sortConfig.key]) return sortConfig.direction === "asc" ? -1 : 1;
        if (a[sortConfig.key] > b[sortConfig.key]) return sortConfig.direction === "asc" ? 1 : -1;
        return 0;
      });
    }

    return filtered;
  };

  const paginatedItems = (items) => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredAndSortedItems(items).slice(startIndex, startIndex + itemsPerPage);
  };

  const totalPages = (items) => Math.ceil(filteredAndSortedItems(items).length / itemsPerPage);

  return (
    <div className="w-full max-w-7xl mx-auto p-4 sm:p-6 bg-gray-100 min-h-screen font-sans">
      <div className="mb-8">
        <h2 className="text-2xl sm:text-3xl font-bold text-black mb-4">Sélectionner une application</h2>
        <select
          className="w-full p-3 border border-gray-200 rounded-lg bg-white text-black focus:ring-2 focus:ring-blue-400 focus:outline-none transition-all duration-200"
          onChange={(e) => {
            const app = applications.find((a) => a.id === parseInt(e.target.value));
            setSelectedApp(app || null);
            setCurrentPage(1);
          }}
          value={selectedApp?.id || ""}
          disabled={loading}
        >
          <option value="" className="text-gray-500">Choisir une application</option>
          {applications.map((app) => (
            <option key={app.id} value={app.id} className="text-black">
              {app.nom}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="text-red-500 mb-4">{error}</div>}

      {selectedApp && (
        <>
          <h2 className="text-3xl sm:text-4xl font-bold text-center text-black mb-8">
            Demande d'Accès : <span className="text-[#E8D9A7]">{workflowName}</span>
          </h2>

          <div className="mb-6 flex items-center gap-4">
            <div className="relative w-full max-w-md">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" size={20} />
              <input
                type="text"
                placeholder="Rechercher par utilisateur, nom ou email..."
                className="w-full pl-10 p-3 border border-gray-200 rounded-lg bg-white text-black focus:ring-2 focus:ring-blue-400 focus:outline-none"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
          </div>

          {loading ? (
            <div className="text-center text-gray-500">Chargement...</div>
          ) : (
            etapes.map((etape, index) => {
              const isOpen = step === index;
              return (
                <div key={index} className="mb-6">
                  <button
                    onClick={() => setStep(isOpen ? null : index)}
                    className={`flex items-center justify-between w-full p-4 rounded-lg text-lg sm:text-xl font-semibold transition-all duration-300 ${
                      isOpen ? "bg-[#E8D9A7] text-black shadow-md" : "bg-white text-black hover:bg-gray-200"
                    }`}
                    disabled={loading}
                  >
                    <div className="flex flex-col text-left">
                      <span>{index + 1}. {etape.nom_etape} (Ordre: {etape.ordre})</span>
                      <span className="text-sm text-gray-500 italic">
                        Responsable : {etape.responsable}
                      </span>
                    </div>
                    {isOpen ? (
                      <ChevronUp size={20} className="text-black" />
                    ) : (
                      <ChevronDown size={20} className="text-black" />
                    )}
                  </button>

                  <AnimatePresence>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.4 }}
                        className="overflow-hidden bg-white rounded-lg mt-2 shadow-lg"
                      >
                        <div className="overflow-x-auto p-4">
                          <table className="w-full border border-gray-200 text-sm sm:text-base">
                            <thead className="bg-black text-white">
                              <tr>
                                <th
                                  className="px-4 py-3 border-b border-gray-200 text-left font-semibold cursor-pointer"
                                  onClick={() => handleSort("utilisateur")}
                                >
                                  Utilisateur{" "}
                                  {sortConfig.key === "utilisateur" && (sortConfig.direction === "asc" ? "↑" : "↓")}
                                </th>
                                <th
                                  className="px-4 py-3 border-b border-gray-200 text-left font-semibold cursor-pointer"
                                  onClick={() => handleSort("nom")}
                                >
                                  Nom {sortConfig.key === "nom" && (sortConfig.direction === "asc" ? "↑" : "↓")}
                                </th>
                                <th
                                  className="px-4 py-3 border-b border-gray-200 text-left font-semibold cursor-pointer"
                                  onClick={() => handleSort("email")}
                                >
                                  Email {sortConfig.key === "email" && (sortConfig.direction === "asc" ? "↑" : "↓")}
                                </th>
                                <th className="px-4 py-3 border-b border-gray-200 text-left font-semibold">
                                  Responsable
                                </th>
                                <th className="px-4 py-3 border-b border-gray-200 text-left font-semibold">
                                  Justification
                                </th>
                                <th
                                  className="px-4 py-3 border-b border-gray-200 text-left font-semibold cursor-pointer"
                                  onClick={() => handleSort("dateDebut")}
                                >
                                  Date Début{" "}
                                  {sortConfig.key === "dateDebut" && (sortConfig.direction === "asc" ? "↑" : "↓")}
                                </th>
                                <th className="px-4 py-3 border-b border-gray-200 text-left font-semibold">Date Fin</th>
                                <th className="px-4 py-3 border-b border-gray-200 text-left font-semibold">
                                  Application
                                </th>
                                <th className="px-4 py-3 border-b border-gray-200 text-left font-semibold">
                                  Fichier Demande
                                </th>
                                <th className="px-4 py-3 border-b border-gray-200 text-left font-semibold">
                                  Fichier Réponse
                                </th>
                                <th className="px-4 py-3 border-b border-gray-200 text-left font-semibold">État</th>
                                <th className="px-4 py-3 border-b border-gray-200 text-left font-semibold">
                                  Commentaire
                                </th>
                                <th className="px-4 py-3 border-b border-gray-200 text-left font-semibold">
                                  Dernier Responsable
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {paginatedItems(etape.items).length > 0 ? (
                                paginatedItems(etape.items).map((item, i) => (
                                  <tr key={i} className="hover:bg-[#F5E8C7] transition-all duration-200">
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">
                                      {item.utilisateur}
                                    </td>
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">{item.nom}</td>
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">{item.email}</td>
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">
                                      {item.responsable}
                                    </td>
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">
                                      {item.justification}
                                    </td>
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">
                                      {item.dateDebut}
                                    </td>
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">{item.dateFin}</td>
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">
                                      {item.application}
                                    </td>
                                    <td className="px-4 py-3 border-b border-gray-200">
                                      {item.fichierDemande ? (
                                        <a
                                          href={`http://localhost:3000${item.fichierDemande}`}
                                          download
                                          className="text-blue-400 hover:text-blue-600 underline transition-colors duration-200"
                                        >
                                          Télécharger
                                        </a>
                                      ) : (
                                        <span className="text-gray-500">Aucun fichier</span>
                                      )}
                                    </td>
                                    <td className="px-4 py-3 border-b border-gray-200">
                                      {item.fichierReponse ? (
                                        <a
                                          href={`http://localhost:3000${item.fichierReponse}`}
                                          download
                                          className="text-blue-400 hover:text-blue-600 underline transition-colors duration-200"
                                        >
                                          Télécharger
                                        </a>
                                      ) : (
                                        <span className="text-gray-500">Aucun fichier</span>
                                      )}
                                    </td>
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">{item.etat}</td>
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">
                                      {item.commentaire_responsable}
                                    </td>
                                    <td className="px-4 py-3 border-b border-gray-200 text-black">
                                      {item.last_responsable || "N/A"}
                                    </td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={13} className="px-4 py-3 text-center text-gray-500">
                                    Aucune demande trouvée
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                          {totalPages(etape.items) > 1 && (
                            <div className="flex justify-center mt-4 gap-2">
                              <button
                                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                                disabled={currentPage === 1}
                                className="px-4 py-2 bg-blue-400 text-white rounded-full disabled:bg-gray-300"
                              >
                                Précédent
                              </button>
                              <span className="px-4 py-2 text-black">
                                Page {currentPage} sur {totalPages(etape.items)}
                              </span>
                              <button
                                onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages(etape.items)))}
                                disabled={currentPage === totalPages(etape.items)}
                                className="px-4 py-2 bg-blue-400 text-white rounded-full disabled:bg-gray-300"
                              >
                                Suivant
                              </button>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })
          )}
        </>
      )}
    </div>
  );
};

export default UserSuivi;