import React, { useEffect, useState, useMemo } from 'react';
import axios from 'axios';

function DetailsDemandesEnAttente({ onBack }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [comment, setComment] = useState("");
  const [responseFile, setResponseFile] = useState(null);
  const [sortConfig, setSortConfig] = useState({ key: null, direction: null });
  const [filter, setFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const token = localStorage.getItem("token");

  // Fetch all access requests
  useEffect(() => {
    const fetchRequests = async () => {
      setLoading(true);
      try {
        const response = await axios.get('http://localhost:3000/api/access_requests', {
          headers: { Authorization: `Bearer ${token}` },
        });
        setRequests(response.data);
        setError(null);
      } catch (err) {
        console.error('Erreur lors de la récupération des demandes :', err);
        setError('Erreur lors de la récupération des demandes.');
      } finally {
        setLoading(false);
      }
    };
    fetchRequests();
  }, [token]);

  // Handle validation or rejection
  const handleValidation = async (id, etat, commentaire) => {
    try {
      const formData = new FormData();
      formData.append("etat", etat);
      if (commentaire) formData.append("commentaire_responsable", commentaire);
      if (responseFile) formData.append("fichierReponse", responseFile);

      await axios.put(`http://localhost:3000/demandes/${id}`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "multipart/form-data",
        },
      });
      setRequests((prev) =>
        prev.map((req) =>
          req.id === id ? { ...req, etat, commentaire_responsable: commentaire || req.commentaire_responsable } : req
        )
      );
      setSelected(null);
      setComment("");
      setResponseFile(null);
      setError(null);
    } catch (error) {
      console.error("Erreur lors de la validation :", error.response?.data?.error);
      setError(error.response?.data?.error || "Erreur lors de la validation.");
    }
  };

  // Handle reopening a rejected request
  const handleReopen = async (id) => {
    try {
      await axios.put(`http://localhost:3000/demandes/${id}/reopen`, {}, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setRequests((prev) =>
        prev.map((req) =>
          req.id === id ? { ...req, etat: "En attente", commentaire_responsable: "" } : req
        )
      );
      setSelected(null);
      setError(null);
    } catch (error) {
      console.error("Erreur lors de la réouverture :", error.response?.data?.error);
      setError(error.response?.data?.error || "Erreur lors de la réouverture.");
    }
  };

  // Render selected_rows
  const renderSelectedRows = (selectedRows) => {
    if (!selectedRows) return <p className="text-gray-500">Aucune donnée</p>;
    try {
      const rows = JSON.parse(selectedRows);
      if (!Array.isArray(rows) || rows.length === 0) return <p className="text-gray-500">Aucune donnée</p>;

      const normalizedRows = rows.map((row) => {
        if (Object.keys(row).some((key) => key.startsWith("__EMPTY"))) {
          const values = Object.values(row);
          return {
            activite: values[0] || "-",
            tache: values[1] || "-",
            fonction: values[2] || "-",
            code: values[3] || "-",
            habilitations: values[4] || "-",
          };
        }
        return {
          activite: row.activite || "-",
          tache: row.tache || "-",
          fonction: row.fonction || "-",
          code: row.code || "-",
          habilitations: row.habilitations || "-",
        };
      });

      return (
        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse border border-gray-300 mt-2">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-gray-300 p-3 text-left">Activité</th>
                <th className="border border-gray-300 p-3 text-left">Tâche</th>
                <th className="border border-gray-300 p-3 text-left">Fonction</th>
                <th className="border border-gray-300 p-3 text-left">Code</th>
                <th className="border border-gray-300 p-3 text-left">Habilitations</th>
              </tr>
            </thead>
            <tbody>
              {normalizedRows.map((row, index) => (
                <tr key={index} className="hover:bg-gray-50 transition-colors">
                  <td className="border border-gray-300 p-3">{row.activite}</td>
                  <td className="border border-gray-300 p-3">{row.tache}</td>
                  <td className="border border-gray-300 p-3">{row.fonction}</td>
                  <td className="border border-gray-300 p-3">{row.code}</td>
                  <td className="border border-gray-300 p-3">{row.habilitations}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    } catch (err) {
      console.error("Erreur parsing selected_rows :", err);
      return <p className="text-red-600">Erreur de format</p>;
    }
  };

  // Sorting logic
  const sortData = (key) => {
    let direction = "ascending";
    if (sortConfig.key === key && sortConfig.direction === "ascending") {
      direction = "descending";
    }
    setSortConfig({ key, direction });

    const sortedData = [...requests].sort((a, b) => {
      if (a[key] < b[key]) return direction === "ascending" ? -1 : 1;
      if (a[key] > b[key]) return direction === "ascending" ? 1 : -1;
      return 0;
    });
    setRequests(sortedData);
  };

  // Filtering and pagination
  const filteredData = useMemo(() => {
    return requests.filter(
      (item) =>
        item.nom.toLowerCase().includes(filter.toLowerCase()) ||
        item.utilisateur.toLowerCase().includes(filter.toLowerCase()) ||
        item.application_id.toString().includes(filter.toLowerCase())
    );
  }, [requests, filter]);

  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredData.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredData, currentPage]);

  const totalPages = Math.ceil(filteredData.length / itemsPerPage);

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="container mx-auto">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-3xl font-semibold text-[#522B5B]">Toutes les Demandes</h1>
          <button
            onClick={onBack}
            className="text-[#522B5B] hover:text-[#854F6C] transition duration-300"
          >
            <i className="fas fa-arrow-left"></i> Retour à l'accueil
          </button>
        </div>

        <div className="mb-6">
          <input
            type="text"
            placeholder="Filtrer par demandeur, utilisateur ou ID application..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full p-3 border rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-[#854F6C]"
          />
        </div>

        <div className="bg-white shadow-lg rounded-lg p-6">
          <h2 className="text-xl font-medium text-gray-700 mb-4">Liste des Demandes</h2>
          {loading ? (
            <p className="text-center text-gray-500">Chargement...</p>
          ) : error ? (
            <p className="text-center text-red-600">{error}</p>
          ) : (
            <>
              <table className="w-full table-auto">
                <thead>
                  <tr>
                    <th
                      className="px-4 py-2 border cursor-pointer"
                      onClick={() => sortData("id")}
                    >
                      ID {sortConfig.key === "id" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th
                      className="px-4 py-2 border cursor-pointer"
                      onClick={() => sortData("utilisateur")}
                    >
                      Utilisateur {sortConfig.key === "utilisateur" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th
                      className="px-4 py-2 border cursor-pointer"
                      onClick={() => sortData("application_id")}
                    >
                      Application {sortConfig.key === "application_id" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th
                      className="px-4 py-2 border cursor-pointer"
                      onClick={() => sortData("created_at")}
                    >
                      Date de demande {sortConfig.key === "created_at" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th
                      className="px-4 py-2 border cursor-pointer"
                      onClick={() => sortData("etat")}
                    >
                      État {sortConfig.key === "etat" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th className="px-4 py-2 border">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedData.length > 0 ? (
                    paginatedData.map((request) => (
                      <tr key={request.id}>
                        <td className="px-4 py-2 border">{`REQ-${request.id.toString().padStart(3, "0")}`}</td>
                        <td className="px-4 py-2 border">{request.utilisateur}</td>
                        <td className="px-4 py-2 border">{request.application_id}</td>
                        <td className="px-4 py-2 border">{new Date(request.created_at).toLocaleDateString()}</td>
                        <td className="px-4 py-2 border">
                          <span
                            className={`px-3 py-1 rounded-full text-sm ${
                              request.etat === "Validée"
                                ? "bg-green-100 text-green-800"
                                : request.etat === "Rejetée"
                                ? "bg-red-100 text-red-800"
                                : "bg-yellow-100 text-yellow-800"
                            }`}
                          >
                            {request.etat}
                          </span>
                        </td>
                        <td className="px-4 py-2 border">
                          <button
                            onClick={() => setSelected(request)}
                            className="bg-[#854F6C] text-white px-4 py-2 rounded-lg hover:bg-[#522B5B] transition-colors"
                          >
                            Détail
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="px-4 py-2 text-center text-gray-500">
                        Aucune demande trouvée
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex justify-center mt-6 space-x-2">
                  <button
                    onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                    disabled={currentPage === 1}
                    className="px-4 py-2 bg-[#854F6C] text-white rounded-lg disabled:bg-gray-300 hover:bg-[#522B5B] transition-colors"
                  >
                    Précédent
                  </button>
                  <span className="px-4 py-2 text-[#522B5B]">
                    Page {currentPage} sur {totalPages}
                  </span>
                  <button
                    onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    className="px-4 py-2 bg-[#854F6C] text-white rounded-lg disabled:bg-gray-300 hover:bg-[#522B5B] transition-colors"
                  >
                    Suivant
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal */}
        {selected && (
          <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 animate-fade-in">
            <div className="bg-white w-[95%] max-w-2xl p-8 rounded-xl shadow-2xl relative">
              <button
                onClick={() => {
                  setSelected(null);
                  setComment("");
                  setResponseFile(null);
                }}
                className="absolute top-4 right-4 text-gray-500 text-2xl font-bold hover:text-gray-700"
              >
                ×
              </button>

              <h3 className="text-3xl font-bold text-[#522B5B] mb-6">Détail de la Demande</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <p><strong>Référence :</strong> {`REQ-${selected.id.toString().padStart(3, "0")}`}</p>
                <p><strong>Demandeur :</strong> {selected.nom}</p>
                <p><strong>Utilisateur :</strong> {selected.utilisateur}</p>
                <p><strong>Email :</strong> {selected.email}</p>
                <p><strong>Société :</strong> {selected.societe || "-"}</p>
                <p><strong>Poste :</strong> {selected.poste || "-"}</p>
                <p><strong>Service :</strong> {selected.service || "-"}</p>
                <p><strong>Directeur :</strong> {selected.directeur || "-"}</p>
                <p className="col-span-2"><strong>Justification :</strong> {selected.justification}</p>
                <p><strong>Date Début :</strong> {new Date(selected.date_debut).toLocaleDateString()}</p>
                <p><strong>Date Fin :</strong> {selected.date_fin ? new Date(selected.date_fin).toLocaleDateString() : "-"}</p>
                <p><strong>Type Date Fin :</strong> {selected.date_fin_type}</p>
                <p><strong>État :</strong> {selected.etat}</p>
                <p><strong>Créé le :</strong> {new Date(selected.created_at).toLocaleString()}</p>
              </div>
              <div className="mt-6">
                <p className="font-semibold text-[#522B5B] mb-2">Pièces jointes :</p>
                {selected.file_demande ? (
                  <ul className="list-disc ml-6">
                    <li>
                      <a
                        href={`http://localhost:3000${selected.file_demande}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline"
                      >
                        {selected.file_demande.split("/").pop()}
                      </a>
                    </li>
                  </ul>
                ) : (
                  <p className="text-gray-500">Aucune pièce jointe</p>
                )}
              </div>
              <div className="mt-6">
                <p className="font-semibold text-[#522B5B] mb-2">Lignes Sélectionnées :</p>
                {renderSelectedRows(selected.selected_rows)}
              </div>
              <div className="mt-6">
                <p className="font-semibold text-[#522B5B] mb-2">Ajouter un commentaire :</p>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  className="w-full p-3 border rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-[#854F6C]"
                  rows="4"
                  placeholder="Entrez votre commentaire ici..."
                />
              </div>
              <div className="mt-6">
                <p className="font-semibold text-[#522B5B] mb-2">Ajouter une pièce jointe :</p>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => setResponseFile(e.target.files[0])}
                  className="w-full p-3 border rounded-lg shadow-sm"
                />
                <p className="text-sm text-gray-500 mt-1">Formats acceptés : PDF, DOC, DOCX</p>
              </div>
              <div className="flex justify-between mt-8">
                {selected.etat === "Rejetée" ? (
                  <button
                    onClick={() => handleReopen(selected.id)}
                    className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    Réouvrir
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => handleValidation(selected.id, "Validée", comment)}
                      className="bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 transition-colors"
                    >
                      Valider
                    </button>
                    <button
                      onClick={() => handleValidation(selected.id, "Rejetée", comment)}
                      className="bg-red-600 text-white px-6 py-3 rounded-lg hover:bg-red-700 transition-colors"
                    >
                      Rejeter
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default DetailsDemandesEnAttente;