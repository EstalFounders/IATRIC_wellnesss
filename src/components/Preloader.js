import { useEffect, useState } from "react";
import styles from "./Common/css/Preloader.module.css";

// A CSS-drawn spinner, not an asset.
//
// This used to be <Image src="/images/loader.gif">, a 489 KB animated GIF that
// the browser downloaded on the very first paint of every visit - competing with
// the hero image for bandwidth and delaying LCP. The overlay only needs to say
// "something is happening", which an inline <svg> does with no request at all.
const Preloader = ({ show = true }) => {
  const [rendered, setRendered] = useState(show);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (show) {
      setRendered(true);
      setFading(false);
    } else {
      setFading(true);
      const t = setTimeout(() => setRendered(false), 250);
      return () => clearTimeout(t);
    }
  }, [show]);

  if (!rendered) return null;

  return (
    <div
      className={`${styles.overlay} ${fading ? styles.fadeOut : ""}`}
      role="status"
      aria-live="polite"
      aria-label="Loading"
    >
      <svg
        width="64"
        height="64"
        viewBox="0 0 50 50"
        aria-hidden="true"
        focusable="false"
      >
        <circle
          cx="25"
          cy="25"
          r="20"
          fill="none"
          stroke="#3b5f1d"
          strokeOpacity="0.18"
          strokeWidth="5"
        />
        <path
          d="M45 25a20 20 0 0 0-20-20"
          fill="none"
          stroke="#3b5f1d"
          strokeWidth="5"
          strokeLinecap="round"
        >
          <animateTransform
            attributeName="transform"
            type="rotate"
            from="0 25 25"
            to="360 25 25"
            dur="0.75s"
            repeatCount="indefinite"
          />
        </path>
      </svg>
    </div>
  );
};

export default Preloader;
