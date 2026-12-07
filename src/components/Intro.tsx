import { useEffect } from "react";
import { DroneGlyph } from "./DroneGlyph";

const BOOT_LINES = [
  "DROPPILOT FC · BOOT",
  "> GYRO CALIBRATION ........ OK",
  "> VTX LINK 127.0.0.1 ...... OK",
  "> SCAN DROPS SIGNAL ....... OK",
  "> MOTORS SPIN-UP"
];

const DURATION_MS = 2600;

/** Secuencia de arranque estilo controladora FPV. Clic o tecla para saltarla. */
export function Intro({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(onDone, reduced ? 300 : DURATION_MS);
    const skip = () => onDone();
    window.addEventListener("keydown", skip);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", skip);
    };
  }, [onDone]);

  return (
    <div className="intro" onClick={onDone} role="presentation">
      <div className="intro-noise" />
      <div className="intro-drone">
        <DroneGlyph size={112} spinning />
      </div>
      <pre className="intro-log">
        {BOOT_LINES.map((line, i) => (
          <span key={line} style={{ animationDelay: `${120 + i * 300}ms` }}>{line}{"\n"}</span>
        ))}
      </pre>
      <div className="intro-armed">ARMED</div>
      <div className="intro-skip">clic para saltar</div>
    </div>
  );
}
