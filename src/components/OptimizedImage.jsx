import { useState } from "react";
import { optimizedSrc } from "../utils/images";

// Drop-in <img> replacement that loads the optimized WebP version of a photo.
// If the WebP doesn't exist yet (e.g. a photo added while the dev server was
// running), it quietly falls back to the original file.
export default function OptimizedImage({ src, variant = "full", alt = "", ...rest }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const optimized = optimizedSrc(src, variant);
  const useOriginal = failedSrc === src || optimized === src;

  return (
    <img
      {...rest}
      alt={alt}
      src={useOriginal ? src : optimized}
      onError={(e) => {
        if (!useOriginal) setFailedSrc(src);
        rest.onError?.(e);
      }}
    />
  );
}
