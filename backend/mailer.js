// backend/mailer.js
const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: "TON_EMAIL@gmail.com", // mets ton email
    pass: "TON_MDP_APPLICATION", // le mot de passe d’application de Gmail
  },
});

const sendResetLink = (email, token) => {
  const resetLink = `http://localhost:5173/reset-password/${token}`;

  const mailOptions = {
    from: "TON_EMAIL@gmail.com",
    to: email,
    subject: "🔐 Réinitialisation de mot de passe",
    html: `
      <h3>Bonjour,</h3>
      <p>Voici votre lien pour réinitialiser votre mot de passe :</p>
      <a href="${resetLink}">${resetLink}</a>
      <p>Ce lien est valable pendant 1 heure.</p>
    `,
  };

  return transporter.sendMail(mailOptions);
};

module.exports = { sendResetLink };
