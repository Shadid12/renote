import type { DocumentContent, DocumentSnapshot, SaveDocumentInput } from "@renote/contracts";
import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { isApiError } from "../../lib/api/errors";
import { saveDocument } from "./api";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error" | "conflict";

export function useDocumentSave(
  editor: Editor | null,
  pageId: string,
  initial: DocumentSnapshot,
  editable: boolean,
  migrated: boolean,
) {
  const [status, setStatus] = useState<SaveStatus>(migrated ? "unsaved" : "saved");
  const retry = useRef<() => void>(() => {});
  const dirty = useRef(migrated);

  useEffect(() => {
    if (!editor || !editable) return;
    let base = initial;
    let pending: SaveDocumentInput | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;
    let running = false;
    let blocked = false;
    let version = migrated ? 1 : 0;
    let savedVersion = 0;
    let pendingVersion = 0;
    let latest = editor.getJSON() as DocumentContent;

    function backup() {
      try {
        localStorage.setItem(
          `renote:document:${pageId}:draft`,
          JSON.stringify({
            document: latest,
            generation: base.generation,
            sequence: base.sequence,
          }),
        );
      } catch {
        /* Database saving continues when browser storage is unavailable. */
      }
    }

    async function flush() {
      clearTimeout(timer);
      if (running || blocked || version === savedVersion) return;
      running = true;
      if (!pending) {
        pendingVersion = version;
        pending = {
          document: latest,
          generation: base.generation,
          expectedSequence: base.sequence,
          operationId: crypto.randomUUID(),
        };
      }
      if (active) setStatus("saving");
      try {
        base = await saveDocument(pageId, pending);
        pending = null;
        savedVersion = pendingVersion;
        dirty.current = savedVersion !== version;
        if (dirty.current) backup();
        else {
          try {
            localStorage.removeItem(`renote:document:${pageId}:draft`);
            localStorage.removeItem(`renote:document:${pageId}`);
          } catch {
            /* Optional recovery copy. */
          }
        }
        if (active) setStatus(dirty.current ? "unsaved" : "saved");
      } catch (error) {
        blocked = isApiError(error) && error.status === 409;
        if (active) setStatus(blocked ? "conflict" : "error");
      } finally {
        running = false;
      }
      if (!pending && dirty.current) {
        if (active) timer = setTimeout(() => void flush(), 600);
        else await flush();
      }
    }

    const update = () => {
      version++;
      latest = editor!.getJSON() as DocumentContent;
      dirty.current = true;
      backup();
      if (blocked) return;
      setStatus("unsaved");
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), 600);
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current) event.preventDefault();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    retry.current = () => void flush();
    editor.on("update", update);
    editor.on("blur", flush);
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("online", retry.current);
    document.addEventListener("visibilitychange", onHide);
    if (migrated) {
      backup();
      timer = setTimeout(() => void flush(), 600);
    }
    return () => {
      active = false;
      clearTimeout(timer);
      editor.off("update", update);
      editor.off("blur", flush);
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("online", retry.current);
      document.removeEventListener("visibilitychange", onHide);
      void flush();
    };
  }, [editor, pageId, initial, editable, migrated]);

  return { status, retry: () => retry.current() };
}
