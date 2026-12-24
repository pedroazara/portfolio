import React, { useEffect, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { changePassword, describeAuthError, currentUser } from "../../lib/auth";

/** Conta de quem administra o site: o e-mail e a troca de senha, recolhida. */
export default function SecurityTab({ language }: { language: "pt" | "en" }) {
  const t = (pt: string, en: string) => (language === "en" ? en : pt);

  const [email, setEmail] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    currentUser()
      .then((user) => setEmail(user?.email ?? null))
      .catch(() => setEmail(null));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!currentPassword || !newPassword || !confirmNewPassword) {
      setError(t("Todos os campos são obrigatórios.", "All fields are required."));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError(t("A nova senha e a confirmação não coincidem.", "The new password and confirmation don't match."));
      return;
    }
    if (newPassword.length < 6) {
      setError(t("A nova senha deve ter pelo menos 6 caracteres.", "The new password must be at least 6 characters."));
      return;
    }

    setIsLoading(true);
    try {
      await changePassword(currentPassword, newPassword);
      setSuccess(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
    } catch (err) {
      console.warn("Falha ao alterar senha:", (err as { code?: string })?.code);
      setError(describeAuthError(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="pn-account">
      {email && <p className="pn-mono pn-account-email">{email}</p>}
      <button type="button" className="pn-disclosure" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <ChevronDown size={16} aria-hidden="true" className="pn-disclosure-icon" />
        {t("Trocar senha", "Change password")}
      </button>
      {open && (
        <form onSubmit={handleSubmit} className="pn-form pn-inline-form">
          {success && (
            <p role="status" className="pn-quiet">
              {t("Senha alterada.", "Password changed.")}
            </p>
          )}
          <label className="pn-field">
            <span>{t("Senha atual", "Current password")}</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              disabled={isLoading}
              value={currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                setSuccess(false);
              }}
            />
          </label>
          <label className="pn-field">
            <span>{t("Nova senha", "New password")}</span>
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              disabled={isLoading}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </label>
          <label className="pn-field">
            <span>{t("Repetir a nova senha", "Repeat the new password")}</span>
            <input
              type="password"
              autoComplete="new-password"
              required
              disabled={isLoading}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="pn-error">
              {error}
            </p>
          )}
          <div>
            <button type="submit" className="pn-button" disabled={isLoading}>
              {isLoading && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
              {isLoading ? t("Salvando…", "Saving…") : t("Trocar senha", "Change password")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
