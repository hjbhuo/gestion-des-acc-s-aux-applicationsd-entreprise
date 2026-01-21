import React, { useState, useEffect, useMemo } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";

const Demandes = () => {
  const [data, setData] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [comment, setComment] = useState("");
  const [responseFile, setResponseFile] = useState(null);
  const [sortConfig, setSortConfig] = useState({ key: null, direction: null });
  const [filter, setFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem("user")) || {};
  const token = localStorage.getItem("token");

  // Fetch access requests
  useEffect(() => {
    if (!user.name || !token) {
      setError("Veuillez vous connecter pour accéder aux demandes.");
      navigate("/login");
      return;
    }
    fetchRequests();
  }, [user.name, token, navigate]);

  const fetchRequests = async () => {
    setLoading(true);
    try {
      const response = await axios.get("http://localhost:3000/demandes/responsable", {
        headers: { Authorization: `Bearer ${token}` },
      });
      console.log('📥 Données reçues du serveur :', response.data);
      setData(response.data);
      setError(null);
    } catch (error) {
      const errMsg = error.response?.data?.error || "Erreur de récupération des demandes.";
      console.error("Erreur de récupération des demandes :", errMsg);
      setError(errMsg);
      if (error.response?.status === 401) navigate("/login");
    } finally {
      setLoading(false);
    }
  };

  // Handle validation with comment and file
  const handleValidation = async (id, etat) => {
    try {
      const formData = new FormData();
      formData.append("etat", etat);
      if (comment) formData.append("comment", comment);
      if (responseFile) formData.append("fichierReponse", responseFile);

      await axios.put(`http://localhost:3000/demandes/${id}`, formData, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "multipart/form-data",
        },
      });
      setData((prev) =>
        prev.map((item) => (item.id === id ? { ...item, etat, comment } : item))
      );
      setSelected(null);
      setComment("");
      setResponseFile(null);
    } catch (error) {
      console.error("Erreur lors de la validation :", error.response?.data?.error);
      setError(error.response?.data?.error || "Erreur lors de la validation.");
    }
  };

  // Render selected_rows
  const renderSelectedRows = (selectedRows) => {
    console.log('📋 Rendering selected_rows :', selectedRows);
    if (!selectedRows) return <p className="text-gray-500">Aucune donnée</p>;
    try {
      const rows = JSON.parse(selectedRows);
      if (!Array.isArray(rows) || rows.length === 0) return <p className="text-gray-500">Aucune donnée</p>;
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
              {rows.map((row, index) => (
                <tr key={index} className="hover:bg-gray-50 transition-colors">
                  <td className="border border-gray-300 p-3">{row.activite || "-"}</td>
                  <td className="border border-gray-300 p-3">{row.tache || "-"}</td>
                  <td className="border border-gray-300 p-3">{row.fonction || "-"}</td>
                  <td className="border border-gray-300 p-3">{row.code || "-"}</td>
                  <td className="border border-gray-300 p-3">{row.habilitations || "-"}</td>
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

    const sortedData = [...data].sort((a, b) => {
      if (a[key] < b[key]) return direction === "ascending" ? -1 : 1;
      if (a[key] > b[key]) return direction === "ascending" ? 1 : -1;
      return 0;
    });
    setData(sortedData);
  };

  // Filtering and pagination
  const filteredData = useMemo(() => {
    return data.filter(
      (item) =>
        item.nom.toLowerCase().includes(filter.toLowerCase()) ||
        item.utilisateur.toLowerCase().includes(filter.toLowerCase()) ||
        item.societe?.toLowerCase().includes(filter.toLowerCase())
    );
  }, [data, filter]);

  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredData.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredData, currentPage]);

  const totalPages = Math.ceil(filteredData.length / itemsPerPage);

  return (
    <div className="p-8 bg-gray-100 min-h-screen">
      <div className="max-w-7xl mx-auto">
        <h2 className="text-4xl font-extrabold text-center text-[#522B5B] bg-[#DFB6B2] py-4 rounded-lg shadow-md mb-8 animate-fade-in">
          Gestion des Demandes
        </h2>

        {/* Controls */}
        <div className="flex justify-between mb-6">
          <input
            type="text"
            placeholder="Filtrer par demandeur, utilisateur ou société..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-1/3 p-3 border rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-[#854F6C]"
          />
          <button
            onClick={fetchRequests}
            className="bg-[#854F6C] text-white px-6 py-3 rounded-lg hover:bg-[#522B5B] transition-colors"
          >
            Actualiser
          </button>
        </div>

        {loading ? (
          <p className="text-center text-gray-500 animate-pulse">Chargement...</p>
        ) : error ? (
          <p className="text-center text-red-600 bg-red-100 p-4 rounded-lg">{error}</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full bg-white rounded-lg shadow-lg">
                <thead>
                  <tr className="bg-[#DFB6B2] text-left text-[#522B5B]">
                    <th
                      className="p-4 cursor-pointer hover:bg-[#cfa4a8]"
                      onClick={() => sortData("id")}
                    >
                      Référence {sortConfig.key === "id" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th
                      className="p-4 cursor-pointer hover:bg-[#cfa4a8]"
                      onClick={() => sortData("nom")}
                    >
                      Demandeur {sortConfig.key === "nom" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th
                      className="p-4 cursor-pointer hover:bg-[#cfa4a8]"
                      onClick={() => sortData("utilisateur")}
                    >
                      Utilisateur {sortConfig.key === "utilisateur" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th
                      className="p-4 cursor-pointer hover:bg-[#cfa4a8]"
                      onClick={() => sortData("societe")}
                    >
                      Société {sortConfig.key === "societe" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th
                      className="p-4 cursor-pointer hover:bg-[#cfa4a8]"
                      onClick={() => sortData("date_debut")}
                    >
                      Date {sortConfig.key === "date_debut" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th
                      className="p-4 cursor-pointer hover:bg-[#cfa4a8]"
                      onClick={() => sortData("etat")}
                    >
                      État {sortConfig.key === "etat" && (sortConfig.direction === "ascending" ? "↑" : "↓")}
                    </th>
                    <th className="p-4">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedData.length > 0 ? (
                    paginatedData.map((d) => (
                      <tr key={d.id} className="border-b hover:bg-gray-50 transition-colors">
                        <td className="p-4">{`REQ-${d.id.toString().padStart(3, "0")}`}</td>
                        <td className="p-4">{d.nom}</td>
                        <td className="p-4">{d.utilisateur}</td>
                        <td className="p-4">{d.societe || "-"}</td>
                        <td className="p-4">{new Date(d.date_debut).toLocaleDateString()}</td>
                        <td className="p-4">
                          <span
                            className={`px-3 py-1 rounded-full text-sm ${
                              d.etat === "Validée"
                                ? "bg-green-100 text-green-800"
                                : d.etat === "Rejetée"
                                ? "bg-red-100 text-red-800"
                                : "bg-yellow-100 text-yellow-800"
                            }`}
                          >
                            {d.etat}
                          </span>
                        </td>
                        <td className="p-4">
                          <button
                            onClick={() => setSelected(d)}
                            className="bg-[#854F6C] text-white px-4 py-2 rounded-lg hover:bg-[#522B5B] transition-colors"
                          >
                            Détail
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="p-4 text-center text-gray-500">
                        Aucune demande trouvée
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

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
                <p><strong  className="col-span-2"><strong>Date Fin :</strong> {selected.date_fin ? new Date(selected.date_fin).toLocaleDateString() : "-"}</p>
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
                {selected.file_reponse && (
                  <ul className="list-disc ml-6 mt-2">
                    <li>
                      <a
                        href={`http://localhost:3000${selected.file_reponse}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline"
                      >
                        Réponse : {selected.file_reponse.split("/").pop()}
                      </a>
                    </li>
                  </ul>
                )}
              </div>
              <div className="mt-6">
                <p className="font-semibold text-[#522B5B] mb-2">Lignes Sélectionnées :</p>
                {renderSelectedRows(selected.selected_rows)}
              </div>
              {selected.comment && (
                <div className="mt-6">
                  <p className="font-semibold text-[#522B5B] mb-2">Commentaire :</p>
                  <p className="text-gray-700">{selected.comment}</p>
                </div>
              )}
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
              </div>
              <div className="flex justify-between mt-8">
                <button
                  onClick={() => handleValidation(selected.id, "Validée")}
                  className="bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 transition-colors"
                >
                  Valider
                </button>
                <button
                  onClick={() => handleValidation(selected.id, "Rejetée")}
                  className="bg-red-600 text-white px-6 py-3 rounded-lg hover:bg-red-700 transition-colors"
                >
                  Rejeter
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Demandes;