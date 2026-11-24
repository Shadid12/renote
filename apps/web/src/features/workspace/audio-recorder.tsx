import { useEffect, useRef, useState } from "react";
import { type Editor, type EditorEvents } from "@tiptap/core";
import type { SelectionBookmark } from "@tiptap/pm/state";
import { Button, Dialog } from "@renote/ui";
import { Mic, Pause, Play, Square } from "lucide-react";
import { formatRecordingTime, MAX_AUDIO_SIZE, RECORDING_TYPES, uploadRecording } from "./audio";

type RecordingState =
  "idle" | "requesting" | "recording" | "paused" | "stopping" | "preview" | "uploading";

export function AudioRecorder({
  editor,
  editable,
  pageId,
}: {
  editor: Editor | null;
  editable: boolean;
  pageId: string;
}) {
  // Changing pages or losing edit access discards the active session and releases
  // its microphone, pending permission request, preview URL, and upload.
  return (
    <AudioRecorderSession
      key={`${pageId}:${editable}`}
      editor={editor}
      editable={editable}
      pageId={pageId}
    />
  );
}

function AudioRecorderSession({
  editor,
  editable,
  pageId,
}: {
  editor: Editor | null;
  editable: boolean;
  pageId: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<RecordingState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");
  const [recording, setRecording] = useState<Blob | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const upload = useRef<AbortController | null>(null);
  const selection = useRef<SelectionBookmark | null>(null);
  const session = useRef(0);
  const elapsed = useRef(0);
  const started = useRef(0);

  function release() {
    session.current++;
    upload.current?.abort();
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
    stream.current?.getTracks().forEach((track) => track.stop());
    recorder.current = null;
    stream.current = null;
  }

  useEffect(() => {
    if (!editor) return;
    const map = ({ transaction }: EditorEvents["transaction"]) => {
      if (selection.current) selection.current = selection.current.map(transaction.mapping);
    };
    editor.on("transaction", map);
    return () => {
      editor.off("transaction", map);
      release();
    };
  }, [editor]);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  useEffect(() => {
    if (state !== "recording") return;
    const timer = window.setInterval(
      () => setSeconds((elapsed.current + Date.now() - started.current) / 1000),
      250,
    );
    return () => window.clearInterval(timer);
  }, [state]);

  useEffect(() => {
    if (!open) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [open]);

  function close() {
    release();
    selection.current = null;
    setOpen(false);
    setRecording(null);
    setPreview("");
    setState("idle");
  }

  async function start() {
    if (!editable || !editor?.isEditable) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(
        "Audio recording is not supported here. Use a supported browser over HTTPS or localhost.",
      );
      return;
    }
    const token = ++session.current;
    setState("requesting");
    setError("");
    setRecording(null);
    setPreview("");
    setSeconds(0);
    elapsed.current = 0;
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (token !== session.current) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = input;
      const mimeType = RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType)
        throw new Error("Your browser does not support a compatible audio recording format.");
      const current = new MediaRecorder(input, { mimeType, audioBitsPerSecond: 64000 });
      recorder.current = current;
      const chunks: Blob[] = [];
      let size = 0;
      current.ondataavailable = (event) => {
        if (token !== session.current || !event.data.size) return;
        chunks.push(event.data);
        size += event.data.size;
        if (size >= MAX_AUDIO_SIZE && current.state !== "inactive") {
          setError("The 20 MB limit was reached. Review this recording or record a shorter one.");
          setState("stopping");
          current.stop();
        }
      };
      current.onstop = () => {
        input.getTracks().forEach((track) => track.stop());
        if (token !== session.current) return;
        if (started.current) elapsed.current += Date.now() - started.current;
        started.current = 0;
        setSeconds(elapsed.current / 1000);
        const blob = new Blob(chunks, { type: current.mimeType || mimeType });
        if (!blob.size || blob.size > MAX_AUDIO_SIZE) {
          setError(
            blob.size
              ? "The recording exceeds 20 MB. Please record a shorter one."
              : "No audio was captured. Please try again.",
          );
          setState("idle");
          return;
        }
        setRecording(blob);
        setPreview(URL.createObjectURL(blob));
        setState("preview");
      };
      current.onerror = () => {
        if (token !== session.current) return;
        release();
        setError("Recording was interrupted. Please try again.");
        setState("idle");
      };
      started.current = Date.now();
      current.start(1000);
      setState("recording");
    } catch (reason) {
      if (token !== session.current) return;
      release();
      setState("idle");
      setError(
        reason instanceof DOMException && reason.name === "NotAllowedError"
          ? "Microphone access was denied. Allow microphone access in your browser and try again."
          : reason instanceof DOMException && reason.name === "NotFoundError"
            ? "No microphone was found. Connect a microphone and try again."
            : reason instanceof Error
              ? reason.message
              : "Could not start recording. Please try again.",
      );
    }
  }

  function pauseOrResume() {
    const current = recorder.current;
    if (!current || current.state === "inactive") return;
    if (current.state === "recording") {
      current.pause();
      elapsed.current += Date.now() - started.current;
      started.current = 0;
      setSeconds(elapsed.current / 1000);
      setState("paused");
    } else {
      current.resume();
      started.current = Date.now();
      setState("recording");
    }
  }

  async function save() {
    if (!recording || !editable || !editor?.isEditable || state === "uploading") return;
    const controller = new AbortController();
    upload.current = controller;
    setState("uploading");
    setError("");
    try {
      const assetId = await uploadRecording(pageId, recording, controller.signal);
      if (controller.signal.aborted || editor.isDestroyed || !editor.isEditable) return;
      if (selection.current)
        editor.view.dispatch(
          editor.state.tr.setSelection(selection.current.resolve(editor.state.doc)),
        );
      const inserted = editor
        .chain()
        .focus()
        .insertContent({
          type: "audio",
          attrs: { assetId, title: "Audio recording", duration: Math.round(seconds) },
        })
        .run();
      if (!inserted)
        throw new Error(
          "Could not insert the recording. Try placing the cursor elsewhere in the note.",
        );
      close();
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(
          reason instanceof Error
            ? reason.message
            : "Could not save the recording. Please try again.",
        );
        setState("preview");
      }
    }
  }

  return (
    <>
      <button
        type="button"
        className="docx-toolbar-button"
        aria-label="Record audio"
        title="Record audio"
        disabled={!editable || !editor}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          selection.current = editor!.state.selection.getBookmark();
          setError("");
          setState("idle");
          setSeconds(0);
          setOpen(true);
        }}
      >
        <Mic size={17} />
      </button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title="Record audio"
        description="Record your microphone and add the audio to this note. Playback only — summaries and transcription are not available yet."
      >
        <div className="audio-recorder">
          <div className={`audio-recorder-clock ${state === "recording" ? "is-recording" : ""}`}>
            <Mic size={24} aria-hidden="true" />
            <span>{formatRecordingTime(seconds)}</span>
          </div>
          <p className="text-sm text-ink-muted" role="status">
            {
              {
                idle: "Ready to record · up to 20 MB",
                requesting: "Waiting for microphone access…",
                recording: "Recording…",
                paused: "Recording paused",
                stopping: "Preparing recording…",
                preview: "Review your recording before adding it",
                uploading: "Saving recording…",
              }[state]
            }
          </p>
          {preview ? (
            <audio controls preload="metadata" src={preview} aria-label="Recording preview" />
          ) : null}
          {error ? (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={close}>
              {state === "idle" ? "Cancel" : "Discard"}
            </Button>
            {state === "idle" || state === "preview" ? (
              <Button
                type="button"
                variant={state === "preview" ? "secondary" : "primary"}
                onClick={() => void start()}
              >
                {state === "preview" ? "Record again" : "Start recording"}
              </Button>
            ) : null}
            {state === "recording" || state === "paused" ? (
              <>
                <Button type="button" variant="secondary" onClick={pauseOrResume}>
                  {state === "paused" ? <Play size={16} /> : <Pause size={16} />}
                  {state === "paused" ? "Resume" : "Pause"}
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    setState("stopping");
                    recorder.current?.stop();
                  }}
                >
                  <Square size={16} />
                  Stop recording
                </Button>
              </>
            ) : null}
            {state === "preview" || state === "uploading" ? (
              <Button
                type="button"
                disabled={!editable || state === "uploading"}
                onClick={() => void save()}
              >
                {state === "uploading" ? "Saving…" : "Add to note"}
              </Button>
            ) : null}
          </div>
        </div>
      </Dialog>
    </>
  );
}
