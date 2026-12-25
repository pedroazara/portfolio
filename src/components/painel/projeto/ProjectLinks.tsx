import React, { useRef, useState } from "react";
import { Pencil, Unlink } from "lucide-react";
import WorkspaceDialog from "../../admin/WorkspaceDialog";
import type { PersonalWorkspaceData } from "../../../hooks/usePersonalWorkspace";
import { createLink, type AdminLink } from "../../../lib/adminToolsService";
import { useToast } from "../Toast";
import { errorMessage, referenceUrl } from "./shared";
import type { ProjectWriter } from "./useProjectWriter";

interface ProjectLinksProps {
  writer: ProjectWriter;
  workspace: PersonalWorkspaceData;
  unavailable: boolean;
  onOpenLink: (id: string) => void;
}

export default function ProjectLinks({ writer, workspace, unavailable, onOpenLink }: ProjectLinksProps) {
  const { project } = writer;
  const notify = useToast();
  const [picker, setPicker] = useState(false);
  const [pickerIds, setPickerIds] = useState<string[]>([]);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerError, setPickerError] = useState("");
  // Os vínculos de quando o seletor abriu: ao salvar, entram e saem só os que ele marcou e desmarcou.
  const pickerBase = useRef<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [pasted, setPasted] = useState("");
  const [created, setCreated] = useState<AdminLink[]>([]);
  const links = workspace.links.filter((link) => project.link_ids.includes(link.id));
  const query = pickerQuery.trim().toLocaleLowerCase("pt-BR");
  // Os criados aqui entram já, antes de a lista do espaço recarregar.
  const known = [...created.filter((link) => !workspace.links.some((other) => other.id === link.id)), ...workspace.links];
  const options = known.filter((link) => `${link.title} ${link.url}`.toLocaleLowerCase("pt-BR").includes(query));

  /** "Colar endereço": salva o link novo em Links e já o marca para este projeto. */
  const addPasted = async () => {
    const entered = pasted.trim();
    if (!entered || busy) return;
    const url = referenceUrl(/^[a-z][a-z\d+.-]*:/i.test(entered) ? entered : `https://${entered}`);
    if (!url) {
      setPickerError("Esse endereço não parece um link. Cole um que comece com https://.");
      return;
    }
    setBusy(true);
    setPickerError("");
    try {
      const link = await createLink({ url, title: new URL(url).hostname.replace(/^www\./, "") });
      setCreated((current) => [link, ...current]);
      setPickerIds((current) => [...current, link.id]);
      setPasted("");
    } catch (cause) {
      setPickerError(errorMessage(cause, "Não deu para salvar o link. Tente de novo."));
    } finally {
      setBusy(false);
    }
  };

  const save = async (change: (ids: string[]) => string[], after: () => void, onError: (message: string) => void) => {
    if (busy) return;
    setBusy(true);
    try {
      await writer.writeProject((latest) => ({ link_ids: change(latest.link_ids) }));
      after();
    } catch (cause) {
      onError(errorMessage(cause, "Não deu para salvar. Tente de novo."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="pn-cad-links" aria-label="Links do projeto">
      <div className="pn-cad-side-head">
        <h2>Links</h2>
        <button
          type="button"
          className="pn-link"
          disabled={busy || unavailable}
          onClick={() => {
            setPickerIds([...project.link_ids]);
            pickerBase.current = [...project.link_ids];
            setPickerQuery("");
            setPickerError("");
            setPasted("");
            setPicker(true);
          }}
        >
          + Link
        </button>
      </div>
      {links.length > 0 && (
        <ul className="pn-list">
          {links.map((link) => (
            <li key={link.id} className="pn-item pn-link-row">
              <a
                className="pn-item-body pn-item-link"
                href={referenceUrl(link.url)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Abrir link ${link.title || link.url} em nova aba`}
              >
                {link.title || link.url}
              </a>
              <div className="pn-item-actions">
                <button
                  type="button"
                  className="pn-icon-button"
                  title="Editar link"
                  aria-label={`Editar link ${link.title || link.url}`}
                  onClick={() => onOpenLink(link.id)}
                >
                  <Pencil size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="pn-icon-button"
                  title="Tirar do projeto"
                  aria-label={`Desvincular link ${link.title || link.url}`}
                  disabled={busy}
                  onClick={() =>
                    void save(
                      (ids) => ids.filter((item) => item !== link.id),
                      () => notify({ message: "Link tirado do projeto. Ele continua em Links." }),
                      (message) => notify({ message, tone: "error" }),
                    )
                  }
                >
                  <Unlink size={14} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {picker && (
        <WorkspaceDialog title="Adicionar links" onClose={() => !busy && setPicker(false)}>
          <form
            className="pn-form"
            onSubmit={(event) => {
              event.preventDefault();
              const added = pickerIds.filter((id) => !pickerBase.current.includes(id));
              const removed = pickerBase.current.filter((id) => !pickerIds.includes(id));
              void save(
                (ids) => [...ids.filter((id) => !removed.includes(id)), ...added.filter((id) => !ids.includes(id))],
                () => setPicker(false),
                setPickerError,
              );
            }}
          >
            <span className="pn-add pn-link-paste">
              <input
                data-autofocus
                type="url"
                inputMode="url"
                aria-label="Colar endereço de um link novo"
                placeholder="Colar endereço"
                value={pasted}
                disabled={busy}
                onChange={(event) => setPasted(event.target.value)}
                onKeyDown={(event) => {
                  // Enter aqui salva o link novo, não o formulário.
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  void addPasted();
                }}
              />
              {pasted.trim() && (
                <button type="button" className="pn-chip-button" disabled={busy} onClick={() => void addPasted()}>
                  Adicionar
                </button>
              )}
            </span>
            <input
              type="search"
              className="pn-search"
              aria-label="Buscar links para vincular"
              placeholder="Buscar"
              value={pickerQuery}
              onChange={(event) => setPickerQuery(event.target.value)}
            />
            <div className="pn-picker">
              {!known.length ? (
                <p className="pn-quiet">Nenhum link salvo ainda.</p>
              ) : options.length ? (
                options.map((link) => (
                  <label key={link.id} className="pn-picker-option">
                    <input
                      type="checkbox"
                      checked={pickerIds.includes(link.id)}
                      disabled={busy}
                      onChange={(event) =>
                        setPickerIds((current) =>
                          event.target.checked ? [...current, link.id] : current.filter((id) => id !== link.id),
                        )
                      }
                    />
                    <span>
                      <strong>{link.title || link.url}</strong>
                      <small>{link.url}</small>
                    </span>
                  </label>
                ))
              ) : (
                <p className="pn-quiet">Nada encontrado.</p>
              )}
            </div>
            {pickerError && (
              <p className="pn-error" role="alert">
                {pickerError}
              </p>
            )}
            <div className="pn-dialog-footer">
              <button type="button" className="pn-button" disabled={busy} onClick={() => setPicker(false)}>
                Cancelar
              </button>
              <button type="submit" className="pn-button pn-button-primary" disabled={busy}>
                {busy ? "Salvando…" : "Salvar vínculos"}
              </button>
            </div>
          </form>
        </WorkspaceDialog>
      )}
    </section>
  );
}
