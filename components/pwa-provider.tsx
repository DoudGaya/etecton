"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Download, RefreshCw, Smartphone, Check, Share } from "lucide-react";
import { Modal } from "./ui";

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice?: Promise<{ outcome: string }>;
}
type AppNavigator = Navigator & {
  standalone?: boolean;
  install?: () => Promise<unknown>;
};
interface PwaState {
  installed: boolean;
  ready: boolean;
  online: boolean;
  available: boolean;
  installing: boolean;
  install: () => void;
}
const PwaContext = createContext<PwaState>({
  installed: false,
  ready: false,
  online: true,
  available: false,
  installing: false,
  install: () => {},
});
export const usePwa = () => useContext(PwaContext);

export function PwaProvider({ children }: { children: ReactNode }) {
  const [installed, setInstalled] = useState(false),
    [ready, setReady] = useState(false),
    [online, setOnline] = useState(true);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null),
    [nativeInstall, setNativeInstall] = useState(false);
  const [installing, setInstalling] = useState(false),
    [help, setHelp] = useState(false),
    [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null),
    [updateNote, setUpdateNote] = useState("");
  const updateRequested = useRef(false);
  useEffect(() => {
    let active = true;
    let registration: ServiceWorkerRegistration | undefined;
    const mode = window.matchMedia("(display-mode: standalone)");
    const status = () => {
      if (active) {
        setInstalled(mode.matches || !!(navigator as AppNavigator).standalone);
        setOnline(navigator.onLine);
        setNativeInstall(
          typeof (navigator as AppNavigator).install === "function",
        );
      }
    };
    queueMicrotask(status);
    const before = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const completed = () => {
      setInstalled(true);
      setPrompt(null);
      setMessage("E-Tecton is installed.");
    };
    const changed = () => {
      if (updateRequested.current) window.location.reload();
    };
    const found = () => {
      const worker = registration?.installing;
      if (worker)
        worker.addEventListener("statechange", () => {
          if (
            active &&
            worker.state === "installed" &&
            navigator.serviceWorker.controller
          )
            setWaiting(registration?.waiting || worker);
        });
    };
    window.addEventListener("beforeinstallprompt", before);
    window.addEventListener("appinstalled", completed);
    window.addEventListener("online", status);
    window.addEventListener("offline", status);
    mode.addEventListener("change", status);
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.addEventListener("controllerchange", changed);
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((reg) => {
          registration = reg;
          if (!active) return;
          void navigator.serviceWorker.ready.then(() => {
            if (active) setReady(true);
          });
          if (reg.waiting) setWaiting(reg.waiting);
          reg.addEventListener("updatefound", found);
        })
        .catch(() => {
          if (active) setReady(false);
        });
    }
    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", before);
      window.removeEventListener("appinstalled", completed);
      window.removeEventListener("online", status);
      window.removeEventListener("offline", status);
      mode.removeEventListener("change", status);
      registration?.removeEventListener("updatefound", found);
      if ("serviceWorker" in navigator)
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          changed,
        );
    };
  }, []);
  async function install() {
    setMessage("");
    setInstalling(true);
    try {
      const nav = navigator as AppNavigator;
      if (nav.install) await nav.install();
      else if (prompt) {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        if (choice?.outcome === "dismissed")
          setMessage("You can install E-Tecton later from the browser menu.");
        setPrompt(null);
      } else setHelp(true);
    } catch {
      setHelp(true);
      setMessage("Use the browser menu to install E-Tecton.");
    } finally {
      setInstalling(false);
    }
  }
  function update() {
    if (document.querySelector("dialog[open]")) {
      setUpdateNote("Save or close your open form before updating.");
      return;
    }
    if (
      !window.confirm(
        "Update E-Tecton now? Save any unfinished work before continuing.",
      )
    )
      return;
    updateRequested.current = true;
    waiting?.postMessage({ type: "ACTIVATE_UPDATE" });
  }
  return (
    <PwaContext.Provider
      value={{
        installed,
        ready,
        online,
        available: nativeInstall || !!prompt,
        installing,
        install,
      }}
    >
      {children}
      {waiting && (
        <aside className="pwa-update" role="status">
          <span>
            A new E-Tecton version is ready.
            {updateNote && <small>{updateNote}</small>}
          </span>
          <button type="button" onClick={update}>
            <RefreshCw size={15} />
            Update app
          </button>
        </aside>
      )}
      {help && (
        <Modal
          title="Use E-Tecton as an app"
          description="Keep your workspace on your home screen."
          onClose={() => setHelp(false)}
        >
          <div className="modal-body install-instructions">
            <Smartphone size={34} />
            <h3>Install on this device</h3>
            <p>
              <strong>Android or computer</strong>
              <br />
              Open your browser menu and choose <b>Install app</b> or{" "}
              <b>Add to home screen</b>.
            </p>
            <p>
              <strong>iPhone or iPad</strong>
              <br />
              <Share size={15} /> Open the Share menu, then choose{" "}
              <b>Add to Home Screen</b>. Choose <b>Open as Web App</b> if shown.
            </p>
            <p className="settings-copy">
              If the option is unavailable, open the secure E-Tecton website in
              Chrome, Edge or Safari.
            </p>
            <p className="settings-copy">
              Installation puts E-Tecton on your device. Enable offline capture
              separately on a trusted device to keep field drafts when you lose
              connection.
            </p>
            {message && <p role="status">{message}</p>}
          </div>
          <div className="modal-footer">
            <button
              type="button"
              className="button primary"
              onClick={() => setHelp(false)}
            >
              Got it
            </button>
          </div>
        </Modal>
      )}
    </PwaContext.Provider>
  );
}

export function InstallAppButton({
  className = "button secondary",
}: {
  className?: string;
}) {
  const app = usePwa();
  return app.installed ? (
    <span className="pwa-installed">
      <Check size={15} />
      App installed
    </span>
  ) : (
    <button
      type="button"
      className={className}
      onClick={app.install}
      disabled={app.installing}
      data-install-state={app.available ? "available" : "instructions"}
    >
      <Download size={16} />
      <span>{app.installing ? "Opening installer…" : "Install E-Tecton"}</span>
    </button>
  );
}
export function InstallAppPanel() {
  const app = usePwa();
  return (
    <section className="panel install-panel">
      <Smartphone size={28} />
      <div>
        <h2>E-Tecton on your device</h2>
        <p>
          Open your workspace like a mobile app, straight from your home screen.
        </p>
        <small>
          {app.installed
            ? "Running as an installed app"
            : app.ready
              ? "Ready for this device"
              : "Install using your browser menu"}
        </small>
      </div>
      <InstallAppButton />
    </section>
  );
}
