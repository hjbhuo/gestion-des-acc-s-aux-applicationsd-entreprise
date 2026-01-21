import React, { useState, useEffect } from 'react';
import axios from 'axios';

const ListeRejetees = () => {
  const [demandesRejetees, setDemandesRejetees] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const token = localStorage.getItem('token');
  const user = JSON.parse(localStorage.getItem('user')) || {};

  // Fetch rejected requests
  useEffect(() => {
    const fetchRejectedRequests = async () => {
      setLoading(true);
      try {
        const response = await axios.get('http://localhost:3000/demandes/responsable', {
          headers: { Authorization: `Bearer ${token}` },
        });
        // Filter for rejected requests
        const rejected = response.data.filter((d) => d.etat === 'Rejetée');
        setDemandesRejetees(rejected);
        setError(null);
      } catch (err) {
        console.error('Erreur récupération demandes rejetées :', err);
        setError(err.response?.data?.error || 'Erreur serveur');
      } finally {
        setLoading(false);
      }
    };

    if (token && user.name) {
      fetchRejectedRequests();
    }
  }, [token, user.name]);

  const handleVoirCarte = (demandeId) => {
    const demande = demandesRejetees.find((d) => d.id === demandeId);
    setSelectedUser(demande);
  };

  const handleCloseModal = () => {
    setSelectedUser(null);
  };

  // Normalize selected_rows for display
  const renderAcces = (selectedRows) => {
    if (!selectedRows) return <p className="text-gray-500">Aucune donnée</p>;
    try {
      const rows = JSON.parse(selectedRows);
      if (!Array.isArray(rows) || rows.length === 0) return <p className="text-gray-500">Aucune donnée</p>;

      const normalizedRows = rows.map((row) => ({
        activité: row.activite || row.__EMPTY || '-',
        tâche: row.tache || row.__EMPTY_1 || '-',
        fonction: row.fonction || row.__EMPTY_2 || '-',
        code: row.code || row.__EMPTY_3 || '-',
        habilitation: row.habilitations || row.__EMPTY_4 || '-',
      }));

      return (
        <table className="w-full border text-sm text-left">
          <thead className="bg-gray-200">
            <tr>
              <th className="border px-2 py-1">Activité</th>
              <th className="border px-2 py-1">Tâche</th>
              <th className="border px-2 py-1">Fonction</th>
              <th className="border px-2 py-1">Code</th>
              <th className="border px-2 py-1">Habilitation</th>
            </tr>
          </thead>
          <tbody>
            {normalizedRows.map((acc, idx) => (
              <tr key={idx}>
                <td className="border px-2 py-1">{acc.activité}</td>
                <td className="border px-2 py-1">{acc.tâche}</td>
                <td className="border px-2 py-1">{acc.fonction}</td>
                <td className="border px-2 py-1">{acc.code}</td>
                <td className="border px-2 py-1">{acc.habilitation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    } catch (err) {
      console.error('Erreur parsing selected_rows :', err);
      return <p className="text-red-600">Erreur de format</p>;
    }
  };

  return (
    <div className="p-6 bg-gray-100 min-h-screen text-black">
      {!selectedUser ? (
        <>
          <h2 className="text-2xl font-bold text-[#522B5B] mb-6">📋 Liste des Demandes Rejetées</h2>
          {loading ? (
            <p className="text-center text-gray-500 animate-pulse">Chargement...</p>
          ) : error ? (
            <p className="text-center text-red-600 bg-red-100 p-4 rounded-lg">{error}</p>
          ) : (
            <table className="w-full table-auto bg-white shadow rounded-lg overflow-hidden text-sm">
              <thead className="bg-[#DFB6B2] text-[#522B5B]">
                <tr>
                  <th className="px-4 py-2 text-left">Référence</th>
                  <th className="px-4 py-2 text-left">Utilisateur</th>
                  <th className="px-4 py-2 text-left">Demandeur</th>
                  <th className="px-4 py-2 text-left">Société</th>
                  <th className="px-4 py-2 text-left">Date Rejet</th>
                  <th className="px-4 py-2 text-left">Action</th>
                </tr>
              </thead>
              <tbody>
                {demandesRejetees.length > 0 ? (
                  demandesRejetees.map((demande) => (
                    <tr key={demande.id} className="border-b hover:bg-gray-50">
                      <td className="px-4 py-2">{`REQ-${demande.id.toString().padStart(3, '0')}`}</td>
                      <td className="px-4 py-2">{demande.utilisateur}</td>
                      <td className="px-4 py-2">{demande.nom}</td>
                      <td className="px-4 py-2">{demande.societe || '-'}</td>
                      <td className="px-4 py-2">{new Date(demande.created_at).toLocaleDateString()}</td>
                      <td className="px-4 py-2">
                        <button
                          onClick={() => handleVoirCarte(demande.id)}
                          className="text-white bg-[#522B5B] hover:bg-[#854F6C] px-3 py-1 rounded"
                        >
                          Voir la carte
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="px-4 py-2 text-center text-gray-500">
                      Aucune demande rejetée
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </>
      ) : (
        <div
          className="fixed inset-0 bg-black bg-opacity-70 z-50 flex justify-center items-center"
          onClick={handleCloseModal}
        >
          <div
            className="bg-white rounded-lg w-full max-w-4xl p-8 space-y-6 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={handleCloseModal}
              className="absolute top-4 right-4 text-white bg-[#522B5B] hover:bg-[#854F6C] rounded-full p-2"
            >
              X
            </button>
            <h2 className="text-2xl font-bold text-[#522B5B] mb-6">Détails de la Demande Rejetée</h2>
            <div className="grid grid-cols-1 gap-6">
              <div className="bg-white shadow-md rounded-lg p-6 space-y-6 border border-red-500">
                <div className="flex justify-between items-start flex-wrap gap-2">
                  <div>
                    <h3 className="text-xl font-semibold text-[#2C3E50]">👤 Utilisateur: {selectedUser.utilisateur}</h3>
                    <p><strong>📎 Référence:</strong> {`REQ-${selectedUser.id.toString().padStart(3, '0')}`}</p>
                    <p><strong>📧 Demandeur:</strong> {selectedUser.nom}</p>
                    <p><strong>📧 Email:</strong> {selectedUser.email}</p>
                  </div>
                  <div>
                    <span className="text-red-600 font-bold text-lg">❌ Rejetée</span>
                    <p className="text-sm text-gray-600">Date Rejet: {new Date(selectedUser.created_at).toLocaleDateString()}</p>
                  </div>
                </div>
                <div>
                  <h4 className="font-semibold mb-2">📝 Justification</h4>
                  <p>{selectedUser.justification}</p>
                </div>
                <div>
                  <h4 className="font-semibold mb-2">🔐 Accès Rejetés</h4>
                  {renderAcces(selectedUser.selected_rows)}
                </div>
                {selectedUser.file_demande && (
                  <div>
                    <h4 className="font-semibold mb-2">📎 Pièces Jointes</h4>
                    <ul className="list-disc pl-5 text-sm">
                      <li>
                        <a
                          href={`http://localhost:3000${selectedUser.file_demande}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 underline"
                        >
                          {selectedUser.file_demande.split('/').pop()}
                        </a>
                      </li>
                    </ul>
                  </div>
                )}
                <div className="flex flex-col md:flex-row md:space-x-4">
                  <div className="w-full">
                    <label className="block text-sm font-medium text-gray-700">📅 Date Début</label>
                    <input
                      type="date"
                      value={selectedUser.date_debut}
                      disabled
                      className="mt-1 p-2 border rounded w-full bg-gray-200"
                    />
                  </div>
                  <div className="w-full mt-4 md:mt-0">
                    <label className="block text-sm font-medium text-gray-700">📅 Date Fin</label>
                    <input
                      type="date"
                      value={selectedUser.date_fin || ''}
                      disabled
                      className="mt-1 p-2 border rounded w-full bg-gray-200"
                    />
                  </div>
                </div>
                <div>
                  <h4 className="font-semibold text-red-700 mb-2">📄 Détails</h4>
                  <p><strong>Poste:</strong> {selectedUser.poste || '-'}</p>
                  <p><strong>Service:</strong> {selectedUser.service || '-'}</p>
                  <p><strong>Directeur:</strong> {selectedUser.directeur || '-'}</p>
                  <p><strong>Société:</strong> {selectedUser.societe || '-'}</p>
                  <p><strong>Type Date Fin:</strong> {selectedUser.date_fin_type}</p>
                  {selectedUser.commentaire_responsable && (
                    <p><strong>Commentaire:</strong> {selectedUser.commentaire_responsable}</p>
                  )}
                </div>
                <div className="pt-4 flex justify-end">
                  <button className="bg-[#854F6C] hover:bg-[#522B5B] text-white px-4 py-2 rounded">
                    📥 Télécharger la carte
                  </button>
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-sm font-medium text-gray-700">Ajouter un fichier</label>
                <input
                  type="file"
                  className="mt-1 p-2 border border-red-500 rounded w-full bg-gray-200"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ListeRejetees;